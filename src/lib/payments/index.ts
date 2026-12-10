import { PaystackSkeletonProvider } from "@/lib/payments/paystack.skeleton";
import { StripeTestPaymentProvider } from "@/lib/payments/stripe";
import type { PaymentProvider, SupportedPaymentProvider } from "@/lib/payments/types";

export function getPaymentProvider(
  override?: SupportedPaymentProvider
): PaymentProvider {
  const configured =
    override ??
    ((process.env.PAYMENT_PROVIDER as SupportedPaymentProvider | undefined) || "stripe");

  if (configured === "paystack") {
    return new PaystackSkeletonProvider();
  }

  return new StripeTestPaymentProvider();
}

export * from "@/lib/payments/types";
