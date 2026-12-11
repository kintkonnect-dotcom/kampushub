import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  MessageSquare,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Wrench,
} from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NoticeBanner } from "@/components/ui/state-blocks";
import { getOptionalAuthContext } from "@/lib/auth/session";
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { formatNaira } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const configured = isServerSupabaseConfigured();
  const auth = await getOptionalAuthContext();

  let featuredProducts: Array<{
    id: string;
    title: string;
    price_kobo: number;
    condition: string;
    university?: { short_name: string } | null;
    product_images?: Array<{ url: string }>;
  }> = [];
  let featuredProductsError = false;
  let featuredServices: Array<{
    id: string;
    title: string;
    price_min_kobo: number;
    pricing_type: string;
    university?: { short_name: string } | null;
  }> = [];
  let featuredProperties: Array<{
    id: string;
    title: string;
    rent_kobo: number;
    location: string;
    property_type: string;
    is_verified: boolean;
  }> = [];

  if (configured) {
    const supabase = await createServerSupabaseClient();
    const [{ data: prod, error: prodError }, { data: svc }, { data: prop }] = await Promise.all([
      supabase
        .from("products")
        .select("id, title, price_kobo, condition, university:universities(short_name), product_images(url)")
        .eq("status", "active")
        .gt("quantity", 0)
        .order("is_featured", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(4),
      supabase
        .from("services")
        .select("id, title, price_min_kobo, pricing_type, university:universities(short_name)")
        .eq("status", "active")
        .eq("is_available", true)
        .order("created_at", { ascending: false })
        .limit(3),
      supabase
        .from("properties")
        .select("id, title, rent_kobo, location, property_type, is_verified")
        .eq("availability_status", "available")
        .order("created_at", { ascending: false })
        .limit(3),
    ]);

    if (prodError) {
      featuredProductsError = true;
      console.error("Featured product query failed", { code: prodError.code });
    }

    featuredProducts = (prod ?? []).map((p) => ({
      ...p,
      university: Array.isArray(p.university) ? p.university[0] : p.university,
    }));
    featuredServices = (svc ?? []).map((s) => ({
      ...s,
      university: Array.isArray(s.university) ? s.university[0] : s.university,
    }));
    featuredProperties = prop ?? [];
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f8fafc]">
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

      <main className="flex-1">
        {/* Hero */}
        <section className="bg-[#0f2942] text-white">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
            <div className="max-w-3xl space-y-6">
              <Badge className="bg-teal-500/20 text-teal-200 border border-teal-400/30">
                Built for Nigerian University Communities • MVP Test Mode
              </Badge>
              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-tight">
                Everything Your Campus Needs — Trusted, Negotiable & Connected.
              </h1>
              <p className="text-base sm:text-lg text-slate-200 leading-relaxed">
                Buy and sell student essentials, book verified campus skills, schedule hostel
                inspections, negotiate directly in private chat, and confirm deliveries with a
                one-time PIN.
              </p>

              <form
                action="/marketplace"
                method="GET"
                className="flex flex-col sm:flex-row gap-2.5 pt-2 max-w-xl"
              >
                <input
                  name="q"
                  type="text"
                  placeholder="Search laptops, textbooks, graphic design, hostels..."
                  className="h-11 flex-1 rounded-lg border border-slate-500/40 bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0d9488]"
                />
                <Button type="submit" variant="accent" size="lg">
                  Search Campus
                </Button>
              </form>

              <div className="flex flex-wrap gap-3 pt-1">
                <Link
                  href="/marketplace"
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-white px-3 text-sm font-medium text-[#0f2942] hover:bg-slate-100"
                >
                  <ShoppingBag className="h-4 w-4" />
                  Browse Products
                </Link>
                <Link
                  href="#campus-services"
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-white px-3 text-sm font-medium text-[#0f2942] hover:bg-slate-100"
                >
                  <Wrench className="h-4 w-4" />
                  Explore Services
                </Link>
                <Link
                  href="#student-accommodation"
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-white px-3 text-sm font-medium text-[#0f2942] hover:bg-slate-100"
                >
                  <Building2 className="h-4 w-4" />
                  Find Accommodation
                </Link>
              </div>
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-12">
          {!configured && (
            <NoticeBanner
              tone="warning"
              title="Environment setup pending"
              message="Connect NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or legacy NEXT_PUBLIC_SUPABASE_ANON_KEY) in .env.local and run the SQL migrations to display live database listings."
            />
          )}

          {/* How it works */}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: MessageSquare,
                title: "1. Chat & Negotiate",
                text: "Send structured price offers and counteroffers directly inside private conversations.",
              },
              {
                icon: ShieldCheck,
                title: "2. Test-Mode Checkout",
                text: "Choose Paystack or Stripe standard test checkout; payments are server-verified and Stripe does not pay out sellers.",
              },
              {
                icon: Truck,
                title: "3. Campus Delivery PIN",
                text: "Buyers receive a one-time 6-digit PIN verified server-side at handover.",
              },
              {
                icon: CheckCircle2,
                title: "4. Earnings Release",
                text: "Delivery-Confirmed Earnings Release moves seller funds from pending to available.",
              },
            ].map((step) => {
              const Icon = step.icon;
              return (
                <Card key={step.title}>
                  <CardContent className="p-5">
                    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-teal-50 text-[#0d9488]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h2 className="text-sm font-semibold text-slate-900">{step.title}</h2>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">{step.text}</p>
                  </CardContent>
                </Card>
              );
            })}
          </section>

          {/* Featured Products */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-[#0f2942]">Campus Marketplace</h2>
                <p className="text-sm text-slate-600">
                  Live products listed by students and campus sellers
                </p>
              </div>
              <Link href="/marketplace" className="text-sm font-medium text-[#0d9488] hover:underline inline-flex items-center gap-1">
                View all <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            {featuredProductsError ? (
              <NoticeBanner
                tone="danger"
                title="Featured products are temporarily unavailable"
                message="We couldn’t load active marketplace listings. Please try the marketplace again later."
              />
            ) : featuredProducts.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center text-sm text-slate-500">
                  No active products found yet. Sign in as a seller to publish the first campus listing or run the database seed script.
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {featuredProducts.map((item) => {
                  const thumb = item.product_images?.[0]?.url;
                  return (
                    <Link key={item.id} href={`/marketplace/${item.id}`}>
                      <Card className="h-full overflow-hidden hover:border-[#0d9488] transition-colors">
                        <div className="aspect-[4/3] bg-slate-100 flex items-center justify-center overflow-hidden">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={item.title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <ShoppingBag className="h-8 w-8 text-slate-400" />
                          )}
                        </div>
                        <CardContent className="p-4 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <Badge variant="teal">{item.university?.short_name ?? "Campus"}</Badge>
                            <span className="text-xs text-slate-500 capitalize">
                              {item.condition.replace("_", " ")}
                            </span>
                          </div>
                          <h3 className="text-sm font-semibold text-slate-900 line-clamp-1">
                            {item.title}
                          </h3>
                          <p className="text-base font-bold text-[#0f2942]">
                            {formatNaira(item.price_kobo)}
                          </p>
                        </CardContent>
                      </Card>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>

          {/* Services & Accommodation Highlights */}
          <section className="grid gap-6 lg:grid-cols-2">
            <Card id="campus-services">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Campus Services</CardTitle>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Design, tutoring, repairs, laundry, and more
                  </p>
                </div>
                <Link href="/#campus-services" className="text-xs font-medium text-[#0d9488] hover:underline">
                  Explore
                </Link>
              </CardHeader>
              <CardContent className="space-y-3">
                {featuredServices.length === 0 ? (
                  <p className="text-sm text-slate-500 py-4">No active service listings yet.</p>
                ) : (
                  featuredServices.map((svc) => (
                    <div
                      key={svc.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 p-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{svc.title}</p>
                        <p className="text-xs text-slate-500">
                          {svc.university?.short_name ?? "Campus"} • {svc.pricing_type}
                        </p>
                      </div>
                      <span className="text-sm font-bold text-[#0f2942]">
                        From {formatNaira(svc.price_min_kobo)}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card id="student-accommodation">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Student Accommodation</CardTitle>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Request inspections before any rental commitment
                  </p>
                </div>
                <Link href="/#student-accommodation" className="text-xs font-medium text-[#0d9488] hover:underline">
                  Explore
                </Link>
              </CardHeader>
              <CardContent className="space-y-3">
                {featuredProperties.length === 0 ? (
                  <p className="text-sm text-slate-500 py-4">No available properties yet.</p>
                ) : (
                  featuredProperties.map((prop) => (
                    <div
                      key={prop.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 p-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-slate-900">{prop.title}</p>
                          {prop.is_verified && <Badge variant="success">Verified</Badge>}
                        </div>
                        <p className="text-xs text-slate-500">
                          {prop.location} • {prop.property_type.replace("_", " ")}
                        </p>
                      </div>
                      <span className="text-sm font-bold text-[#0f2942]">
                        {formatNaira(prop.rent_kobo)}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </section>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 px-4 text-center text-xs text-slate-500">
        <p>
          KAMPUSHUB Buildathon MVP • Paystack and Stripe payments run in test mode; the wallet is an internal accounting ledger (not a bank account or regulated escrow); MVP withdrawal payouts are visibly marked simulated.
        </p>
      </footer>
    </div>
  );
}
