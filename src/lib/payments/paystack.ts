import crypto from "node:crypto";
import type {
  CheckoutSessionInput,
  CheckoutSessionResult,
  ParsedWebhookEvent,
  PaymentProvider,
  VerifiedPaymentResult,
} from "@/lib/payments/types";

const PAYSTACK_BASE_URL = "https://api.paystack.co";

function getPaystackSecretKey(): string {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) {
    throw new Error("PAYSTACK_SECRET_KEY is not configured on the server.");
  }
  if (!secretKey.startsWith("sk_test_")) {
    throw new Error("Paystack live keys are disabled; configure a test-mode secret key.");
  }
  return secretKey;
}

interface PaystackApiResponse<T> {
  status: boolean;
  message: string;
  data: T;
}

interface PaystackInitializeData {
  authorization_url: string;
  access_code: string;
  reference: string;
}

interface PaystackVerifyData {
  id: number;
  domain: "test" | "live" | string;
  status: string;
  reference: string;
  amount: number;
  currency: string;
  fees?: number | null;
  metadata?: Record<string, unknown> | null;
}

interface PaystackRefundData {
  id?: number;
  status?: string;
  transaction_reference?: string;
}

export class PaystackPaymentProvider implements PaymentProvider {
  readonly name = "paystack" as const;

  get isProductionReady(): boolean {
    return false;
  }

  async createCheckoutSession(input: CheckoutSessionInput): Promise<CheckoutSessionResult> {
    const secretKey = getPaystackSecretKey();
    const reference = `KH_${input.paymentKind}_${input.paymentId.replace(/-/g, "").slice(0, 10)}_${Date.now()}`;

    const res = await fetch(`${PAYSTACK_BASE_URL}/transaction/initialize`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: input.customerEmail,
        amount: String(input.amountKobo),
        currency: input.currency || "NGN",
        reference,
        callback_url: input.successUrl,
        channels: ["card", "bank", "ussd", "bank_transfer", "mobile_money"],
        metadata: {
          payment_id: input.paymentId,
          payment_kind: input.paymentKind,
          reference_id: input.referenceId,
          user_id: input.userId,
          cancel_action: input.cancelUrl,
          title: input.title,
          ...(input.metadata ?? {}),
        },
      }),
    });

    const json = (await res.json()) as PaystackApiResponse<PaystackInitializeData>;
    if (!res.ok || !json.status || !json.data?.authorization_url) {
      throw new Error(json.message || "Paystack transaction initialization failed.");
    }

    return {
      provider: "paystack",
      providerReference: json.data.reference,
      checkoutUrl: json.data.authorization_url,
      isTestMode: !secretKey.startsWith("sk_live_"),
    };
  }

  async verifyPayment(providerReference: string): Promise<VerifiedPaymentResult> {
    const secretKey = getPaystackSecretKey();
    const res = await fetch(
      `${PAYSTACK_BASE_URL}/transaction/verify/${encodeURIComponent(providerReference)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${secretKey}`,
        },
        cache: "no-store",
      }
    );

    const json = (await res.json()) as PaystackApiResponse<PaystackVerifyData>;
    if (!res.ok || !json.status || !json.data) {
      throw new Error(json.message || "Unable to verify Paystack transaction.");
    }

    const d = json.data;
    const metadata: Record<string, string> = {};
    if (d.metadata && typeof d.metadata === "object") {
      for (const [k, v] of Object.entries(d.metadata)) {
        if (typeof v === "string") {
          metadata[k] = v;
        } else if (typeof v === "number" || typeof v === "boolean") {
          metadata[k] = String(v);
        }
      }
    }

    const isTestMode = d.domain ? d.domain !== "live" : !secretKey.startsWith("sk_live_");

    return {
      provider: "paystack",
      providerReference: d.reference,
      paid: d.status === "success",
      amountKobo: Number(d.amount ?? 0),
      currency: String(d.currency ?? "NGN").toUpperCase(),
      gatewayFeeKobo: typeof d.fees === "number" ? d.fees : null,
      isTestMode,
      metadata,
      rawStatus: d.status,
    };
  }

  async parseWebhookEvent(
    rawBody: string,
    signatureHeader: string | null
  ): Promise<ParsedWebhookEvent> {
    const secret = process.env.PAYSTACK_WEBHOOK_SECRET || process.env.PAYSTACK_SECRET_KEY;
    if (!secret) {
      throw new Error("PAYSTACK_WEBHOOK_SECRET or PAYSTACK_SECRET_KEY is not configured.");
    }
    if (!signatureHeader) {
      throw new Error("Missing x-paystack-signature header.");
    }

    const expectedHex = crypto.createHmac("sha512", secret).update(rawBody).digest("hex");
    const sigBuf = Buffer.from(signatureHeader, "utf8");
    const expectedBuf = Buffer.from(expectedHex, "utf8");

    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      throw new Error("Invalid Paystack webhook signature.");
    }

    const payload = JSON.parse(rawBody) as {
      event?: string;
      data?: PaystackVerifyData;
    };

    const eventType = payload.event ?? "unknown";
    const ref = payload.data?.reference ?? null;
    const eventId = payload.data?.id ? `${eventType}:${payload.data.id}` : `${eventType}:${ref ?? crypto.randomUUID()}`;

    if (eventType === "charge.success" && ref) {
      const data = payload.data;
      const metadata: Record<string, string> = {};
      if (data?.metadata && typeof data.metadata === "object") {
        for (const [key, value] of Object.entries(data.metadata)) {
          if (typeof value === "string") {
            metadata[key] = value;
          } else if (typeof value === "number" || typeof value === "boolean") {
            metadata[key] = String(value);
          }
        }
      }

      return {
        provider: "paystack",
        eventId,
        eventType,
        outcome: null,
        providerReference: ref,
        paymentKind:
          metadata.payment_kind === "subscription"
            ? "subscription"
            : metadata.payment_kind === "wallet_topup"
              ? "wallet_topup"
              : metadata.payment_kind === "order"
              ? "order"
              : null,
        referenceId: metadata.reference_id ?? null,
        amountKobo: Number(data?.amount ?? 0),
        gatewayFeeKobo: typeof data?.fees === "number" ? data.fees : null,
        isTestMode: data?.domain ? data.domain !== "live" : !secret.startsWith("sk_live_"),
        paid: true,
        rawPayload: payload as unknown as Record<string, unknown>,
      };
    }

    return {
      provider: "paystack",
      eventId,
      eventType,
      outcome: eventType === "charge.failed" ? "failed" : null,
      providerReference: ref,
      paymentKind: null,
      referenceId: null,
      amountKobo: typeof payload.data?.amount === "number" ? payload.data.amount : null,
      gatewayFeeKobo: typeof payload.data?.fees === "number" ? payload.data.fees : null,
      isTestMode: payload.data?.domain ? payload.data.domain !== "live" : !secret.startsWith("sk_live_"),
      paid: false,
      rawPayload: payload as unknown as Record<string, unknown>,
    };
  }

  async getTransactionStatus(providerReference: string) {
    const verified = await this.verifyPayment(providerReference);
    return { status: verified.rawStatus, paid: verified.paid };
  }

  async refundPayment(providerReference: string, amountKobo?: number) {
    const secretKey = getPaystackSecretKey();
    const res = await fetch(`${PAYSTACK_BASE_URL}/refund`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        transaction: providerReference,
        ...(amountKobo ? { amount: amountKobo } : {}),
      }),
    });

    const json = (await res.json()) as PaystackApiResponse<PaystackRefundData>;
    if (!res.ok || !json.status) {
      return {
        refunded: false,
        refundReference: null,
        note: json.message || "Paystack refund request failed.",
      };
    }

    return {
      refunded: true,
      refundReference: json.data?.id ? String(json.data.id) : providerReference,
      note: json.message || `Paystack refund initiated (${json.data?.status ?? "pending"}).`,
    };
  }
}
