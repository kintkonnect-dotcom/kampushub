import { NextResponse } from "next/server";
import { createNotification, writeAuditLog } from "@/lib/audit";
import { getApiAuthContext, requireCompletedProfile } from "@/lib/auth/api";
import { escapeNotificationHtml } from "@/lib/notifications/service";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createBookingSchema } from "@/lib/validations/schemas";

export async function POST(request: Request) {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  const profileError = requireCompletedProfile(ctx);
  if (profileError) return profileError;
  const admin = createAdminSupabaseClient();

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const parsed = createBookingSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid booking details." },
      { status: 400 }
    );
  }

  let providerOrAgentId: string | null = null;
  let agreedAmountKobo: number | null = null;
  let title = "Booking Request";

  if (parsed.data.bookingType === "service" && parsed.data.serviceId) {
    const { data: svc } = await admin
      .from("services")
      .select("id, provider_id, title, price_min_kobo")
      .eq("id", parsed.data.serviceId)
      .maybeSingle();
    if (!svc) {
      return NextResponse.json({ error: "Service not found." }, { status: 404 });
    }
    providerOrAgentId = svc.provider_id;
    agreedAmountKobo = Number(svc.price_min_kobo);
    title = svc.title;
  } else if (parsed.data.bookingType === "inspection" && parsed.data.propertyId) {
    const { data: prop } = await admin
      .from("properties")
      .select("id, agent_id, title")
      .eq("id", parsed.data.propertyId)
      .maybeSingle();
    if (!prop) {
      return NextResponse.json({ error: "Property not found." }, { status: 404 });
    }
    providerOrAgentId = prop.agent_id;
    title = prop.title;
  } else {
    return NextResponse.json({ error: "Missing serviceId or propertyId." }, { status: 400 });
  }

  if (!providerOrAgentId) {
    return NextResponse.json(
      { error: "Booking provider or agent could not be determined." },
      { status: 500 }
    );
  }

  if (providerOrAgentId === ctx.userId) {
    return NextResponse.json({ error: "You cannot book your own listing." }, { status: 400 });
  }

  const { data: booking, error } = await admin
    .from("bookings")
    .insert({
      booking_type: parsed.data.bookingType,
      service_id: parsed.data.serviceId ?? null,
      property_id: parsed.data.propertyId ?? null,
      requester_id: ctx.userId,
      provider_or_agent_id: providerOrAgentId,
      agreed_amount_kobo: agreedAmountKobo,
      scheduled_date: parsed.data.scheduledDate ? new Date(parsed.data.scheduledDate).toISOString() : null,
      location_note: parsed.data.locationNote || null,
      request_note: parsed.data.requestNote,
      status: "pending",
    })
    .select("id")
    .single();

  if (error || !booking) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to create booking." },
      { status: 500 }
    );
  }

  await createNotification({
    userId: providerOrAgentId,
    type: "booking_request",
    title: `New ${parsed.data.bookingType} request: ${title}`,
    body: `${ctx.profile.full_name} sent a request.`,
    eventKey: `booking:${booking.id}:requested`,
  });

  await writeAuditLog({
    actorId: ctx.userId,
    action: "booking.created",
    entityType: "booking",
    entityId: booking.id,
  });

  return NextResponse.json({ bookingId: booking.id });
}

export async function PATCH(request: Request) {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  const admin = createAdminSupabaseClient();

  let body: { bookingId?: string; status?: string };
  try {
    body = (await request.json()) as { bookingId?: string; status?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  if (!body.bookingId || !["accepted", "declined", "completed", "cancelled"].includes(body.status ?? "")) {
    return NextResponse.json({ error: "Invalid booking status update." }, { status: 400 });
  }

  const { data: booking } = await admin
    .from("bookings")
    .select("*")
    .eq("id", body.bookingId)
    .maybeSingle();

  if (!booking) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  const isProvider = booking.provider_or_agent_id === ctx.userId;
  const isRequester = booking.requester_id === ctx.userId;

  if (body.status === "cancelled" && !isRequester && !ctx.roles.includes("admin")) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  if (body.status !== "cancelled" && !isProvider && !ctx.roles.includes("admin")) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const { error: updateError } = await admin
    .from("bookings")
    .update({ status: body.status })
    .eq("id", booking.id);
  if (updateError) {
    console.error("Booking status update failed", { code: updateError.code });
    return NextResponse.json({ error: "Could not update booking status." }, { status: 500 });
  }

  const recipientId = isProvider ? booking.requester_id : booking.provider_or_agent_id;
  const { data: recipientProfile } = await admin
    .from("profiles")
    .select("email")
    .eq("id", recipientId)
    .maybeSingle();
  await createNotification({
    userId: recipientId,
    type: "booking_updated",
    title: `Booking marked ${body.status}`,
    body: `Your ${booking.booking_type} request status is now ${body.status}.`,
    eventKey: `booking:${booking.id}:status:${body.status}`,
    ...(body.status === "accepted" && recipientProfile?.email
      ? {
          email: {
            to: recipientProfile.email,
            subject: "Your KAMPUSHUB booking is confirmed",
            html: `<p>Your ${escapeNotificationHtml(booking.booking_type)} booking request has been accepted.</p>`,
          },
        }
      : {}),
  });

  return NextResponse.json({ ok: true });
}
