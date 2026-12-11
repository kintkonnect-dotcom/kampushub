import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createNotification, writeAuditLog } from "@/lib/audit";
import { getApiAuthContext, requireCompletedProfile } from "@/lib/auth/api";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createOrderSchema } from "@/lib/validations/schemas";

export async function POST(request: Request) {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  const profileError = requireCompletedProfile(ctx);
  if (profileError) return profileError;
  const admin = createAdminSupabaseClient();

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = createOrderSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid order request." },
      { status: 400 }
    );
  }

  const { data: product } = await admin
    .from("products")
    .select("*")
    .eq("id", parsed.data.productId)
    .maybeSingle();

  if (!product || product.status !== "active") {
    return NextResponse.json({ error: "Product is not available for purchase." }, { status: 404 });
  }

  if (product.seller_id === ctx.userId) {
    return NextResponse.json({ error: "You cannot order your own listing." }, { status: 400 });
  }

  let quantity = parsed.data.quantity;
  let agreedAmountKobo = Number(product.price_kobo) * quantity;
  let unitPriceKobo = Number(product.price_kobo);

  if (parsed.data.acceptedOfferId) {
    const { data: offer } = await admin
      .from("offers")
      .select("*")
      .eq("id", parsed.data.acceptedOfferId)
      .eq("listing_id", product.id)
      .eq("status", "accepted")
      .maybeSingle();

    if (!offer || (offer.proposer_id !== ctx.userId && offer.recipient_id !== ctx.userId)) {
      return NextResponse.json(
        { error: "Accepted offer was not found for your account." },
        { status: 400 }
      );
    }

    quantity = Number(offer.quantity);
    agreedAmountKobo = Number(offer.amount_kobo);
    unitPriceKobo = Math.max(1, Math.trunc(agreedAmountKobo / quantity));
  }

  if (product.quantity < quantity) {
    return NextResponse.json(
      { error: `Only ${product.quantity} item(s) remaining in stock.` },
      { status: 400 }
    );
  }

  if (parsed.data.deliveryMethod === "campus_delivery" && !parsed.data.deliveryAddress?.trim()) {
    return NextResponse.json(
      { error: "Provide a campus delivery location." },
      { status: 400 }
    );
  }

  const deliveryFeeKobo = parsed.data.deliveryMethod === "campus_delivery" ? 50000 : 0; // ₦500 flat campus delivery fee
  const totalAmountKobo = agreedAmountKobo + deliveryFeeKobo;
  const orderNumber = `KH-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

  const { data: order, error: orderErr } = await admin
    .from("orders")
    .insert({
      order_number: orderNumber,
      buyer_id: ctx.userId,
      seller_id: product.seller_id,
      product_id: product.id,
      accepted_offer_id: parsed.data.acceptedOfferId ?? null,
      quantity,
      unit_price_kobo: unitPriceKobo,
      agreed_amount_kobo: agreedAmountKobo,
      delivery_fee_kobo: deliveryFeeKobo,
      total_amount_kobo: totalAmountKobo,
      delivery_method: parsed.data.deliveryMethod,
      delivery_address: parsed.data.deliveryAddress?.trim() || "Seller Campus Pickup",
      buyer_note: parsed.data.buyerNote?.trim() || null,
      status: "pending_payment",
      payment_status: "unpaid",
    })
    .select("id, order_number")
    .single();

  if (orderErr || !order) {
    return NextResponse.json(
      { error: orderErr?.message ?? "Failed to create order." },
      { status: 500 }
    );
  }

  await admin.from("order_items").insert({
    order_id: order.id,
    product_id: product.id,
    title_snapshot: product.title,
    unit_price_kobo: unitPriceKobo,
    quantity,
    line_total_kobo: agreedAmountKobo,
  });

  await createNotification({
    userId: product.seller_id,
    type: "order_created",
    title: `New order ${order.order_number} awaiting payment`,
    body: `${ctx.profile.full_name} created an order for ${product.title}.`,

    eventKey: `order:${order.id}:created`,

  });

  await writeAuditLog({
    actorId: ctx.userId,
    action: "order.created",
    entityType: "order",
    entityId: order.id,
    metadata: { total_amount_kobo: totalAmountKobo, delivery_method: parsed.data.deliveryMethod },
  });

  return NextResponse.json({ orderId: order.id, orderNumber: order.order_number });
}
