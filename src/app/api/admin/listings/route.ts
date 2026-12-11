import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createNotification, writeAuditLog } from "@/lib/audit";
import { requireApiAdmin } from "@/lib/auth/api";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { escapeNotificationHtml } from "@/lib/notifications/service";

const reviewSchema = z.object({
  id: z.string().uuid(),
  decision: z.enum(["approved", "rejected"]),
});

export async function PATCH(request: Request) {
  const auth = await requireApiAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid listing review decision." }, { status: 400 });
  }

  const admin = createAdminSupabaseClient();
  const nextStatus = parsed.data.decision === "approved" ? "active" : "rejected";
  const { data: listing, error } = await admin
    .from("products")
    .update({ status: nextStatus })
    .eq("id", parsed.data.id)
    .eq("status", "pending")
    .select("id, seller_id, title, seller:profiles(email)")
    .maybeSingle();

  if (error) {
    console.error("Product listing review failed", { code: error.code });
    return NextResponse.json(
      { error: "Could not review this product listing. Please try again." },
      { status: 500 }
    );
  }
  if (!listing) {
    return NextResponse.json(
      { error: "This listing is no longer awaiting review. Refresh the page and try again." },
      { status: 409 }
    );
  }

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: `product.${parsed.data.decision}`,
    entityType: "product",
    entityId: listing.id,
  });
  const seller = Array.isArray(listing.seller) ? listing.seller[0] : listing.seller;
  await createNotification({
    userId: listing.seller_id,
    type: "product_listing_reviewed",
    title: `Product listing ${parsed.data.decision}`,
    body:
      parsed.data.decision === "approved"
        ? `“${listing.title}” is approved and now appears in the marketplace.`
        : `“${listing.title}” was not approved for the marketplace.`,
    link: "/dashboard/listings",
    eventKey: `product:${listing.id}:reviewed`,
    ...(seller?.email
      ? {
          email: {
            to: seller.email,
            subject: `KAMPUSHUB listing ${parsed.data.decision}`,
            html: `<p>Your product listing <strong>${escapeNotificationHtml(listing.title)}</strong> was ${parsed.data.decision}.</p>`,
          },
        }
      : {}),
  });

  revalidatePath("/admin");
  revalidatePath("/marketplace");
  revalidatePath("/");
  revalidatePath("/dashboard/listings");

  return NextResponse.json({ ok: true, status: nextStatus });
}
