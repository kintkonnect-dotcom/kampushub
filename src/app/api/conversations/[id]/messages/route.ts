import { NextResponse } from "next/server";
import { createNotification } from "@/lib/audit";
import { getApiAuthContext } from "@/lib/auth/api";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { sendGroupOrChatMessageSchema } from "@/lib/validations/schemas";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  const admin = createAdminSupabaseClient();

  const { data: conv } = await admin
    .from("conversations")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!conv) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }

  const { data: membership } = await admin
    .from("conversation_participants")
    .select("user_id, participant_role")
    .eq("conversation_id", id)
    .eq("user_id", ctx.userId)
    .maybeSingle();

  const isPublicRoom = Boolean(conv.is_group && conv.is_public_room);
  if (!membership && !isPublicRoom && !ctx.roles.includes("admin")) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const [{ data: messages }, { data: offers }, { data: participants }] = await Promise.all([
    admin
      .from("messages")
      .select(
        "*, sender:profiles(id, full_name, verification_status), offer:offers(*), promoted_product:products(id, title, price_kobo, condition, quantity, status, seller_id, product_images(url), university:universities(short_name))"
      )
      .eq("conversation_id", id)
      .order("created_at", { ascending: true })
      .limit(150),
    admin
      .from("offers")
      .select("*")
      .eq("conversation_id", id)
      .order("created_at", { ascending: false }),
    admin
      .from("conversation_participants")
      .select("user_id, participant_role, profile:profiles(id, full_name, verification_status)")
      .eq("conversation_id", id),
  ]);

  if (membership) {
    await admin
      .from("conversation_participants")
      .update({ last_read_at: new Date().toISOString() })
      .eq("conversation_id", id)
      .eq("user_id", ctx.userId);
  }

  return NextResponse.json({
    conversation: conv,
    isMember: Boolean(membership),
    messages: messages ?? [],
    offers: offers ?? [],
    participants: participants ?? [],
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  const admin = createAdminSupabaseClient();

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = sendGroupOrChatMessageSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid message." },
      { status: 400 }
    );
  }

  const { data: conv } = await admin
    .from("conversations")
    .select("id, is_group, is_public_room, subject")
    .eq("id", id)
    .maybeSingle();

  if (!conv) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }

  const { data: membership } = await admin
    .from("conversation_participants")
    .select("user_id")
    .eq("conversation_id", id)
    .eq("user_id", ctx.userId)
    .maybeSingle();

  if (!membership) {
    if (conv.is_group && conv.is_public_room) {
      await admin.from("conversation_participants").insert({
        conversation_id: id,
        user_id: ctx.userId,
        participant_role: "member",
        added_by: ctx.userId,
      });
    } else {
      return NextResponse.json(
        { error: "You are not a participant of this conversation." },
        { status: 403 }
      );
    }
  }

  if (parsed.data.messageType === "product_ad") {
    if (!parsed.data.promotedProductId) {
      return NextResponse.json(
        { error: "Select a product to advertise in the discussion." },
        { status: 400 }
      );
    }

    const { data: product } = await admin
      .from("products")
      .select("id, seller_id, status")
      .eq("id", parsed.data.promotedProductId)
      .maybeSingle();

    if (!product || product.status !== "active") {
      return NextResponse.json(
        { error: "Only active marketplace products can be advertised." },
        { status: 400 }
      );
    }
    if (product.seller_id !== ctx.userId && !ctx.roles.includes("admin")) {
      return NextResponse.json(
        { error: "You can only advertise your own active products." },
        { status: 403 }
      );
    }
  }

  const { data: msg, error: msgErr } = await admin
    .from("messages")
    .insert({
      conversation_id: id,
      sender_id: ctx.userId,
      body: parsed.data.body,
      message_type: parsed.data.messageType,
      promoted_product_id:
        parsed.data.messageType === "product_ad" ? parsed.data.promotedProductId ?? null : null,
    })
    .select(
      "*, sender:profiles(id, full_name, verification_status), offer:offers(*), promoted_product:products(id, title, price_kobo, condition, quantity, status, seller_id, product_images(url), university:universities(short_name))"
    )
    .single();

  if (msgErr || !msg) {
    return NextResponse.json(
      { error: msgErr?.message ?? "Failed to send message." },
      { status: 500 }
    );
  }

  await admin
    .from("conversations")
    .update({ last_message_at: new Date().toISOString() })
    .eq("id", id);

  if (!conv.is_group) {
    const { data: others } = await admin
      .from("conversation_participants")
      .select("user_id")
      .eq("conversation_id", id)
      .neq("user_id", ctx.userId);
    for (const other of others ?? []) {
      await createNotification({
        userId: other.user_id,
        type: "new_message",
        title: `New message from ${ctx.profile.full_name}`,
        body: parsed.data.body.slice(0, 120),
        eventKey: `message:${msg.id}:recipient:${other.user_id}`,
      });
    }
    }

  return NextResponse.json({ message: msg });
}
