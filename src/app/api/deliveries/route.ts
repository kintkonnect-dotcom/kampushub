import { NextResponse } from "next/server";
import { createNotification, writeAuditLog } from "@/lib/audit";
import { getApiAuthContext } from "@/lib/auth/api";
import { verifyDeliveryPinHash } from "@/lib/delivery/pin";
import { releasePendingEarningsToAvailable } from "@/lib/ledger/service";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { verifyDeliveryPinSchema } from "@/lib/validations/schemas";

export async function POST(request: Request) {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  const admin = createAdminSupabaseClient();

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const action = String(body.action ?? "");
  const deliveryId = String(body.deliveryId ?? "");

  if (!deliveryId) {
    return NextResponse.json({ error: "deliveryId is required." }, { status: 400 });
  }

  const { data: delivery } = await admin
    .from("deliveries")
    .select("*, order:orders(*)")
    .eq("id", deliveryId)
    .maybeSingle();

  if (!delivery) {
    return NextResponse.json({ error: "Delivery not found." }, { status: 404 });
  }

  const order = Array.isArray(delivery.order) ? delivery.order[0] : delivery.order;
  if (!order || order.payment_status !== "paid") {
    return NextResponse.json({ error: "Order is not paid yet." }, { status: 400 });
  }

  if (action === "accept") {
    if (!ctx.roles.includes("delivery_partner") && !ctx.roles.includes("admin")) {
      return NextResponse.json({ error: "Delivery partner role required." }, { status: 403 });
    }
    if (delivery.status !== "open" || delivery.partner_id) {
      return NextResponse.json({ error: "Delivery job is no longer open." }, { status: 400 });
    }

    const { error: deliveryUpdateError } = await admin
      .from("deliveries")
      .update({
        partner_id: ctx.userId,
        status: "assigned",
        accepted_at: new Date().toISOString(),
      })
      .eq("id", delivery.id);
    if (deliveryUpdateError) {
      console.error("Delivery assignment failed", { code: deliveryUpdateError.code });
      return NextResponse.json({ error: "Could not assign delivery." }, { status: 500 });
    }

    const { error: orderUpdateError } = await admin
      .from("orders")
      .update({ status: "assigned_for_delivery" })
      .eq("id", order.id);
    if (orderUpdateError) {
      console.error("Order delivery status update failed", { code: orderUpdateError.code });
      return NextResponse.json({ error: "Delivery assigned, but order status could not be updated." }, { status: 500 });
    }

    await createNotification({
      userId: order.buyer_id,
      type: "delivery_assigned",
      title: `Delivery partner assigned for ${order.order_number}`,
      body: `${ctx.profile.full_name} accepted your campus delivery.`,

      eventKey: `delivery:${delivery.id}:assigned`,

    });

    return NextResponse.json({ ok: true, status: "assigned" });
  }

  if (action === "advance") {
    const nextStatus = String(body.status ?? "");
    if (!["picked_up", "out_for_delivery"].includes(nextStatus)) {
      return NextResponse.json({ error: "Invalid delivery transition." }, { status: 400 });
    }
    if (
      delivery.partner_id !== ctx.userId &&
      order.seller_id !== ctx.userId &&
      !ctx.roles.includes("admin")
    ) {
      return NextResponse.json({ error: "Not authorized for this delivery." }, { status: 403 });
    }

    const { error: deliveryUpdateError } = await admin
      .from("deliveries")
      .update({ status: nextStatus })
      .eq("id", delivery.id);
    if (deliveryUpdateError) {
      console.error("Delivery status update failed", { code: deliveryUpdateError.code });
      return NextResponse.json({ error: "Could not update delivery status." }, { status: 500 });
    }
    if (nextStatus === "out_for_delivery") {
      const { error: orderUpdateError } = await admin
        .from("orders")
        .update({ status: "out_for_delivery" })
        .eq("id", order.id);
      if (orderUpdateError) {
        console.error("Order delivery status update failed", { code: orderUpdateError.code });
        return NextResponse.json({ error: "Delivery advanced, but order status could not be updated." }, { status: 500 });
      }
    }
    await createNotification({
      userId: order.buyer_id,
      type: `delivery_${nextStatus}`,
      title: `Order ${order.order_number}: ${nextStatus.replaceAll("_", " ")}`,
      body: "Your delivery status has been updated.",
      eventKey: `delivery:${delivery.id}:status:${nextStatus}`,
    });

    return NextResponse.json({ ok: true, status: nextStatus });
  }

  if (action === "verify_pin") {
    const parsed = verifyDeliveryPinSchema.safeParse({
      deliveryId,
      pin: body.pin,
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message ?? "Invalid PIN." },
        { status: 400 }
      );
    }

    const canVerify =
      delivery.partner_id === ctx.userId ||
      order.seller_id === ctx.userId ||
      ctx.roles.includes("admin");

    if (!canVerify) {
      return NextResponse.json(
        { error: "Only the assigned delivery partner, seller, or admin can verify the handover PIN." },
        { status: 403 }
      );
    }

    if (delivery.earnings_released || delivery.status === "delivered") {
      return NextResponse.json({ error: "Delivery PIN already verified." }, { status: 400 });
    }
    if (!delivery.pin_hash) {
      return NextResponse.json({ error: "No PIN generated for this delivery." }, { status: 400 });
    }
    if (delivery.pin_attempts >= delivery.pin_max_attempts) {
      return NextResponse.json(
        { error: "Maximum PIN verification attempts exceeded. Contact admin moderation." },
        { status: 429 }
      );
    }
    if (delivery.pin_expires_at && new Date(delivery.pin_expires_at) < new Date()) {
      return NextResponse.json({ error: "Delivery PIN has expired." }, { status: 400 });
    }

    const valid = verifyDeliveryPinHash(delivery.id, parsed.data.pin, delivery.pin_hash);
    if (!valid) {
      const { error: deliveryUpdateError } = await admin
        .from("deliveries")
        .update({ pin_attempts: Number(delivery.pin_attempts) + 1 })
        .eq("id", delivery.id);
      if (deliveryUpdateError) {
        console.error("Delivery PIN attempt could not be recorded", {
          code: deliveryUpdateError.code,
        });
        return NextResponse.json({ error: "Could not verify delivery PIN. Please try again." }, { status: 500 });
      }
      return NextResponse.json({ error: "Incorrect 6-digit delivery PIN." }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const { error: deliveryCompletionError } = await admin
      .from("deliveries")
      .update({
        status: "delivered",
        pin_verified_at: nowIso,
        delivered_at: nowIso,
        earnings_released: true,
      })
      .eq("id", delivery.id);
    if (deliveryCompletionError) {
      console.error("Delivery completion update failed", { code: deliveryCompletionError.code });
      return NextResponse.json({ error: "Could not complete delivery." }, { status: 500 });
    }

    const { error: orderUpdateError } = await admin
      .from("orders")
      .update({
        status: "completed",
        delivered_at: nowIso,
        completed_at: nowIso,
      })
      .eq("id", order.id);
    if (orderUpdateError) {
      console.error("Order completion update failed", { code: orderUpdateError.code });
      return NextResponse.json({ error: "Delivery completed, but order status could not be updated." }, { status: 500 });
    }

    const { data: payment } = await admin
      .from("payments")
      .select("seller_net_kobo, currency")
      .eq("order_id", order.id)
      .eq("status", "verified")
      .maybeSingle();

    if (payment && Number(payment.seller_net_kobo) > 0) {
      await releasePendingEarningsToAvailable({
        orderId: order.id,
        sellerId: order.seller_id,
        sellerNetKobo: Number(payment.seller_net_kobo),
        currency: payment.currency ?? "NGN",
        actorId: ctx.userId,
      });
    }

    await Promise.all([
      createNotification({
        userId: order.seller_id,
        type: "earnings_released",
        title: `Earnings released for ${order.order_number}`,
        body: "Buyer handover PIN verified! Your pending earnings have moved to your available wallet balance.",
        link: "/dashboard/wallet",
        eventKey: `order:${order.id}:earnings_released`,
      }),
      createNotification({
        userId: order.buyer_id,
        type: "order_completed",
        title: `Order ${order.order_number} delivered`,
        body: "Thank you for confirming delivery on KAMPUSHUB.",

        eventKey: `order:${order.id}:completed`,
      }),
    ]);

    await writeAuditLog({
      actorId: ctx.userId,
      action: "delivery.pin_verified",
      entityType: "delivery",
      entityId: delivery.id,
      metadata: { order_id: order.id },
    });

    return NextResponse.json({ ok: true, released: true });
  }

  return NextResponse.json({ error: "Unsupported delivery action." }, { status: 400 });
}
