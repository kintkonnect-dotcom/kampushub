import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, ShieldCheck, Star } from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { getOptionalAuthContext } from "@/lib/auth/session";
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { formatDate, formatNaira } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function SellerProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isServerSupabaseConfigured()) notFound();

  const auth = await getOptionalAuthContext();
  const supabase = await createServerSupabaseClient();

  const [{ data: seller }, { data: products }, { data: reviews }] = await Promise.all([
    supabase
      .from("profiles")
      .select("*, university:universities(name, short_name, city, state)")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("products")
      .select("id, title, price_kobo, condition, quantity")
      .eq("seller_id", id)
      .eq("status", "active")
      .order("created_at", { ascending: false }),
    supabase
      .from("reviews")
      .select("id, rating, comment, created_at, reviewer:profiles(full_name)")
      .eq("target_user_id", id)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  if (!seller) notFound();
  const university = Array.isArray(seller.university)
    ? seller.university[0]
    : seller.university;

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
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-6">
        <Card>
          <CardContent className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-2xl font-bold text-[#0f2942]">{seller.full_name}</h1>
                {seller.verification_status === "verified" ? (
                  <Badge variant="success">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Verified
                  </Badge>
                ) : (
                  <Badge variant="default">Unverified</Badge>
                )}
              </div>
              {university && (
                <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
                  <MapPin className="h-4 w-4 text-[#0d9488]" />
                  {university.name} ({university.short_name})
                </p>
              )}
              {seller.bio && <p className="mt-2 text-sm text-slate-700">{seller.bio}</p>}
            </div>
            <p className="text-xs text-slate-500">Member since {formatDate(seller.created_at)}</p>
          </CardContent>
        </Card>

        <section className="space-y-3">
          <h2 className="text-lg font-bold text-slate-900">Active Products</h2>
          {(products ?? []).length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center text-sm text-slate-500">
                No active products listed by this seller.
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {(products ?? []).map((p) => (
                <Link key={p.id} href={`/marketplace/${p.id}`}>
                  <Card className="hover:border-[#0d9488] transition-colors">
                    <CardContent className="p-4 space-y-1.5">
                      <h3 className="text-sm font-semibold text-slate-900">{p.title}</h3>
                      <p className="text-base font-bold text-[#0f2942]">
                        {formatNaira(p.price_kobo)}
                      </p>
                      <p className="text-xs text-slate-500 capitalize">
                        {p.condition.replace("_", " ")} • {p.quantity} left
                      </p>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-bold text-slate-900">Campus Reviews</h2>
          {(reviews ?? []).length === 0 ? (
            <Card>
              <CardContent className="py-6 text-center text-sm text-slate-500">
                No reviews recorded yet.
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {(reviews ?? []).map((rev) => {
                const reviewer = Array.isArray(rev.reviewer) ? rev.reviewer[0] : rev.reviewer;
                return (
                  <Card key={rev.id}>
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-slate-900">
                          {reviewer?.full_name ?? "Campus Buyer"}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600">
                          <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                          {rev.rating}/5
                        </span>
                      </div>
                      {rev.comment && <p className="mt-1 text-sm text-slate-600">{rev.comment}</p>}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
