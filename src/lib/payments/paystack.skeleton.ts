import type {
  CheckoutSessionInput,
  CheckoutSessionResult,
  ParsedWebhookEvent,
  PaymentProvider,
  VerifiedPaymentResult,
} from "@/lib/payments/types";

/**
 * Paystack integration boundary (skeleton only).
 * NOT enabled and NOT production-ready. Never claim live Paystack payments or payouts
 * until Paystack API integration, webhook verification, and compliance checks are implemented and tested.
 */
export class PaystackSkeletonProvider implements PaymentProvider {
  readonly name = "paystack" as const;
  readonly isProductionReady = false;

  async createCheckoutSession(_input: CheckoutSessionInput): Promise<CheckoutSessionResult> {
    throw new Error(
      "Paystack adapter is an integration skeleton only and is not enabled in this Buildathon MVP. Use Stripe test mode."
    );
  }

  async verifyPayment(_providerReference: string): Promise<VerifiedPaymentResult> {
    throw new Error(
      "Paystack payment verification is not enabled in this Buildathon MVP."
    );
  }

  async parseWebhookEvent(): Promise<ParsedWebhookEvent> {
    throw new Error(
      "Paystack webhook handling is not enabled in this Buildathon MVP."
    );
  }

  async getTransactionStatus(): Promise<{ status: string; paid: boolean }> {
    throw new Error("Paystack status check is not enabled in this Buildathon MVP.");
  }

  async refundPayment(): Promise<{
    refunded: boolean;
    refundReference: string | null;
    note: string;
  }> {
    return {
      refunded: false,
      refundReference: null,
      note: "Paystack refunds are not implemented in this MVP.",
    };
  }
}
