import Link from "next/link";
import { Navbar } from "@/components/layout/navbar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/session";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { AdminListingReview, type PendingListing } from "@/app/admin/listing-review";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const ctx = await requireAdmin();
  const admin = createAdminSupabaseClient();
  const { data, error } = await admin
    .from("products")
    .select("id, title, description, price_kobo, quantity, created_at, seller:profiles(full_name, email), product_images(url, sort_order)")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(100);

  if (error) {
    console.error("Pending listing query failed", { code: error.code });
    throw new Error("Pending product listings could not be loaded.");
  }

  const listings: PendingListing[] = (data ?? []).map((listing) => {
    const seller = Array.isArray(listing.seller) ? listing.seller[0] : listing.seller;
    return {
      id: listing.id,
      title: listing.title,
      description: listing.description,
      priceKobo: listing.price_kobo,
      quantity: listing.quantity,
      createdAt: listing.created_at,
      sellerName: seller?.full_name ?? "Campus seller",
      sellerEmail: seller?.email ?? "",
      imageUrls: (listing.product_images ?? [])
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((image) => image.url),
    };
  });

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar
        user={{
          id: ctx.userId,
          fullName: ctx.profile.full_name,
          isAdmin: true,
        }}
      />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-medium text-teal-700">Administration</p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Admin dashboard</h1>
            <p className="mt-2 text-sm text-slate-600">
              Review seller listings before they appear in the public marketplace.
            </p>
          </div>
          <Link
            href="/dashboard/listings"
            className="inline-flex h-10 items-center justify-center rounded-md bg-[#0d9488] px-4 text-sm font-medium text-white hover:bg-[#0f766e]"
          >
            Create your own listing
          </Link>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Listings awaiting approval ({listings.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <AdminListingReview listings={listings} />
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
