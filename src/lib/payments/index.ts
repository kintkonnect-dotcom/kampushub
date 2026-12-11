import { PaystackPaymentProvider } from "@/lib/payments/paystack";
import { StripeTestPaymentProvider } from "@/lib/payments/stripe";
import type {
  PaymentProvider,
  PaymentProviderOption,
  SupportedPaymentProvider,
} from "@/lib/payments/types";

export function isPaymentProviderConfigured(provider: SupportedPaymentProvider): boolean {
  if (provider === "paystack") {
    return Boolean(process.env.PAYSTACK_SECRET_KEY?.startsWith("sk_test_"));
  }
  return Boolean(process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_"));
}

export function getAvailablePaymentProviders(): PaymentProviderOption[] {
  const defaultProvider =
    (process.env.PAYMENT_PROVIDER as SupportedPaymentProvider | undefined) || "paystack";

  return [
    {
      id: "paystack",
      label: "Paystack Nigeria (NGN — Card, Transfer, USSD)",
      configured: isPaymentProviderConfigured("paystack"),
      isDefault: defaultProvider === "paystack",
    },
    {
      id: "stripe",
      label: "Stripe (Test Mode Card Checkout)",
      configured: isPaymentProviderConfigured("stripe"),
      isDefault: defaultProvider === "stripe",
    },
  ];
}

export function getPaymentProvider(
  override?: SupportedPaymentProvider
): PaymentProvider {
  const configured =
    override ??
    ((process.env.PAYMENT_PROVIDER as SupportedPaymentProvider | undefined) || "paystack");

  if (configured === "paystack") {
    return new PaystackPaymentProvider();
  }

  return new StripeTestPaymentProvider();
}

export * from "@/lib/payments/types";
