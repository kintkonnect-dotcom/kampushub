import { NextResponse } from "next/server";
import { getApiAuthContext } from "@/lib/auth/api";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  const admin = createAdminSupabaseClient();

  let body: { notificationId?: string } = {};
  try {
    body = (await request.json()) as { notificationId?: string };
  } catch {
    body = {};
  }

  if (body.notificationId) {
    await admin
      .from("notifications")
      .update({ is_read: true })
      .eq("id", body.notificationId)
      .eq("user_id", ctx.userId);
  } else {
    await admin
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", ctx.userId)
      .eq("is_read", false);
  }

  return NextResponse.json({ ok: true });
}
