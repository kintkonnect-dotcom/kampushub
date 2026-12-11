import Link from "next/link";
import {
  Bell,
  CreditCard,
  Package,
  Settings,
  Store,
  UserRound,
  Wallet,
} from "lucide-react";
import { requireAuth } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, NoticeBanner } from "@/components/ui/state-blocks";
import { cn, formatNaira } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const ctx = await requireAuth();
  const supabase = await createServerSupabaseClient();
  const { data: recentOrders, error: ordersError } = await supabase
    .from("orders")
    .select("id, order_number, status, payment_status, total_amount_kobo, created_at, product:products(title)")
    .or(`buyer_id.eq.${ctx.userId},seller_id.eq.${ctx.userId}`)
    .order("created_at", { ascending: false })
    .limit(5);

  if (ordersError) {
    console.error("Dashboard recent orders query failed", { code: ordersError.code });
  }

  const canManageListings = ctx.roles.includes("seller") || ctx.roles.includes("admin");
  const shortcuts = [
    ...(canManageListings
      ? [
          {
            href: "/dashboard/listings",
            label: "Listings",
            description: "Create and manage your campus listings.",
            icon: Store,
          },
        ]
      : []),
    {
      href: "/dashboard/wallet",
      label: "Wallet",
      description: "View your wallet and seller earnings.",
      icon: Wallet,
    },
    {
      href: "/dashboard/orders",
      label: "Orders",
      description: "Review your recent purchases and sales.",
      icon: Package,
    },
    {
      href: "/dashboard/subscriptions",
      label: "Subscriptions",
      description: "View available plans and your subscription history.",
      icon: CreditCard,
    },
    {
      href: "/dashboard/notifications",
      label: "Notifications",
      description: "Read account and marketplace updates.",
      icon: Bell,
    },
    {
      href: "/dashboard/profile",
      label: "Profile",
      description: "Review your campus identity and profile details.",
      icon: UserRound,
    },
    {
      href: "/dashboard/settings",
      label: "Settings",
      description: "Manage your account security.",
      icon: Settings,
    },
  ];

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-teal-700">Your campus workspace</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          Welcome, {ctx.profile.full_name}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Find your account tools and recent marketplace activity.
        </p>
      </header>

      {!canManageListings && (
        <NoticeBanner
          tone="info"
          title="Want to sell on campus?"
          message="Choose the seller role in your profile setup to manage product listings."
          actionHref="/onboarding"
          actionLabel="Set up seller profile"
        />
      )}

      <nav aria-label="Dashboard sections" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shortcuts.map(({ href, label, description, icon: Icon }) => (
          <Link
            key={label}
            href={href}
            className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
          >
            <Card className="h-full transition-colors group-hover:border-teal-400">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Icon className="h-5 w-5 text-teal-700" />
                  {label}
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0 text-sm text-slate-600">
                {description}
              </CardContent>
            </Card>
          </Link>
        ))}
      </nav>

      <section id="recent-orders" aria-labelledby="recent-orders-heading" className="space-y-3">
        <div>
          <h2 id="recent-orders-heading" className="text-lg font-semibold text-slate-900">
            Recent orders
          </h2>
          <p className="text-sm text-slate-600">Orders where you are the buyer or seller.</p>
        </div>
        {ordersError ? (
          <NoticeBanner
            tone="danger"
            title="Orders are temporarily unavailable"
            message="We couldn’t load your recent orders. Please try again later."
          />
        ) : recentOrders?.length ? (
          <div className="space-y-2">
            {recentOrders.map((order) => {
              const product = Array.isArray(order.product) ? order.product[0] : order.product;
              return (
                <Link
                  key={order.id}
                  href="/dashboard/orders"
                  className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  <Card className="transition-colors hover:border-teal-400">
                    <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {product?.title ?? order.order_number}
                        </p>
                        <p className="text-sm text-slate-600">
                          {order.order_number} ·{" "}
                          {new Date(order.created_at).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-medium text-slate-900">
                          {formatNaira(Number(order.total_amount_kobo))}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs capitalize text-slate-700">
                          {order.status.replaceAll("_", " ")}
                        </span>
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-1 text-xs capitalize",
                            order.payment_status === "paid"
                              ? "bg-emerald-50 text-emerald-800"
                              : "bg-amber-50 text-amber-800"
                          )}
                        >
                          {order.payment_status.replaceAll("_", " ")}
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title="No orders yet"
            description="Orders you place or receive will appear here."
            actionHref="/marketplace"
            actionLabel="Browse marketplace"
          />
        )}
      </section>
    </div>
  );
}
