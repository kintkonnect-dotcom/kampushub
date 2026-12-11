import { SubscriptionPlans } from "@/app/dashboard/subscriptions/subscription-plans";
import { requireAuth } from "@/lib/auth/session";
import { getAvailablePaymentProviders } from "@/lib/payments";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function SubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<{
    provider?: string;
    reference?: string;
    trxref?: string;
    session_id?: string;
    cancelled?: string;
  }>;
}) {
  const ctx = await requireAuth();
  const params = await searchParams;
  const admin = createAdminSupabaseClient();
  const [{ data: planRows, error: plansError }, { data: subscriptionRows, error: subscriptionsError }] =
    await Promise.all([
      admin
        .from("subscription_plans")
        .select("id, name, description, price_kobo, duration_days, features")
        .eq("is_active", true)
        .order("sort_order"),
      admin
        .from("subscriptions")
        .select("id, plan_id, status, starts_at, expires_at, created_at")
        .eq("user_id", ctx.userId)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

  if (plansError) {
    console.error("Subscription plan query failed", { code: plansError.code });
  }
  if (subscriptionsError) {
    console.error("User subscriptions query failed", { code: subscriptionsError.code });
  }

  const plans = (planRows ?? []).map((plan) => ({
    id: plan.id,
    name: plan.name,
    description: plan.description,
    priceKobo: Number(plan.price_kobo),
    durationDays: plan.duration_days,
    features: Array.isArray(plan.features)
      ? plan.features.filter((feature): feature is string => typeof feature === "string")
      : [],
  }));
  const subscriptions = (subscriptionRows ?? []).map((subscription) => ({
    id: subscription.id,
    planId: subscription.plan_id,
    status: subscription.status,
    startsAt: subscription.starts_at,
    expiresAt: subscription.expires_at,
    createdAt: subscription.created_at,
  }));
  const provider =
    params.provider === "paystack" || params.provider === "stripe" ? params.provider : null;
  const reference =
    provider === "stripe"
      ? params.session_id ?? null
      : provider === "paystack"
        ? params.reference ?? params.trxref ?? null
        : null;

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-teal-700">Marketplace business tools</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Subscriptions</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600">
          Compare available plans for campus sellers and businesses. Plan terms are shown below;
          automatic renewal is not currently enabled.
        </p>
      </header>
      <SubscriptionPlans
        plans={plans}
        subscriptions={subscriptions}
        paymentProviders={getAvailablePaymentProviders()}
        loadError={Boolean(plansError || subscriptionsError)}
        paymentReturn={{
          provider,
          reference,
          cancelled: params.cancelled === "1",
        }}
      />
    </div>
  );
}
