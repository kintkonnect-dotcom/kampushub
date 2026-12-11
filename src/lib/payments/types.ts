export type SupportedPaymentProvider = "stripe" | "paystack";

export interface PaymentProviderOption {
  id: SupportedPaymentProvider;
  label: string;
  configured: boolean;
  isDefault: boolean;
}

export interface CheckoutSessionInput {
  paymentId: string;
  paymentKind: "order" | "subscription" | "wallet_topup";
  referenceId: string;
  userId: string;
  customerEmail: string;
  title: string;
  description?: string;
  amountKobo: number;
  currency: "NGN";
  successUrl: string;
  cancelUrl: string;
  metadata?: Record<string, string>;
}

export interface CheckoutSessionResult {
  provider: SupportedPaymentProvider;
  providerReference: string;
  checkoutUrl: string;
  isTestMode: boolean;
}

export interface VerifiedPaymentResult {
  provider: SupportedPaymentProvider;
  providerReference: string;
  paid: boolean;
  amountKobo: number;
  currency: string;
  gatewayFeeKobo: number | null;
  isTestMode: boolean;
  metadata: Record<string, string>;
  rawStatus: string;
}

export interface ParsedWebhookEvent {
  provider: SupportedPaymentProvider;
  eventId: string;
  eventType: string;
  outcome: "failed" | "abandoned" | null;
  providerReference: string | null;
  paymentKind: "order" | "subscription" | "wallet_topup" | null;
  referenceId: string | null;
  amountKobo: number | null;
  gatewayFeeKobo: number | null;
  isTestMode: boolean;
  paid: boolean;
  rawPayload: Record<string, unknown>;
}

export interface PaymentProvider {
  readonly name: SupportedPaymentProvider;
  readonly isProductionReady: boolean;

  createCheckoutSession(input: CheckoutSessionInput): Promise<CheckoutSessionResult>;
  verifyPayment(providerReference: string): Promise<VerifiedPaymentResult>;
  parseWebhookEvent(rawBody: string, signatureHeader: string | null): Promise<ParsedWebhookEvent>;
  getTransactionStatus(providerReference: string): Promise<{ status: string; paid: boolean }>;
  refundPayment(providerReference: string, amountKobo?: number): Promise<{
    refunded: boolean;
    refundReference: string | null;
    note: string;
  }>;
}
