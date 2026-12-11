import { requireAuth } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, NoticeBanner } from "@/components/ui/state-blocks";
import { formatNaira } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  const ctx = await requireAuth();
  const supabase = await createServerSupabaseClient();
  const { data: orders, error } = await supabase
    .from("orders")
    .select("id, order_number, status, payment_status, total_amount_kobo, created_at, product:products(title)")
    .or(`buyer_id.eq.${ctx.userId},seller_id.eq.${ctx.userId}`)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    console.error("Dashboard orders query failed", { code: error.code });
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-teal-700">Marketplace activity</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Orders</h1>
        <p className="mt-2 text-sm text-slate-600">Orders where you are the buyer or seller.</p>
      </header>
      {error ? (
        <NoticeBanner
          tone="danger"
          title="Orders are temporarily unavailable"
          message="We couldn’t load your orders. Please try again later."
        />
      ) : orders?.length ? (
        <div className="space-y-3">
          {orders.map((order) => {
            const product = Array.isArray(order.product) ? order.product[0] : order.product;
            return (
              <Card key={order.id}>
                <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
                  <div>
                    <h2 className="font-semibold text-slate-900">
                      {product?.title ?? order.order_number}
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      {order.order_number} · {new Date(order.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 capitalize text-slate-700">
                      {order.status.replaceAll("_", " ")}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 capitalize text-slate-700">
                      Payment: {order.payment_status.replaceAll("_", " ")}
                    </span>
                    <span className="text-sm font-semibold text-slate-900">
                      {formatNaira(Number(order.total_amount_kobo))}
                    </span>
                  </div>
                </CardContent>
              </Card>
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
    </div>
  );
}
