import Link from "next/link";
import { Search, ShoppingBag } from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, NoticeBanner } from "@/components/ui/state-blocks";
import { getOptionalAuthContext } from "@/lib/auth/session";
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { formatNaira } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    category?: string;
    university?: string;
    maxPrice?: string;
  }>;
}) {
  const params = await searchParams;
  const configured = isServerSupabaseConfigured();
  const auth = await getOptionalAuthContext();

  const q = params.q?.trim() ?? "";
  const category = params.category ?? "";
  const university = params.university ?? "";
  const maxPriceNaira = params.maxPrice ? Number(params.maxPrice) : null;
  let marketplaceError = false;

  let categories: Array<{ id: string; name: string; slug: string }> = [];
  let universities: Array<{ id: string; name: string; short_name: string }> = [];
  let products: Array<{
    id: string;
    title: string;
    price_kobo: number;
    condition: string;
    quantity: number;
    seller?: { full_name: string; verification_status: string } | null;
    university?: { short_name: string } | null;
    category?: { name: string } | null;
    product_images?: Array<{ url: string }>;
  }> = [];

  if (configured) {
    const supabase = await createServerSupabaseClient();
    const [
      { data: catData, error: categoriesError },
      { data: uniData, error: universitiesError },
    ] = await Promise.all([
      supabase.from("categories").select("id, name, slug").eq("kind", "product").order("name"),
      supabase.from("universities").select("id, name, short_name").order("name"),
    ]);
    if (categoriesError || universitiesError) {
      marketplaceError = true;
      console.error("Marketplace filters failed", {
        categoriesCode: categoriesError?.code,
        categoriesMessage: categoriesError?.message,
        universitiesCode: universitiesError?.code,
        universitiesMessage: universitiesError?.message,
      });
    }
    categories = catData ?? [];
    universities = uniData ?? [];

    let query = supabase
      .from("products")
      .select(
        "id, title, price_kobo, condition, quantity, seller:profiles(full_name, verification_status), university:universities(short_name), category:categories(name), product_images(url)"
      )
      .eq("status", "active")
      .gt("quantity", 0)
      .order("is_featured", { ascending: false })
      .order("created_at", { ascending: false });

    if (q) {
      query = query.or(`title.ilike.%${q}%,description.ilike.%${q}%`);
    }
    if (category) {
      query = query.eq("category_id", category);
    }
    if (university) {
      query = query.eq("university_id", university);
    }
    if (maxPriceNaira && Number.isFinite(maxPriceNaira) && maxPriceNaira > 0) {
      query = query.lte("price_kobo", Math.trunc(maxPriceNaira) * 100);
    }

    const { data: prodData, error: productsError } = await query.limit(48);
    if (productsError) {
      marketplaceError = true;
      console.error("Marketplace product query failed", {
        code: productsError.code,
        message: productsError.message,
      });
    }
    products = (prodData ?? []).map((p) => ({
      ...p,
      seller: Array.isArray(p.seller) ? p.seller[0] : p.seller,
      university: Array.isArray(p.university) ? p.university[0] : p.university,
      category: Array.isArray(p.category) ? p.category[0] : p.category,
    }));
  }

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

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#0f2942]">Campus Marketplace</h1>
            <p className="text-sm text-slate-600">
              Browse verified listings, negotiate offers, and check out safely in test mode.
            </p>
          </div>
          {auth ? (
            <Link
              href={
                auth.roles.includes("seller") || auth.roles.includes("admin")
                  ? "/dashboard/listings"
                  : "/onboarding"
              }
              className="inline-flex h-10 items-center justify-center rounded-md bg-[#0d9488] px-4 text-sm font-medium text-white hover:bg-[#0f766e]"
            >
              {auth.roles.includes("seller") || auth.roles.includes("admin")
                ? "Sell a Product"
                : "Set up a seller profile"}
            </Link>
          ) : (
            <Link
              href="/login"
              className="inline-flex h-10 items-center justify-center rounded-md bg-[#0d9488] px-4 text-sm font-medium text-white hover:bg-[#0f766e]"
            >
              Sign in to sell
            </Link>
          )}
        </div>

        {!configured && (
          <NoticeBanner
            tone="warning"
            title="Supabase not configured"
            message="Configure Supabase environment variables to load live marketplace products."
          />
        )}

        {/* Filter Bar */}
        <Card>
          <CardContent className="p-4">
            <form method="GET" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative lg:col-span-2">
                <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  name="q"
                  defaultValue={q}
                  placeholder="Search laptops, textbooks, lamps..."
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0d9488]"
                />
              </div>

              <select
                name="category"
                defaultValue={category}
                className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                name="university"
                defaultValue={university}
                className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">All Campuses</option>
                {universities.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.short_name} — {u.name}
                  </option>
                ))}
              </select>

              <div className="flex gap-2">
                <input
                  name="maxPrice"
                  type="number"
                  min={100}
                  defaultValue={params.maxPrice ?? ""}
                  placeholder="Max ₦"
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                />
                <Button type="submit">Filter</Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Product Grid */}
        {marketplaceError ? (
          <NoticeBanner
            tone="danger"
            title="Marketplace is temporarily unavailable"
            message="We couldn’t load products or marketplace filters. Please try again later."
          />
        ) : products.length === 0 ? (
          <EmptyState
            title="No matching products found"
            description="Try clearing your search filters or check back as student sellers add new campus items."
            actionHref="/marketplace"
            actionLabel="Reset Filters"
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {products.map((item) => {
              const thumb = item.product_images?.[0]?.url;
              return (
                <Link key={item.id} href={`/marketplace/${item.id}`}>
                  <Card className="h-full overflow-hidden hover:border-[#0d9488] transition-all">
                    <div className="aspect-[4/3] bg-slate-100 flex items-center justify-center overflow-hidden">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={item.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <ShoppingBag className="h-9 w-9 text-slate-400" />
                      )}
                    </div>
                    <CardContent className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="teal">{item.university?.short_name ?? "Campus"}</Badge>
                        <span className="text-xs text-slate-500 capitalize">
                          {item.condition.replace("_", " ")}
                        </span>
                      </div>
                      <h2 className="text-sm font-semibold text-slate-900 line-clamp-2">
                        {item.title}
                      </h2>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-base font-bold text-[#0f2942]">
                          {formatNaira(item.price_kobo)}
                        </span>
                        <span className="text-xs text-slate-500">{item.quantity} left</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 pt-1 border-t border-slate-100">
                        <span className="truncate">{item.seller?.full_name ?? "Student Seller"}</span>
                        {item.seller?.verification_status === "verified" && (
                          <Badge variant="success">Verified</Badge>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
