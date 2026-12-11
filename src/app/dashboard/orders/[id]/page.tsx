import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface OrderPageProps {
  params: Promise<{ id: string }>;
}

function formatNaira(kobo: number): string {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 2,
  }).format(kobo / 100);
}

export default async function OrderPage({ params }: OrderPageProps) {
  const ctx = await requireAuth();
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: order, error } = await supabase
    .from("orders")
    .select(
      "id, order_number, buyer_id, seller_id, quantity, agreed_amount_kobo, delivery_fee_kobo, total_amount_kobo, status, payment_status, delivery_method, delivery_address, created_at, product:products(title)"
    )
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("Could not load order detail", { code: error.code });
    throw new Error("Order details are temporarily unavailable.");
  }
  if (!order || (order.buyer_id !== ctx.userId && order.seller_id !== ctx.userId)) {
    notFound();
  }

  const product = Array.isArray(order.product) ? order.product[0] : order.product;
  const isBuyer = order.buyer_id === ctx.userId;

  return (
    <main className="mx-auto max-w-3xl space-y-6">
      <header>
        <p className="text-sm font-medium text-teal-700">Order details</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">{order.order_number}</h1>
        <p className="mt-2 text-sm text-slate-600">
          {isBuyer ? "You placed this order." : "This order was placed with you."}
        </p>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {product?.title ?? "Campus marketplace item"}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Quantity: {order.quantity} · Placed{" "}
              {new Intl.DateTimeFormat("en-NG", { dateStyle: "medium" }).format(
                new Date(order.created_at)
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="rounded-full bg-teal-50 px-3 py-1 text-sm font-medium capitalize text-teal-800">
              {order.status.replaceAll("_", " ")}
            </span>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium capitalize text-slate-700">
              Payment: {order.payment_status.replaceAll("_", " ")}
            </span>
          </div>
        </div>

        <dl className="mt-6 grid gap-4 border-t border-slate-200 pt-5 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-slate-500">Item total</dt>
            <dd className="mt-1 font-medium text-slate-900">
              {formatNaira(Number(order.agreed_amount_kobo))}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">Delivery fee</dt>
            <dd className="mt-1 font-medium text-slate-900">
              {formatNaira(Number(order.delivery_fee_kobo))}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">Total</dt>
            <dd className="mt-1 text-lg font-bold text-slate-900">
              {formatNaira(Number(order.total_amount_kobo))}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">Delivery method</dt>
            <dd className="mt-1 font-medium capitalize text-slate-900">
              {order.delivery_method.replaceAll("_", " ")}
            </dd>
          </div>
          {order.delivery_address && (
            <div className="sm:col-span-2">
              <dt className="text-sm text-slate-500">Delivery location</dt>
              <dd className="mt-1 font-medium text-slate-900">{order.delivery_address}</dd>
            </div>
          )}
        </dl>
      </section>

      <Link
        href="/dashboard/notifications"
        className="inline-flex text-sm font-semibold text-teal-700 hover:text-teal-900"
      >
        Back to notifications
      </Link>
    </main>
  );
}
