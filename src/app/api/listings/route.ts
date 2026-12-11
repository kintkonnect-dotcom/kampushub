import { NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import {
  createNotification,
  notifyAdministrators,
} from "@/lib/notifications/service";
import { getApiAuthContext, requireCompletedProfile } from "@/lib/auth/api";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  productSchema,
  propertySchema,
  serviceSchema,
} from "@/lib/validations/schemas";

export async function POST(request: Request) {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  const profileError = requireCompletedProfile(ctx);
  if (profileError) return profileError;
  const admin = createAdminSupabaseClient();

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const kind = String(body.kind ?? "product");

  if (kind === "product") {
    if (!ctx.roles.includes("seller") && !ctx.roles.includes("admin")) {
      return NextResponse.json({ error: "Seller role required." }, { status: 403 });
    }
    const parsed = productSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message ?? "Invalid product details." },
        { status: 400 }
      );
    }

    const listingStatus = ctx.roles.includes("admin") ? parsed.data.status : "pending";
    const { data: prod, error } = await admin
      .from("products")
      .insert({
        seller_id: ctx.userId,
        university_id: parsed.data.universityId ?? ctx.profile.university_id ?? null,
        category_id: parsed.data.categoryId,
        title: parsed.data.title,
        description: parsed.data.description,
        condition: parsed.data.condition,
        price_kobo: parsed.data.priceNaira * 100,
        quantity: parsed.data.quantity,
        status: listingStatus,
      })
      .select("id")
      .single();

    if (error || !prod) {
      if (error) {
        console.error("Product listing creation failed", { code: error.code });
      }
      return NextResponse.json(
        { error: "Could not create the product listing. Please try again." },
        { status: 500 }
      );
    }

    let imagesSaved = true;
    if (parsed.data.imageUrls.length > 0) {
      const { error: imageError } = await admin.from("product_images").insert(
        parsed.data.imageUrls.map((url, idx) => ({
          product_id: prod.id,
          url,
          sort_order: idx,
        }))
      );
      if (imageError) {
        imagesSaved = false;
        console.error("Product image records could not be saved", { code: imageError.code });
      }
    }

    await writeAuditLog({
      actorId: ctx.userId,
      action: "product.created",
      entityType: "product",
      entityId: prod.id,
    });

    if (listingStatus === "pending") {
      await Promise.all([
        createNotification({
          userId: ctx.userId,
          type: "product_listing_submitted",
          title: "Product listing submitted for review",
          body: `“${parsed.data.title}” is awaiting administrator approval.`,
          link: "/dashboard/listings",
          eventKey: `product:${prod.id}:submitted`,
        }),
        notifyAdministrators({
          type: "pending_product_review",
          title: "Product listing needs review",
          body: `${ctx.profile.full_name} submitted “${parsed.data.title}”.`,
          link: "/admin",
          eventKey: `product:${prod.id}:pending_review`,
        }),
      ]);
    }

    return NextResponse.json({ id: prod.id, status: listingStatus, imagesSaved }, { status: 201 });
  }

  if (kind === "service") {
    if (!ctx.roles.includes("service_provider") && !ctx.roles.includes("admin")) {
      return NextResponse.json({ error: "Service Provider role required." }, { status: 403 });
    }
    const parsed = serviceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message ?? "Invalid service details." },
        { status: 400 }
      );
    }

    const { data: svc, error } = await admin
      .from("services")
      .insert({
        provider_id: ctx.userId,
        university_id: parsed.data.universityId ?? ctx.profile.university_id ?? null,
        category_id: parsed.data.categoryId,
        title: parsed.data.title,
        description: parsed.data.description,
        skills: parsed.data.skills,
        pricing_type: parsed.data.pricingType,
        price_min_kobo: parsed.data.priceMinNaira * 100,
        price_max_kobo: parsed.data.priceMaxNaira ? parsed.data.priceMaxNaira * 100 : null,
        availability_note: parsed.data.availabilityNote || null,
        is_available: parsed.data.isAvailable,
      })
      .select("id")
      .single();

    if (error || !svc) {
      return NextResponse.json(
        { error: error?.message ?? "Failed to create service." },
        { status: 500 }
      );
    }

    await writeAuditLog({
      actorId: ctx.userId,
      action: "service.created",
      entityType: "service",
      entityId: svc.id,
    });

    return NextResponse.json({ id: svc.id });
  }

  if (kind === "property") {
    if (!ctx.roles.includes("accommodation_agent") && !ctx.roles.includes("admin")) {
      return NextResponse.json({ error: "Accommodation Agent role required." }, { status: 403 });
    }
    const parsed = propertySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message ?? "Invalid property details." },
        { status: 400 }
      );
    }

    const { data: prop, error } = await admin
      .from("properties")
      .insert({
        agent_id: ctx.userId,
        university_id: parsed.data.universityId ?? ctx.profile.university_id ?? null,
        title: parsed.data.title,
        description: parsed.data.description,
        property_type: parsed.data.propertyType,
        location: parsed.data.location,
        rent_kobo: parsed.data.rentNaira * 100,
        billing_period: parsed.data.billingPeriod,
        facilities: parsed.data.facilities,
        availability_status: parsed.data.availabilityStatus,
      })
      .select("id")
      .single();

    if (error || !prop) {
      return NextResponse.json(
        { error: error?.message ?? "Failed to create property." },
        { status: 500 }
      );
    }

    if (parsed.data.imageUrls.length > 0) {
      await admin.from("property_images").insert(
        parsed.data.imageUrls.map((url, idx) => ({
          property_id: prop.id,
          url,
          sort_order: idx,
        }))
      );
    }

    await writeAuditLog({
      actorId: ctx.userId,
      action: "property.created",
      entityType: "property",
      entityId: prop.id,
    });

    return NextResponse.json({ id: prop.id });
  }

  return NextResponse.json({ error: "Unsupported listing kind." }, { status: 400 });
}

export async function PATCH(request: Request) {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  const profileError = requireCompletedProfile(ctx);
  if (profileError) return profileError;
  const admin = createAdminSupabaseClient();

  let body: { kind?: string; id?: string; status?: string };
  try {
    body = (await request.json()) as { kind?: string; id?: string; status?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  if (body.kind === "product" && body.id && body.status) {
    if (
      !["active", "paused", "draft", "pending", "sold_out", "suspended", "rejected"].includes(
        body.status
      )
    ) {
      return NextResponse.json({ error: "Invalid product status." }, { status: 400 });
    }
    const { data: existing, error: existingError } = await admin
      .from("products")
      .select("seller_id, status")
      .eq("id", body.id)
      .maybeSingle();

    if (existingError) {
      console.error("Product listing lookup failed", { code: existingError.code });
      return NextResponse.json(
        { error: "Could not load the product listing. Please try again." },
        { status: 500 }
      );
    }

    if (!existing || (existing.seller_id !== ctx.userId && !ctx.roles.includes("admin"))) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
    if (
      !ctx.roles.includes("admin") &&
      !(
        (existing.status === "active" && body.status === "paused") ||
        (existing.status === "paused" && body.status === "active") ||
        (existing.status === "draft" && body.status === "pending")
      )
    ) {
      return NextResponse.json(
        { error: "Only an administrator can change a listing’s approval status." },
        { status: 403 }
      );
    }

    const { error } = await admin
      .from("products")
      .update({ status: body.status })
      .eq("id", body.id);
    if (error) {
      console.error("Product listing status update failed", { code: error.code });
      return NextResponse.json(
        { error: "Could not update the product listing. Please try again." },
        { status: 500 }
      );
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Invalid update payload." }, { status: 400 });
}
