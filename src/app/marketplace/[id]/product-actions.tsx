"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Flag, Loader2, MessageSquare, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import type { PaymentProviderOption, SupportedPaymentProvider } from "@/lib/payments/types";
import { formatNaira } from "@/lib/utils";

export function ProductActions({
  productId,
  sellerId,
  title,
  priceKobo,
  maxQuantity,
  paymentProviders,
  isOwner,
  isAuthenticated,
  paymentReturn,
}: {
  productId: string;
  sellerId: string;
  title: string;
  priceKobo: number;
  maxQuantity: number;
  paymentProviders: PaymentProviderOption[];
  isOwner: boolean;
  isAuthenticated: boolean;
  paymentReturn: {
    provider: "paystack" | "stripe" | null;
    reference: string | null;
    cancelled: boolean;
    orderId: string | null;
  };
}) {
  const router = useRouter();
  const [quantity, setQuantity] = React.useState(1);
  const [deliveryMethod, setDeliveryMethod] = React.useState<"campus_delivery" | "pickup">(
    "campus_delivery"
  );
  const [deliveryAddress, setDeliveryAddress] = React.useState("");
  const [paymentProvider, setPaymentProvider] = React.useState<SupportedPaymentProvider>(
    () =>
      paymentProviders.find((provider) => provider.isDefault && provider.configured)?.id ??
      paymentProviders.find((provider) => provider.configured)?.id ??
      "paystack"
  );
  const [buyerNote, setBuyerNote] = React.useState("");
  const [offerMessage, setOfferMessage] = React.useState(
    `Hi! I'm interested in "${title}". Is the price negotiable?`
  );
  const [reportReason, setReportReason] = React.useState("");
  const [reportDetails, setReportDetails] = React.useState("");
  const [showReport, setShowReport] = React.useState(false);
  const [loading, setLoading] = React.useState<"order" | "checkout" | "chat" | "report" | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [pendingOrderId, setPendingOrderId] = React.useState<string | null>(
    paymentReturn.cancelled ? paymentReturn.orderId : null
  );
  const verificationAttempted = React.useRef<string | null>(null);

  const paymentProviderReady = paymentProviders.some(
    (provider) => provider.id === paymentProvider && provider.configured
  );

  React.useEffect(() => {
    if (!paymentReturn.provider || !paymentReturn.reference) return;
    const attemptKey = `${paymentReturn.provider}:${paymentReturn.reference}`;
    if (verificationAttempted.current === attemptKey) return;
    verificationAttempted.current = attemptKey;

    async function verifyPaymentReturn() {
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
          const message =
            typeof result === "object" &&
            result !== null &&
            "error" in result &&
            typeof result.error === "string"
              ? result.error
              : "Payment is not confirmed yet.";
          setFeedback({
            type: "err",
            text: `${message} The order remains unpaid until the server verifies payment.`,
          });
          return;
        }
        setFeedback({
          type: "ok",
          text: "Payment verified by the server. Your order is confirmed.",
        });
      } catch {
        setFeedback({
          type: "err",
          text: "Payment confirmation is pending. The order remains unpaid until the server verifies it.",
        });
      }
    }

    void verifyPaymentReturn();
  }, [paymentReturn.provider, paymentReturn.reference]);

  async function startOrderCheckout(orderId: string) {
    setLoading("checkout");
    setFeedback(null);
    try {
      const response = await fetch("/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentKind: "order",
          referenceId: orderId,
          provider: paymentProvider,
        }),
      });
      const result: unknown = await response.json().catch(() => null);
      if (
        !response.ok ||
        typeof result !== "object" ||
        result === null ||
        !("checkoutUrl" in result) ||
        typeof result.checkoutUrl !== "string"
      ) {
        const message =
          typeof result === "object" &&
          result !== null &&
          "error" in result &&
          typeof result.error === "string"
            ? result.error
            : `Could not start ${paymentProvider === "stripe" ? "Stripe" : "Paystack"} test checkout.`;
        setFeedback({
          type: "err",
          text: `Order created but remains unpaid. ${message}`,
        });
        return;
      }
      window.location.assign(result.checkoutUrl);
    } catch {
      setFeedback({
        type: "err",
        text: "Order created but remains unpaid. We couldn’t reach checkout; retry when ready.",
      });
    } finally {
      setLoading(null);
    }
  }

  if (!isAuthenticated) {
    return (
      <Card>
        <CardContent className="p-5 space-y-3">
          <p className="text-sm text-slate-600">
            Sign in to message the seller, negotiate a price offer, or place an order.
          </p>
          <Button
            className="w-full"
            variant="accent"
            onClick={() =>
              router.push(`/login?next=${encodeURIComponent(`/marketplace/${productId}`)}`)
            }
          >
            Sign in to Buy or Negotiate
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (isOwner) {
    return (
      <Card>
        <CardContent className="p-5 space-y-2">
          <p className="text-sm font-medium text-slate-800">You own this listing.</p>
          <Button
            variant="outline"
            className="w-full"
            onClick={() => router.push("/dashboard/listings")}
          >
            Manage in My Listings
          </Button>
        </CardContent>
      </Card>
    );
  }

  async function handleStartChat() {
    setFeedback(null);
    setLoading("chat");
    try {
      const res = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientId: sellerId,
          listingType: "product",
          listingId: productId,
          subject: title,
          initialMessage: offerMessage,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error ?? "Unable to start conversation." });
        return;
      }
      setFeedback({
        type: "ok",
        text: "Your message was submitted. The in-app inbox is not available yet, so replies cannot be viewed here.",
      });
    } catch {
      setFeedback({ type: "err", text: "Network error while starting conversation." });
    } finally {
      setLoading(null);
    }
  }

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setLoading("order");
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          quantity,
          deliveryMethod,
          deliveryAddress,
          buyerNote,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error ?? "Unable to create order." });
        return;
      }
      if (typeof json.orderId !== "string") {
        setFeedback({ type: "err", text: "Order could not be confirmed. Please refresh before retrying." });
        return;
      }
      setPendingOrderId(json.orderId);
      await startOrderCheckout(json.orderId);
    } catch {
      setFeedback({ type: "err", text: "Network error while creating order." });
    } finally {
      setLoading(null);
    }
  }

  async function handleReport(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setLoading("report");
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: "product",
          targetId: productId,
          reason: reportReason,
          description: reportDetails,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error ?? "Could not submit report." });
        return;
      }
      setShowReport(false);
      setReportReason("");
      setReportDetails("");
      setFeedback({ type: "ok", text: "Report submitted to campus moderation." });
    } catch {
      setFeedback({ type: "err", text: "Network error while submitting report." });
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          className={`rounded-lg border px-3 py-2 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {feedback.text}
        </div>
      )}
      {paymentReturn.cancelled && (
        <div
          role="status"
          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
        >
          Checkout was cancelled. No payment has been confirmed.{" "}
          {pendingOrderId
            ? "Retry checkout for this unpaid order below."
            : "Create a new order if you want to try again."}
        </div>
      )}
      {paymentReturn.provider && !paymentReturn.reference && (
        <div
          role="status"
          className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900"
        >
          Waiting for the payment provider reference. The order is not marked paid.
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Place Order at Listed Price</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateOrder} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="qty">Quantity</Label>
                <Input
                  id="qty"
                  type="number"
                  min={1}
                  max={maxQuantity}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="method">Handover Method</Label>
                <Select
                  id="method"
                  value={deliveryMethod}
                  onChange={(e) =>
                    setDeliveryMethod(e.target.value as "campus_delivery" | "pickup")
                  }
                >
                  <option value="campus_delivery">Campus Delivery</option>
                  <option value="pickup">Seller Pickup</option>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="payment-provider">Test payment provider</Label>
              <Select
                id="payment-provider"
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
                Test checkout only. Stripe standard Checkout does not split or pay out seller funds.
              </p>
              {!paymentProviderReady && (
                <p role="status" className="text-xs text-amber-800">
                  Configure this provider’s test secret key before starting checkout.
                </p>
              )}
            </div>

            {deliveryMethod === "campus_delivery" && (
              <div className="space-y-1">
                <Label htmlFor="address">Campus Delivery Location</Label>
                <Input
                  id="address"
                  placeholder="e.g., Moremi Hall Gate, UNILAG"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  required
                />
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="note">Order Note (optional)</Label>
              <Input
                id="note"
                placeholder="Any meetup timing preference"
                value={buyerNote}
                onChange={(e) => setBuyerNote(e.target.value)}
              />
            </div>

            <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm flex items-center justify-between">
              <span className="text-slate-600">
                Total ({quantity}x{deliveryMethod === "campus_delivery" ? ", delivery included" : ""})
              </span>
              <span className="font-bold text-[#0f2942]">
                {formatNaira(
                  priceKobo * quantity + (deliveryMethod === "campus_delivery" ? 50000 : 0)
                )}
              </span>
            </div>

            <Button
              type="submit"
              className="w-full"
              variant="accent"
              disabled={loading !== null || !paymentProviderReady}
            >
              {loading === "order" || loading === "checkout" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShoppingBag className="h-4 w-4" />
              )}
              {loading === "checkout"
                ? `Starting ${paymentProvider === "stripe" ? "Stripe" : "Paystack"} test checkout…`
                : loading === "order"
                  ? "Creating order…"
                  : `Create Order & Pay with ${paymentProvider === "stripe" ? "Stripe" : "Paystack"} Test Checkout`}
            </Button>
            {pendingOrderId && (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={loading !== null || !paymentProviderReady}
                onClick={() => void startOrderCheckout(pendingOrderId)}
              >
                Retry {paymentProvider === "stripe" ? "Stripe" : "Paystack"} test checkout for unpaid order
              </Button>
            )}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Message & Negotiate Price</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea
            value={offerMessage}
            onChange={(e) => setOfferMessage(e.target.value)}
            rows={2}
          />
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={handleStartChat}
            disabled={loading !== null}
          >
            {loading === "chat" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <MessageSquare className="h-4 w-4" />
            )}
            Open Chat & Send Price Offer
          </Button>
        </CardContent>
      </Card>

      <div className="pt-1">
        <button
          type="button"
          onClick={() => setShowReport((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-red-600 cursor-pointer"
        >
          <Flag className="h-3.5 w-3.5" />
          Report suspicious listing
        </button>

        {showReport && (
          <form onSubmit={handleReport} className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-white p-4">
            <Input
              placeholder="Reason (e.g., Counterfeit, Misleading price)"
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              required
            />
            <Textarea
              placeholder="Describe the issue clearly..."
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              required
            />
            <Button type="submit" size="sm" variant="destructive" disabled={loading !== null}>
              Submit Report
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
