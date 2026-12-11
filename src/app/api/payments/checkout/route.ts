import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getApiAuthContext, requireCompletedProfile } from "@/lib/auth/api";
import { calculateCommissionSplit } from "@/lib/ledger/service";
import { getPaymentProvider, isPaymentProviderConfigured } from "@/lib/payments";
import type { CheckoutSessionResult } from "@/lib/payments/types";
import { getConfiguredAppOrigin } from "@/lib/app-origin";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { checkoutRequestSchema } from "@/lib/validations/schemas";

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

  const parsed = checkoutRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid checkout payload." },
      { status: 400 }
    );
  }

  const provider = parsed.data.provider;
  const paymentId = crypto.randomUUID();
  const providerImpl = getPaymentProvider(provider);

  if (parsed.data.paymentKind === "order") {
    if (!isPaymentProviderConfigured(provider)) {
      return NextResponse.json(
        {
          error:
            provider === "paystack"
              ? "A Paystack test-mode secret key is not configured."
              : "STRIPE_SECRET_KEY is not configured in environment variables.",
        },
        { status: 503 }
      );
    }

    const origin = getConfiguredAppOrigin();
    if (!origin) {
      return NextResponse.json(
        { error: "Set a valid NEXT_PUBLIC_APP_URL before starting checkout." },
        { status: 503 }
      );
    }

    const { data: order } = await admin
      .from("orders")
      .select("*, product:products(title)")
      .eq("id", parsed.data.referenceId)
      .maybeSingle();

    if (!order || order.buyer_id !== ctx.userId) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }
    if (order.payment_status === "paid") {
      return NextResponse.json({ error: "Order is already paid." }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const { data: activeSubscription, error: subscriptionError } = await admin
      .from("subscriptions")
      .select("plan:subscription_plans(commission_bps)")
      .eq("user_id", order.seller_id)
      .eq("status", "active")
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
      .order("starts_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();
    if (subscriptionError) {
      console.error("Seller commission plan lookup failed", { code: subscriptionError.code });
      return NextResponse.json({ error: "Could not determine the seller commission rate." }, { status: 503 });
    }

    let commissionBps: number | null = null;
    if (activeSubscription) {
      const activePlan = Array.isArray(activeSubscription.plan)
        ? activeSubscription.plan[0]
        : activeSubscription.plan;
      commissionBps = activePlan?.commission_bps ?? null;
    }
    if (!activeSubscription) {
      const { data: freePlan, error: freePlanError } = await admin
        .from("subscription_plans")
        .select("commission_bps")
        .eq("id", "free")
        .eq("is_active", true)
        .maybeSingle();
      if (freePlanError || !freePlan) {
        console.error("Default seller commission plan is unavailable", {
          code: freePlanError?.code,
        });
        return NextResponse.json({ error: "Could not determine the seller commission rate." }, { status: 503 });
      }
      commissionBps = freePlan.commission_bps;
    }
    if (
      commissionBps === null ||
      !Number.isInteger(commissionBps) ||
      commissionBps < 0 ||
      commissionBps > 2500
    ) {
      console.error("Seller commission rate is invalid", { sellerId: order.seller_id });
      return NextResponse.json({ error: "The seller commission rate is not configured correctly." }, { status: 503 });
    }
    const grossAmountKobo = Number(order.total_amount_kobo);
    const split = calculateCommissionSplit(Number(order.agreed_amount_kobo), commissionBps);

    const product = Array.isArray(order.product) ? order.product[0] : order.product;
    const successUrl =
      provider === "stripe"
        ? `${origin}/marketplace/${order.product_id}?payment=return&provider=stripe&session_id={CHECKOUT_SESSION_ID}`
        : `${origin}/marketplace/${order.product_id}?payment=return&provider=paystack`;
    const cancelUrl = `${origin}/marketplace/${order.product_id}?payment=cancelled&order_id=${encodeURIComponent(order.id)}`;

    let session: CheckoutSessionResult;
    try {
      session = await providerImpl.createCheckoutSession({
        paymentId,
        paymentKind: "order",
        referenceId: order.id,
        userId: ctx.userId,
        customerEmail: ctx.email,
        title: `KAMPUSHUB Order ${order.order_number}`,
        description: product?.title ?? "Campus Marketplace Order",
        amountKobo: grossAmountKobo,
        currency: "NGN",
        successUrl,
        cancelUrl,
      });
    } catch (error) {
      console.error("Order checkout initialization failed", {
        provider,
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
      return NextResponse.json(
        { error: "Could not initialize test checkout. Your order remains unpaid." },
        { status: 502 }
      );
    }

    const { error: paymentInsertError } = await admin.from("payments").insert({
      id: paymentId,
      user_id: ctx.userId,
      order_id: order.id,
      payment_kind: "order",
      provider: session.provider,
      provider_reference: session.providerReference,
      gross_amount_kobo: grossAmountKobo,
      commission_bps: commissionBps,
      commission_kobo: split.commissionKobo,
      seller_net_kobo: split.sellerNetKobo,
      currency: "NGN",
      status: "pending",
      is_test_mode: session.isTestMode,
    });

    if (paymentInsertError) {
      console.error("Order payment record creation failed", {
        code: paymentInsertError.code,
      });
      return NextResponse.json(
        { error: "Checkout could not be recorded. Your order remains unpaid; contact support before retrying." },
        { status: 503 }
      );
    }

    const { error: orderUpdateError } = await admin
      .from("orders")
      .update({ payment_status: "pending" })
      .eq("id", order.id);
    if (orderUpdateError) {
      console.error("Order payment status update failed", {
        code: orderUpdateError.code,
      });
      return NextResponse.json(
        { error: "Checkout was initialized but the order status could not be updated. Do not retry payment; contact support." },
        { status: 503 }
      );
    }

    return NextResponse.json({
      checkoutUrl: session.checkoutUrl,
      providerReference: session.providerReference,
      provider: session.provider,
    });
  }

  // Subscription checkout
  const { data: plan } = await admin
    .from("subscription_plans")
    .select("*")
    .eq("id", parsed.data.referenceId)
    .eq("is_active", true)
    .maybeSingle();

  if (!plan) {
    return NextResponse.json({ error: "Subscription plan not found." }, { status: 404 });
  }

  if (Number(plan.price_kobo) === 0) {
    const { data: sub, error: freeSubscriptionError } = await admin
      .from("subscriptions")
      .insert({
        user_id: ctx.userId,
        plan_id: plan.id,
        status: "active",
        starts_at: new Date().toISOString(),
        expires_at: null,
      })
      .select("id")
      .single();

    if (freeSubscriptionError || !sub) {
      console.error("Free subscription activation failed", {
        code: freeSubscriptionError?.code,
      });
      return NextResponse.json(
        { error: "Could not activate the free subscription plan." },
        { status: 500 }
      );
    }

    return NextResponse.json({ activatedFree: true, subscriptionId: sub?.id });
  }

  if (!isPaymentProviderConfigured(provider)) {
    return NextResponse.json(
      {
        error:
          provider === "paystack"
            ? "A Paystack test-mode secret key is not configured."
            : "STRIPE_SECRET_KEY is not configured in environment variables.",
      },
      { status: 503 }
    );
  }
  const origin = getConfiguredAppOrigin();
  if (!origin) {
    return NextResponse.json(
      { error: "Set a valid NEXT_PUBLIC_APP_URL before starting checkout." },
      { status: 503 }
    );
  }

  const { data: sub, error: subErr } = await admin
    .from("subscriptions")
    .insert({
      user_id: ctx.userId,
      plan_id: plan.id,
      status: "pending_payment",
    })
    .select("id")
    .single();

  if (subErr || !sub) {
    return NextResponse.json(
      { error: subErr?.message ?? "Could not create subscription record." },
      { status: 500 }
    );
  }

  const successUrl =
    provider === "stripe"
      ? `${origin}/dashboard/subscriptions?provider=stripe&session_id={CHECKOUT_SESSION_ID}`
      : `${origin}/dashboard/subscriptions?provider=paystack`;

  let session: CheckoutSessionResult;
  try {
    session = await providerImpl.createCheckoutSession({
      paymentId,
      paymentKind: "subscription",
      referenceId: sub.id,
      userId: ctx.userId,
      customerEmail: ctx.email,
      title: `KAMPUSHUB ${plan.name} Plan`,
      description: plan.description,
      amountKobo: Number(plan.price_kobo),
      currency: "NGN",
      successUrl,
      cancelUrl: `${origin}/dashboard/subscriptions?cancelled=1`,
    });
  } catch (error) {
    console.error("Subscription checkout initialization failed", {
      provider,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    const { error: cancelError } = await admin
      .from("subscriptions")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
      .eq("id", sub.id);
    if (cancelError) {
      console.error("Failed to cancel uninitialized subscription", { code: cancelError.code });
    }
    return NextResponse.json(
      { error: "Could not initialize subscription checkout." },
      { status: 502 }
    );
  }

  const { error: paymentInsertError } = await admin.from("payments").insert({
    id: paymentId,
    user_id: ctx.userId,
    subscription_id: sub.id,
    payment_kind: "subscription",
    provider: session.provider,
    provider_reference: session.providerReference,
    gross_amount_kobo: Number(plan.price_kobo),
    commission_bps: 0,
    commission_kobo: 0,
    seller_net_kobo: 0,
    currency: "NGN",
    status: "pending",
    is_test_mode: session.isTestMode,
  });
  if (paymentInsertError) {
    console.error("Subscription payment record creation failed", {
      code: paymentInsertError.code,
    });
    const { error: cancelError } = await admin
      .from("subscriptions")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
      .eq("id", sub.id);
    if (cancelError) {
      console.error("Failed to cancel subscription without payment record", {
        code: cancelError.code,
      });
    }
    return NextResponse.json(
      { error: "Checkout could not be recorded. The subscription was not activated." },
      { status: 503 }
    );
  }

  return NextResponse.json({
    checkoutUrl: session.checkoutUrl,
    providerReference: session.providerReference,
    provider: session.provider,
  });
}
