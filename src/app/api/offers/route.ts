import { NextResponse } from "next/server";
import { createNotification, writeAuditLog } from "@/lib/audit";
import { getApiAuthContext } from "@/lib/auth/api";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { formatNaira } from "@/lib/utils";
import { createOfferSchema, respondOfferSchema } from "@/lib/validations/schemas";

export async function POST(request: Request) {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  const admin = createAdminSupabaseClient();

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const parsed = createOfferSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid offer." },
      { status: 400 }
    );
  }

  const { data: participants } = await admin
    .from("conversation_participants")
    .select("user_id")
    .eq("conversation_id", parsed.data.conversationId);

  const memberIds = (participants ?? []).map((p) => p.user_id);
  if (!memberIds.includes(ctx.userId)) {
    return NextResponse.json({ error: "Not a participant in this chat." }, { status: 403 });
  }

  const recipientId = memberIds.find((id) => id !== ctx.userId);
  if (!recipientId) {
    return NextResponse.json(
      { error: "Structured price offers require a 1:1 buyer-seller chat." },
      { status: 400 }
    );
  }

  const amountKobo = parsed.data.amountNaira * 100;

  const { data: offer, error: offerErr } = await admin
    .from("offers")
    .insert({
      conversation_id: parsed.data.conversationId,
      listing_type: parsed.data.listingType,
      listing_id: parsed.data.listingId,
      proposer_id: ctx.userId,
      recipient_id: recipientId,
      amount_kobo: amountKobo,
      quantity: parsed.data.quantity,
      note: parsed.data.note || null,
      parent_offer_id: parsed.data.parentOfferId ?? null,
      status: "pending",
    })
    .select("*")
    .single();

  if (offerErr || !offer) {
    return NextResponse.json(
      { error: offerErr?.message ?? "Could not create offer." },
      { status: 500 }
    );
  }

  await admin.from("messages").insert({
    conversation_id: parsed.data.conversationId,
    sender_id: ctx.userId,
    message_type: "offer",
    offer_id: offer.id,
    body: `Proposed price offer: ${formatNaira(amountKobo)} for ${parsed.data.quantity} unit(s).${parsed.data.note ? ` Note: ${parsed.data.note}` : ""}`,
  });

  await admin
    .from("conversations")
    .update({ last_message_at: new Date().toISOString() })
    .eq("id", parsed.data.conversationId);

  await createNotification({
    userId: recipientId,
    type: "new_offer",
    title: `New offer: ${formatNaira(amountKobo)}`,
    body: `${ctx.profile.full_name} sent a price offer in your chat.`,

    eventKey: `offer:${offer.id}:created`,

  });

  return NextResponse.json({ offer });
}

export async function PATCH(request: Request) {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  const admin = createAdminSupabaseClient();

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const parsed = respondOfferSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid action." },
      { status: 400 }
    );
  }

  const { data: offer } = await admin
    .from("offers")
    .select("*")
    .eq("id", parsed.data.offerId)
    .maybeSingle();

  if (!offer) {
    return NextResponse.json({ error: "Offer not found." }, { status: 404 });
  }
  if (offer.status !== "pending") {
    return NextResponse.json({ error: `Offer is already ${offer.status}.` }, { status: 400 });
  }

  if (parsed.data.action === "withdraw") {
    if (offer.proposer_id !== ctx.userId) {
      return NextResponse.json({ error: "Only proposer can withdraw." }, { status: 403 });
    }
  } else {
    if (offer.recipient_id !== ctx.userId) {
      return NextResponse.json({ error: "Only recipient can accept or reject." }, { status: 403 });
    }
  }

  const nextStatus =
    parsed.data.action === "accept"
      ? "accepted"
      : parsed.data.action === "reject"
        ? "rejected"
        : "withdrawn";

  const { error: offerUpdateError } = await admin
    .from("offers")
    .update({ status: nextStatus, responded_at: new Date().toISOString() })
    .eq("id", offer.id);
  if (offerUpdateError) {
    console.error("Offer status update failed", { code: offerUpdateError.code });
    return NextResponse.json({ error: "Could not update offer status." }, { status: 500 });
  }

  await admin.from("messages").insert({
    conversation_id: offer.conversation_id,
    sender_id: ctx.userId,
    message_type: "system",
    offer_id: offer.id,
    body: `${ctx.profile.full_name} ${nextStatus} the offer of ${formatNaira(offer.amount_kobo)}.`,
  });

  await writeAuditLog({
    actorId: ctx.userId,
    action: `offer.${nextStatus}`,
    entityType: "offer",
    entityId: offer.id,
  });
  await createNotification({
    userId: offer.proposer_id,
    type: "offer_updated",
    title: `Price offer ${nextStatus}`,
    body: `${ctx.profile.full_name} ${nextStatus} your offer.`,
    eventKey: `offer:${offer.id}:status:${nextStatus}`,
  });

  return NextResponse.json({ ok: true, status: nextStatus });
}
