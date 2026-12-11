import Link from "next/link";
import { NoticeBanner } from "@/components/ui/state-blocks";
import { SellerListingsManager } from "@/app/dashboard/listings/seller-listings-manager";
import { requireRole } from "@/lib/auth/session";
import { getProfileCompletionStatus } from "@/lib/profile-completion";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function SellerListingsPage() {
  const ctx = await requireRole(["seller"]);
  const supabase = await createServerSupabaseClient();
  const [{ data: categories, error: categoriesError }, { data: products, error: productsError }] =
    await Promise.all([
      supabase
        .from("categories")
        .select("id, name")
        .eq("kind", "product")
        .order("name"),
      supabase
        .from("products")
        .select("id, title, status, price_kobo, quantity")
        .eq("seller_id", ctx.userId)
        .order("created_at", { ascending: false })
        .limit(100),
    ]);

  if (categoriesError) {
    console.error("Seller listing categories query failed", { code: categoriesError.code });
  }
  if (productsError) {
    console.error("Seller listings query failed", { code: productsError.code });
  }

  const profileComplete =
    ctx.roles.includes("admin") ||
    (ctx.profileEducationAvailable && getProfileCompletionStatus(ctx.profile).complete);

  return (
    <div className="space-y-6">
      <main className="space-y-6">
        <div>
          <Link href="/marketplace" className="text-sm font-medium text-teal-700 hover:underline">
            Back to marketplace
          </Link>
          <h1 className="mt-3 text-2xl font-bold text-slate-900">Your product listings</h1>
          <p className="mt-1 text-sm text-slate-600">
            Publish and manage items for your campus community.
          </p>
        </div>

        {!profileComplete ? (
          <NoticeBanner
            tone="warning"
            title="Complete campus onboarding first"
            message="Your institution and academic profile must be complete before you can publish listings."
            actionHref="/onboarding"
            actionLabel="Continue onboarding"
          />
        ) : categoriesError || productsError ? (
          <NoticeBanner
            tone="danger"
            title="Listings are temporarily unavailable"
            message="We couldn’t load your categories or listings. Please try again later."
          />
        ) : !categories?.length ? (
          <NoticeBanner
            tone="warning"
            title="Product categories are not configured"
            message="Ask an administrator to configure product categories before creating a listing."
          />
        ) : (
          <SellerListingsManager
            categories={categories}
            products={products ?? []}
            isAdmin={ctx.roles.includes("admin")}
          />
        )}
      </main>

      <div>
        <Link href="/marketplace" className="text-sm font-medium text-teal-700 hover:underline">
          Back to marketplace
        </Link>
        <h1 className="mt-3 text-2xl font-bold text-slate-900">Your product listings</h1>
        <p className="mt-1 text-sm text-slate-600">
          Publish and manage items for your campus community.
        </p>
      </div>

      {!profileComplete ? (
        <NoticeBanner
          tone="warning"
          title="Complete campus onboarding first"
          message="Your institution and academic profile must be complete before you can publish listings."
          actionHref="/onboarding"
          actionLabel="Continue onboarding"
        />
      ) : categoriesError || productsError ? (
        <NoticeBanner
          tone="danger"
          title="Listings are temporarily unavailable"
          message="We couldn’t load your categories or listings. Please try again later."
        />
      ) : !categories?.length ? (
        <NoticeBanner
          tone="warning"
          title="Product categories are not configured"
          message="Ask an administrator to configure product categories before creating a listing."
        />
      ) : (
        <SellerListingsManager
          categories={categories}
          products={products ?? []}
          isAdmin={ctx.roles.includes("admin")}
        />
      )}
    </div>
  );
}
