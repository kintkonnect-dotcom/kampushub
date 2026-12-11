import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MapPin, ShieldCheck, ShoppingBag } from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { ProductActions } from "@/app/marketplace/[id]/product-actions";
import { getAvailablePaymentProviders } from "@/lib/payments";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { getOptionalAuthContext } from "@/lib/auth/session";
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { formatDate, formatNaira } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ProductDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    payment?: string;
    provider?: string;
    reference?: string;
    trxref?: string;
    session_id?: string;
    order_id?: string;
  }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!isServerSupabaseConfigured()) notFound();

  const auth = await getOptionalAuthContext();
  const supabase = await createServerSupabaseClient();

  const { data: product } = await supabase
    .from("products")
    .select(
      "*, seller:profiles(id, full_name, bio, verification_status, created_at), university:universities(name, short_name, city, state), category:categories(name), product_images(url, sort_order)"
    )
    .eq("id", id)
    .maybeSingle();

  if (!product) notFound();

  const seller = Array.isArray(product.seller) ? product.seller[0] : product.seller;
  const university = Array.isArray(product.university)
    ? product.university[0]
    : product.university;
  const category = Array.isArray(product.category) ? product.category[0] : product.category;
  const images = (product.product_images ?? []).sort(
    (a: { sort_order: number }, b: { sort_order: number }) => a.sort_order - b.sort_order
  );
  const paymentProvider =
    query.provider === "paystack" || query.provider === "stripe"
      ? query.provider
      : null;
  const paymentReference =
    paymentProvider === "stripe"
      ? query.session_id ?? null
      : paymentProvider === "paystack"
        ? query.reference ?? query.trxref ?? null
        : null;

  return (
    <div className="min-h-screen bg-[#f8fafc]">
      <Navbar
        user={
          auth
            ? {
                id: auth.userId,
                fullName: auth.profile.full_name,
                isAdmin: auth.roles.includes("admin"),
              }
            : null
        }
      />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        <Link
          href="/marketplace"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#0f2942]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Marketplace
        </Link>

        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-4">
            <Card className="overflow-hidden">
              <div className="aspect-[4/3] bg-slate-100 flex items-center justify-center">
                {images[0]?.url ? (
                  <img
                    src={images[0].url}
                    alt={product.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <ShoppingBag className="h-14 w-14 text-slate-400" />
                )}
              </div>
            </Card>

            <Card>
              <CardContent className="p-6 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  {category && <Badge variant="navy">{category.name}</Badge>}
                  <Badge variant="teal" className="capitalize">
                    {product.condition.replace("_", " ")}
                  </Badge>
                  <Badge variant={product.quantity > 0 ? "success" : "danger"}>
                    {product.quantity > 0 ? `${product.quantity} available` : "Out of stock"}
                  </Badge>
                </div>

                <div>
                  <h1 className="text-2xl font-bold text-slate-900">{product.title}</h1>
                  <p className="mt-2 text-2xl font-bold text-[#0f2942]">
                    {formatNaira(product.price_kobo)}
                  </p>
                </div>

                {university && (
                  <p className="flex items-center gap-1.5 text-sm text-slate-600">
                    <MapPin className="h-4 w-4 text-[#0d9488]" />
                    {university.name} ({university.short_name}) — {university.city}, {university.state}
                  </p>
                )}

                <div className="pt-3 border-t border-slate-200">
                  <h2 className="text-sm font-semibold text-slate-900 mb-1.5">
                    Description
                  </h2>
                  <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                    {product.description}
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <Card>
              <CardContent className="p-5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
                    Seller
                  </p>
                  <Link
                    href={`/sellers/${seller?.id}`}
                    className="text-base font-semibold text-[#0f2942] hover:underline"
                  >
                    {seller?.full_name ?? "Campus Seller"}
                  </Link>
                  <p className="text-xs text-slate-500">
                    Joined {formatDate(seller?.created_at)}
                  </p>
                </div>
                {seller?.verification_status === "verified" ? (
                  <Badge variant="success">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Verified Student/Staff
                  </Badge>
                ) : (
                  <Badge variant="default">Unverified Profile</Badge>
                )}
              </CardContent>
            </Card>

            <ProductActions
              productId={product.id}
              sellerId={product.seller_id}
              title={product.title}
              priceKobo={product.price_kobo}
              maxQuantity={Math.max(1, product.quantity)}
              paymentProviders={getAvailablePaymentProviders()}
              isOwner={auth?.userId === product.seller_id}
              isAuthenticated={Boolean(auth)}
              paymentReturn={{
                provider: query.payment === "return" ? paymentProvider : null,
                reference: query.payment === "return" ? paymentReference : null,
                cancelled: query.payment === "cancelled",
                orderId: query.payment === "cancelled" ? query.order_id ?? null : null,
              }}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
