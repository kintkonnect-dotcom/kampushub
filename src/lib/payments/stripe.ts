import Stripe from "stripe";
import type {
  CheckoutSessionInput,
  CheckoutSessionResult,
  ParsedWebhookEvent,
  PaymentProvider,
  VerifiedPaymentResult,
} from "@/lib/payments/types";

function getStripeClient(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new Error("STRIPE_SECRET_KEY is not configured on the server.");
  }
  if (!secretKey.startsWith("sk_test_")) {
    throw new Error("Stripe live keys are disabled; configure a test-mode secret key.");
  }
  return new Stripe(secretKey);
}

export class StripeTestPaymentProvider implements PaymentProvider {
  readonly name = "stripe" as const;
  readonly isProductionReady = false; // Explicitly Stripe Test Mode for Buildathon MVP

  async createCheckoutSession(input: CheckoutSessionInput): Promise<CheckoutSessionResult> {
    const stripe = getStripeClient();

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: input.customerEmail,
      payment_method_types: ["card"],
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "ngn",
            unit_amount: input.amountKobo,
            product_data: {
              name: input.title,
              description: input.description ?? "KAMPUSHUB Test Mode Payment",
            },
          },
        },
      ],
      metadata: {
        payment_id: input.paymentId,
        payment_kind: input.paymentKind,
        reference_id: input.referenceId,
        user_id: input.userId,
        ...(input.metadata ?? {}),
      },
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
    });

    if (!session.url) {
      throw new Error("Stripe Checkout did not return a session URL.");
    }

    const isTestMode = !process.env.STRIPE_SECRET_KEY?.startsWith("sk_live_");

    return {
      provider: "stripe",
      providerReference: session.id,
      checkoutUrl: session.url,
      isTestMode,
    };
  }

  async verifyPayment(providerReference: string): Promise<VerifiedPaymentResult> {
    const stripe = getStripeClient();
    const session = await stripe.checkout.sessions.retrieve(providerReference, {
      expand: ["payment_intent.latest_charge.balance_transaction"],
    });

    let gatewayFeeKobo: number | null = null;
    const pi = session.payment_intent;
    if (pi && typeof pi !== "string") {
      const charge = pi.latest_charge;
      if (charge && typeof charge !== "string") {
        const bt = charge.balance_transaction;
        if (bt && typeof bt !== "string" && typeof bt.fee === "number") {
          gatewayFeeKobo = bt.fee;
        }
      }
    }

    const metadata: Record<string, string> = {};
    for (const [k, v] of Object.entries(session.metadata ?? {})) {
      if (typeof v === "string") metadata[k] = v;
    }

    return {
      provider: "stripe",
      providerReference: session.id,
      paid: session.payment_status === "paid",
      amountKobo: session.amount_total ?? 0,
      currency: (session.currency ?? "ngn").toUpperCase(),
      gatewayFeeKobo,
      isTestMode: !session.livemode,
      metadata,
      rawStatus: session.payment_status,
    };
  }

  async parseWebhookEvent(
    rawBody: string,
    signatureHeader: string | null
  ): Promise<ParsedWebhookEvent> {
    const stripe = getStripeClient();
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    if (!webhookSecret) {
      throw new Error("STRIPE_WEBHOOK_SECRET is not configured.");
    }
    if (!signatureHeader) {
      throw new Error("Missing stripe-signature header.");
    }

    const event = stripe.webhooks.constructEvent(rawBody, signatureHeader, webhookSecret);

    if (
      event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded"
    ) {
      const session = event.data.object as Stripe.Checkout.Session;
      const metadata = session.metadata ?? {};
      return {
        provider: "stripe",
        eventId: event.id,
        eventType: event.type,
        outcome: null,
        providerReference: session.id,
        paymentKind:
          metadata.payment_kind === "subscription"
            ? "subscription"
            : metadata.payment_kind === "wallet_topup"
              ? "wallet_topup"
              : metadata.payment_kind === "order"
              ? "order"
              : null,
        referenceId: metadata.reference_id ?? null,
        amountKobo: session.amount_total,
        gatewayFeeKobo: null,
        isTestMode: !event.livemode,
        paid: session.payment_status === "paid",
        rawPayload: event as unknown as Record<string, unknown>,
      };
    }

    if (
      event.type === "checkout.session.async_payment_failed" ||
      event.type === "checkout.session.expired"
    ) {
      const session = event.data.object as Stripe.Checkout.Session;
      const metadata = session.metadata ?? {};
      return {
        provider: "stripe",
        eventId: event.id,
        eventType: event.type,
        outcome:
          event.type === "checkout.session.expired" ? "abandoned" : "failed",
        providerReference: session.id,
        paymentKind:
          metadata.payment_kind === "subscription"
            ? "subscription"
            : metadata.payment_kind === "wallet_topup"
              ? "wallet_topup"
              : metadata.payment_kind === "order"
                ? "order"
                : null,
        referenceId: metadata.reference_id ?? null,
        amountKobo: session.amount_total,
        gatewayFeeKobo: null,
        isTestMode: !event.livemode,
        paid: false,
        rawPayload: event as unknown as Record<string, unknown>,
      };
    }

    return {
      provider: "stripe",
      eventId: event.id,
      eventType: event.type,
      outcome: null,
      providerReference: null,
      paymentKind: null,
      referenceId: null,
      amountKobo: null,
      gatewayFeeKobo: null,
      isTestMode: !event.livemode,
      paid: false,
      rawPayload: event as unknown as Record<string, unknown>,
    };
  }

  async getTransactionStatus(providerReference: string) {
    const verified = await this.verifyPayment(providerReference);
    return { status: verified.rawStatus, paid: verified.paid };
  }

  async refundPayment(providerReference: string, amountKobo?: number) {
    const stripe = getStripeClient();
    const session = await stripe.checkout.sessions.retrieve(providerReference);
    if (!session.payment_intent || typeof session.payment_intent !== "string") {
      return {
        refunded: false,
        refundReference: null,
        note: "No payment_intent found for this Checkout session.",
      };
    }

    const refund = await stripe.refunds.create({
      payment_intent: session.payment_intent,
      ...(amountKobo ? { amount: amountKobo } : {}),
    });

    return {
      refunded: refund.status === "succeeded" || refund.status === "pending",
      refundReference: refund.id,
      note: `Stripe test-mode refund status: ${refund.status}`,
    };
  }
}
