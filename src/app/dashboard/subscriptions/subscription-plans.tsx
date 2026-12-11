"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label, Select } from "@/components/ui/input";
import type { PaymentProviderOption, SupportedPaymentProvider } from "@/lib/payments/types";
import { formatNaira } from "@/lib/utils";

interface SubscriptionPlan {
  id: string;
  name: string;
  description: string;
  priceKobo: number;
  durationDays: number;
  features: string[];
}

interface SubscriptionRecord {
  id: string;
  planId: string;
  status: string;
  startsAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

interface SubscriptionPlansProps {
  plans: SubscriptionPlan[];
  subscriptions: SubscriptionRecord[];
  paymentProviders: PaymentProviderOption[];
  loadError: boolean;
  paymentReturn: {
    provider: "paystack" | "stripe" | null;
    reference: string | null;
    cancelled: boolean;
  };
}

function getError(value: unknown): string | null {
  if (typeof value !== "object" || value === null || !("error" in value)) return null;
  return typeof value.error === "string" ? value.error : null;
}

export function SubscriptionPlans({
  plans,
  subscriptions,
  paymentProviders,
  loadError,
  paymentReturn,
}: SubscriptionPlansProps) {
  const router = useRouter();
  const [loadingPlan, setLoadingPlan] = React.useState<string | null>(null);
  const [paymentProvider, setPaymentProvider] = React.useState<SupportedPaymentProvider>(
    () =>
      paymentProviders.find((provider) => provider.isDefault && provider.configured)?.id ??
      paymentProviders.find((provider) => provider.configured)?.id ??
      "paystack"
  );
  const [notice, setNotice] = React.useState<{ error: boolean; text: string } | null>(null);
  const verificationAttempted = React.useRef<string | null>(null);
  const activeSubscription = subscriptions.find(
    (subscription) => subscription.status === "active"
  );
  const paymentProviderReady = paymentProviders.some(
    (provider) => provider.id === paymentProvider && provider.configured
  );

  React.useEffect(() => {
    if (paymentReturn.cancelled) return;
    if (!paymentReturn.provider || !paymentReturn.reference) return;

    const key = `${paymentReturn.provider}:${paymentReturn.reference}`;
    if (verificationAttempted.current === key) return;
    verificationAttempted.current = key;

    async function verifyPayment() {
      try {
        const response = await fetch("/api/payments/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: paymentReturn.provider,
            reference: paymentReturn.reference,
          }),
        });
        const result: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          setNotice({
            error: true,
            text:
              getError(result) ??
              "Subscription payment is not confirmed. Your plan remains inactive until server verification.",
          });
          return;
        }
        if (
          typeof result !== "object" ||
          result === null ||
          !("paymentKind" in result) ||
          result.paymentKind !== "subscription"
        ) {
          setNotice({
            error: true,
            text: "The verified payment does not belong to a subscription. Your plan status is unchanged.",
          });
          return;
        }
        setNotice({ error: false, text: "Payment verified. Your subscription is active." });
        router.refresh();
      } catch {
        setNotice({
          error: true,
          text: "Could not verify payment. Your plan remains inactive until server verification.",
        });
      }
    }

    void verifyPayment();
  }, [paymentReturn.cancelled, paymentReturn.provider, paymentReturn.reference, router]);

  const visibleNotice = paymentReturn.cancelled
    ? { error: true, text: "Checkout was cancelled. No subscription payment was confirmed." }
    : notice;

  async function selectPlan(planId: string) {
    setLoadingPlan(planId);
    setNotice(null);
    try {
      const response = await fetch("/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentKind: "subscription",
          referenceId: planId,
          provider: paymentProvider,
        }),
      });
      const result: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        setNotice({
          error: true,
          text: getError(result) ?? "Could not start subscription checkout.",
        });
        return;
      }
      if (
        typeof result === "object" &&
        result !== null &&
        "activatedFree" in result &&
        result.activatedFree === true
      ) {
        setNotice({ error: false, text: "Your free plan has been activated." });
        router.refresh();
        return;
      }
      if (
        typeof result !== "object" ||
        result === null ||
        !("checkoutUrl" in result) ||
        typeof result.checkoutUrl !== "string"
      ) {
        setNotice({ error: true, text: "Checkout did not return a valid payment link." });
        return;
      }
      window.location.assign(result.checkoutUrl);
    } catch {
      setNotice({ error: true, text: "Could not reach checkout. Please try again." });
    } finally {
      setLoadingPlan(null);
    }
  }

  return (
    <div className="space-y-5">
      {visibleNotice && (
        <p
          role={visibleNotice.error ? "alert" : "status"}
          className={`rounded-lg border px-4 py-3 text-sm ${
            visibleNotice.error
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {visibleNotice.text}
        </p>
      )}
      {!visibleNotice && paymentReturn.provider && !paymentReturn.reference && (
        <p role="status" className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
          Waiting for the payment reference. The subscription is not marked active until server verification.
        </p>
      )}
      {loadError ? (
        <Card>
          <CardContent className="p-5">
            <p role="alert" className="text-sm text-red-700">
              Subscription plans or your account history could not be loaded.
            </p>
          </CardContent>
        </Card>
      ) : plans.length === 0 ? (
        <Card>
          <CardContent className="p-5 text-sm text-slate-600">
            No subscription plans are currently available.
          </CardContent>
        </Card>
      ) : (
        <>
          {plans.some((plan) => plan.priceKobo > 0) && (
            <div className="max-w-sm space-y-2">
              <Label htmlFor="subscription-payment-provider">Test payment provider</Label>
              <Select
                id="subscription-payment-provider"
                value={paymentProvider}
                onChange={(event) =>
                  setPaymentProvider(event.target.value as SupportedPaymentProvider)
                }
              >
                {paymentProviders.map((provider) => (
                  <option
                    key={provider.id}
                    value={provider.id}
                    disabled={!provider.configured}
                  >
                    {provider.id === "stripe"
                      ? "Stripe standard Checkout (test mode)"
                      : "Paystack (NGN test mode)"}
                    {!provider.configured ? " — not configured" : ""}
                  </option>
                ))}
              </Select>
              <p className="text-xs text-slate-500">
                Stripe is a separate platform checkout; it does not provide vendor payouts.
              </p>
              {!paymentProviderReady && (
                <p role="status" className="text-xs text-amber-800">
                  Configure this provider’s test secret key before subscribing.
                </p>
              )}
            </div>
          )}
          <div className="grid gap-4 lg:grid-cols-3">
            {plans.map((plan) => {
              const isCurrent = activeSubscription?.planId === plan.id;
              return (
                <Card
                  key={plan.id}
                  className={isCurrent ? "border-teal-500 ring-1 ring-teal-500" : ""}
                >
                  <CardHeader>
                    <div className="flex items-start justify-between gap-3">
                      <CardTitle>{plan.name}</CardTitle>
                      {isCurrent && <Badge variant="success">Current plan</Badge>}
                    </div>
                    <CardDescription>{plan.description}</CardDescription>
                    <p className="pt-2 text-2xl font-bold text-[#0f2942]">
                      {plan.priceKobo === 0 ? "Free" : formatNaira(plan.priceKobo)}
                      {plan.priceKobo > 0 && (
                        <span className="text-sm font-normal text-slate-500">
                          {" "}
                          / {plan.durationDays} days
                        </span>
                      )}
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <ul className="space-y-2 text-sm text-slate-700">
                      {plan.features.map((feature) => (
                        <li key={feature} className="flex gap-2">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                    <Button
                      className="w-full"
                      variant={isCurrent ? "outline" : "accent"}
                      disabled={
                        isCurrent ||
                        loadingPlan !== null ||
                        (plan.priceKobo > 0 && !paymentProviderReady)
                      }
                      onClick={() => void selectPlan(plan.id)}
                    >
                      {loadingPlan === plan.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : isCurrent ? (
                        "Current plan"
                      ) : plan.priceKobo === 0 ? (
                        "Activate free plan"
                      ) : (
                        `Subscribe with ${paymentProvider === "stripe" ? "Stripe" : "Paystack"} test checkout`
                      )}
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {subscriptions.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Subscription history</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {subscriptions.map((subscription) => (
              <div
                key={subscription.id}
                className="flex flex-col justify-between gap-1 border-b border-slate-100 pb-3 last:border-0 sm:flex-row"
              >
                <span className="font-medium text-slate-800">
                  {plans.find((plan) => plan.id === subscription.planId)?.name ?? subscription.planId}
                </span>
                <span className="text-sm capitalize text-slate-600">
                  {subscription.status.replace("_", " ")}
                  {subscription.expiresAt
                    ? ` · expires ${new Date(subscription.expiresAt).toLocaleDateString()}`
                    : ""}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
