import crypto from "node:crypto";
import { createNotification, writeAuditLog } from "@/lib/audit";
import { generateDeliveryPin, hashDeliveryPin } from "@/lib/delivery/pin";
import { escapeNotificationHtml } from "@/lib/notifications/service";
import {
  postVerifiedOrderPaymentLedger,
  postVerifiedWalletTopup,
} from "@/lib/ledger/service";
import { getPaymentProvider } from "@/lib/payments";
import type { SupportedPaymentProvider } from "@/lib/payments/types";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export interface SettlementResult {
  ok: boolean;
  alreadyVerified?: boolean;
  paymentKind?: "order" | "subscription" | "wallet_topup";
  referenceId?: string | null;
  deliveryPin?: string;
  error?: string;
}

/**
 * Verifies a provider payment reference server-side against Paystack or Stripe,
 * updates order/subscription state, posts balanced ledger entries, and issues a 6-digit delivery PIN.
 * Safe to invoke multiple times (idempotent via payment status and ledger idempotency keys).
 */
export async function verifyAndSettlePayment(params: {
  provider: SupportedPaymentProvider;
  providerReference: string;
  actorId?: string | null;
}): Promise<SettlementResult> {
  const admin = createAdminSupabaseClient();

  const { data: payment, error: paymentLookupError } = await admin
    .from("payments")
    .select("*")
    .eq("provider_reference", params.providerReference)
    .maybeSingle();

  if (paymentLookupError) {
    console.error("Payment lookup failed during settlement", { code: paymentLookupError.code });
    return { ok: false, error: "Could not load the payment record for verification." };
  }
  if (!payment) {
    return { ok: false, error: "Payment record not found for reference." };
  }
  if (payment.provider !== params.provider) {
    return { ok: false, error: "Payment provider does not match the recorded transaction." };
  }

  if (payment.status === "verified") {
    return {
      ok: true,
      alreadyVerified: true,
      paymentKind: payment.payment_kind,
      referenceId:
        payment.order_id ??
        payment.subscription_id ??
        (payment.payment_kind === "wallet_topup" ? payment.id : null),
    };
  }
  if (payment.status !== "pending") {
    return { ok: false, error: "Payment is not in a state eligible for settlement." };
  }

  const providerImpl = getPaymentProvider(params.provider);
  const verified = await providerImpl.verifyPayment(params.providerReference);

  if (!verified.paid) {
    return {
      ok: false,
      error: `Payment is not completed yet (status: ${verified.rawStatus}).`,
    };
  }

  if (verified.amountKobo !== Number(payment.gross_amount_kobo)) {
    return {
      ok: false,
      error: "Verified amount does not match the expected payment total.",
    };
  }
  if (verified.currency !== String(payment.currency ?? "NGN").toUpperCase()) {
    return { ok: false, error: "Verified currency does not match the expected currency." };
  }
  const expectedReferenceId =
    payment.payment_kind === "order"
      ? payment.order_id
      : payment.payment_kind === "subscription"
        ? payment.subscription_id
        : payment.id;
  if (
    verified.metadata.payment_id !== payment.id ||
    verified.metadata.payment_kind !== payment.payment_kind ||
    verified.metadata.reference_id !== expectedReferenceId ||
    verified.metadata.user_id !== payment.user_id
  ) {
    return { ok: false, error: "Verified payment metadata does not match the payment record." };
  }

  const nowIso = new Date().toISOString();
  if (payment.payment_kind === "wallet_topup") {
    await postVerifiedWalletTopup({
      paymentId: payment.id,
      userId: payment.user_id,
      amountKobo: Number(payment.gross_amount_kobo),
      currency: payment.currency ?? "NGN",
    });

    const { error } = await admin
      .from("payments")
      .update({
        status: "verified",
        gateway_fee_kobo: verified.gatewayFeeKobo,
        is_test_mode: verified.isTestMode,
        verified_at: nowIso,
      })
      .eq("id", payment.id);
    if (error) {
      throw new Error(`Wallet was credited, but payment status could not be updated: ${error.message}`);
    }

    await writeAuditLog({
      actorId: params.actorId ?? payment.user_id,
      action: "wallet.topup_verified",
      entityType: "payment",
      entityId: payment.id,
      metadata: {
        provider: params.provider,
        provider_reference: params.providerReference,
        amount_kobo: verified.amountKobo,
        currency: verified.currency,
        is_test_mode: verified.isTestMode,
      },
    });
    await createNotification({
      userId: payment.user_id,
      type: "wallet_topup_verified",
      title: "Wallet top-up confirmed",
      body: `₦${(Number(payment.gross_amount_kobo) / 100).toLocaleString("en-NG")} was added to your wallet.`,
      link: "/dashboard/wallet",
      eventKey: `payment:${payment.id}:wallet_topup`,
    });

    return {
      ok: true,
      paymentKind: "wallet_topup",
      referenceId: payment.id,
    };
  }

  const { error: paymentUpdateError } = await admin
    .from("payments")
    .update({
      status: "verified",
      gateway_fee_kobo: verified.gatewayFeeKobo,
      is_test_mode: verified.isTestMode,
      verified_at: nowIso,
    })
    .eq("id", payment.id);
  if (paymentUpdateError) {
    console.error("Verified payment status update failed", { code: paymentUpdateError.code });
    return { ok: false, error: "Payment was verified by the provider but could not be recorded." };
  }

  let issuedPin: string | undefined;

  if (payment.payment_kind === "order" && payment.order_id) {
    const { data: order, error: orderLookupError } = await admin
      .from("orders")
      .select("*, product:products(id, title, quantity, seller_id), buyer:profiles!orders_buyer_id_fkey(full_name, email), seller:profiles!orders_seller_id_fkey(full_name, email)")
      .eq("id", payment.order_id)
      .maybeSingle();

    if (orderLookupError) {
      throw new Error(`Could not load the verified order: ${orderLookupError.message}`);
    }
    if (order) {
      const { error: orderUpdateError } = await admin
        .from("orders")
        .update({
          payment_status: "paid",
          status: "paid",
          paid_at: nowIso,
        })
        .eq("id", order.id);
      if (orderUpdateError) {
        throw new Error(`Payment was verified but order fulfilment could not be recorded: ${orderUpdateError.message}`);
      }

      await postVerifiedOrderPaymentLedger({
        orderId: order.id,
        sellerId: order.seller_id,
        grossAmountKobo: Number(payment.gross_amount_kobo),
        commissionKobo: Number(payment.commission_kobo),
        sellerNetKobo: Number(payment.seller_net_kobo),
        currency: payment.currency ?? "NGN",
        actorId: params.actorId ?? payment.user_id,
      });

      const product = Array.isArray(order.product) ? order.product[0] : order.product;
      if (product) {
        const nextQty = Math.max(0, Number(product.quantity) - Number(order.quantity));
        const { error: stockUpdateError } = await admin
          .from("products")
          .update({
            quantity: nextQty,
            ...(nextQty === 0 ? { status: "sold_out" } : {}),
          })
          .eq("id", product.id);
        if (stockUpdateError) {
          throw new Error(`Order was paid but product stock could not be updated: ${stockUpdateError.message}`);
        }
      }

      const { data: existingDelivery, error: deliveryLookupError } = await admin
        .from("deliveries")
        .select("id, pin_hash")
        .eq("order_id", order.id)
        .maybeSingle();
      if (deliveryLookupError) {
        throw new Error(`Could not load delivery record: ${deliveryLookupError.message}`);
      }

      const deliveryId = existingDelivery?.id ?? crypto.randomUUID();
      if (!existingDelivery?.pin_hash) {
        const pin = generateDeliveryPin();
        const pinHash = hashDeliveryPin(deliveryId, pin);
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        issuedPin = pin;

        if (existingDelivery) {
          const { error: deliveryUpdateError } = await admin
            .from("deliveries")
            .update({ pin_hash: pinHash, pin_expires_at: expiresAt })
            .eq("id", deliveryId);
          if (deliveryUpdateError) {
            throw new Error(`Could not update delivery handover details: ${deliveryUpdateError.message}`);
          }
        } else {
          const { error: deliveryInsertError } = await admin.from("deliveries").insert({
            id: deliveryId,
            order_id: order.id,
            pickup_location: "Campus Seller Handover Point",
            dropoff_location: order.delivery_address || "Seller Pickup Point",
            status: "open",
            pin_hash: pinHash,
            pin_expires_at: expiresAt,
          });
          if (deliveryInsertError) {
            throw new Error(`Could not create delivery handover record: ${deliveryInsertError.message}`);
          }
        } else {
          throw new Error("Payment was verified but the associated order could not be found.");
        }

        const buyer = Array.isArray(order.buyer) ? order.buyer[0] : order.buyer;
        const seller = Array.isArray(order.seller) ? order.seller[0] : order.seller;

        await Promise.all([
          createNotification({
            userId: order.buyer_id,
            type: "order_paid",
            title: `Payment confirmed for ${order.order_number}`,
            body: `Your 6-digit handover PIN is ${pin}. Share this PIN ONLY with your delivery partner or seller when you receive the item.`,
            link: `/dashboard/orders/${order.id}`,
            eventKey: `payment:${payment.id}:buyer_receipt`,
            ...(buyer?.email
              ? {
                  email: {
                    to: buyer.email,
                    subject: `KAMPUSHUB Order ${order.order_number} Confirmed — Your Handover PIN`,
                    html: `<p>Hello ${escapeNotificationHtml(buyer.full_name ?? "Student")},</p><p>Your payment for order <strong>${escapeNotificationHtml(order.order_number)}</strong> has been confirmed.</p><p>Your one-time 6-digit handover PIN is: <strong>${pin}</strong></p><p>Share this PIN only when inspecting and receiving your item.</p>`,
                  },
                }
              : {}),
          }),
          createNotification({
            userId: order.seller_id,
            type: "order_paid",
            title: `New paid order ${order.order_number}`,
            body: `Buyer payment verified (${verified.provider.toUpperCase()}). Pending earnings recorded; funds release to available once handover PIN is verified.`,
            link: `/dashboard/orders/${order.id}`,
            eventKey: `payment:${payment.id}:seller_order`,
            ...(seller?.email
              ? {
                  email: {
                    to: seller.email,
                    subject: `KAMPUSHUB Paid Order ${order.order_number}`,
                    html: `<p>Hello ${escapeNotificationHtml(seller.full_name ?? "Seller")},</p><p>Order <strong>${escapeNotificationHtml(order.order_number)}</strong> has been paid. Please prepare the item for campus delivery or buyer pickup.</p>`,
                  },
                }
              : {}),
          }),
        ]);
      }
    }
  } else if (payment.payment_kind === "subscription" && payment.subscription_id) {
    const { data: sub } = await admin
      .from("subscriptions")
      .select("id, user_id, plan_id, plan:subscription_plans(name, duration_days), profile:profiles(email)")
      .eq("id", payment.subscription_id)
      .maybeSingle();

    if (sub) {
      const plan = Array.isArray(sub.plan) ? sub.plan[0] : sub.plan;
      const profile = Array.isArray(sub.profile) ? sub.profile[0] : sub.profile;
      const days = Number(plan?.duration_days ?? 30);
      const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

      const { error: subscriptionUpdateError } = await admin
        .from("subscriptions")
        .update({
          status: "active",
          starts_at: nowIso,
          expires_at: expiresAt,
          payment_reference: params.providerReference,
        })
        .eq("id", sub.id);
      if (subscriptionUpdateError) {
        throw new Error(`Payment was verified but subscription activation failed: ${subscriptionUpdateError.message}`);
      }

      await createNotification({
        userId: sub.user_id,
        type: "subscription_active",
        title: `${plan?.name ?? "Pro"} subscription activated`,
        body: `Your subscription is active until ${new Date(expiresAt).toLocaleDateString("en-NG")}.`,
        link: "/dashboard/subscriptions",
        eventKey: `subscription:${sub.id}:activated`,
        ...(profile?.email
          ? {
              email: {
                to: profile.email,
                subject: `Your KAMPUSHUB ${plan?.name ?? "Pro"} subscription is active`,
                html: `<p>Your ${escapeNotificationHtml(plan?.name ?? "Pro")} subscription is active until ${new Date(expiresAt).toLocaleDateString("en-NG")}.</p>`,
              },
            }
          : {}),
      });
    }
  }

  await writeAuditLog({
    actorId: params.actorId ?? payment.user_id,
    action: "payment.verified",
    entityType: "payment",
    entityId: payment.id,
    metadata: {
      provider: params.provider,
      provider_reference: params.providerReference,
      amount_kobo: verified.amountKobo,
      is_test_mode: verified.isTestMode,
    },
  });

  return {
    ok: true,
    paymentKind: payment.payment_kind,
    referenceId: payment.order_id ?? payment.subscription_id,
    deliveryPin: issuedPin,
  };
}
