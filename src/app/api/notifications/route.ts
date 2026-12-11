import { NextResponse } from "next/server";
import { getApiAuthContext } from "@/lib/auth/api";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { notificationReadSchema } from "@/lib/validations/schemas";

export async function GET(request: Request) {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;

  const requestedLimit = Number(new URL(request.url).searchParams.get("limit") ?? 8);
  const limit = Number.isInteger(requestedLimit)
    ? Math.max(1, Math.min(requestedLimit, 50))
    : 8;
  const admin = createAdminSupabaseClient();
  const [notificationsResult, unreadResult] = await Promise.all([
    admin
      .from("notifications")
      .select("id, type, title, body, link, is_read, created_at")
      .eq("user_id", auth.ctx.userId)
      .order("created_at", { ascending: false })
      .limit(limit),
    admin
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", auth.ctx.userId)
      .eq("is_read", false),
  ]);

  if (notificationsResult.error || unreadResult.error) {
    const error = notificationsResult.error ?? unreadResult.error;
    console.error("Notification list query failed", { code: error?.code });
    return NextResponse.json(
      { error: "Notifications are temporarily unavailable." },
      { status: 503 }
    );
  }

  return NextResponse.json({
    notifications: notificationsResult.data ?? [],
    unreadCount: unreadResult.count ?? 0,
  });
}

export async function PATCH(request: Request) {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = notificationReadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Choose a notification to mark as read." },
      { status: 400 }
    );
  }

  const admin = createAdminSupabaseClient();
  let query = admin
    .from("notifications")
    .update({ is_read: true })
    .eq("user_id", auth.ctx.userId)
    .eq("is_read", false);

  if (parsed.data.notificationId) {
    query = query.eq("id", parsed.data.notificationId);
  }

  const { data, error } = await query.select("id");
  if (error) {
    console.error("Notification read update failed", { code: error.code });
    return NextResponse.json(
      { error: "Could not update notification status." },
      { status: 503 }
    );
  }
  if (parsed.data.notificationId && (!data || data.length === 0)) {
    return NextResponse.json(
      { error: "Notification not found or already read." },
      { status: 404 }
    );
  }

  return NextResponse.json({
    ok: true,
    updatedCount: data?.length ?? 0,
  });
}
