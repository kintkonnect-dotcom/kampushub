import { NextResponse } from "next/server";
import { getApiAuthContext } from "@/lib/auth/api";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;

  const admin = createAdminSupabaseClient();
  const { data: conv } = await admin
    .from("conversations")
    .select("id, is_group, is_public_room, subject")
    .eq("id", id)
    .maybeSingle();

  if (!conv) {
    return NextResponse.json({ error: "Discussion room not found." }, { status: 404 });
  }

  if (!conv.is_group || !conv.is_public_room) {
    return NextResponse.json(
      { error: "This conversation is private and cannot be self-joined." },
      { status: 403 }
    );
  }

  const { data: existing } = await admin
    .from("conversation_participants")
    .select("user_id")
    .eq("conversation_id", id)
    .eq("user_id", ctx.userId)
    .maybeSingle();

  if (!existing) {
    const { error } = await admin.from("conversation_participants").insert({
      conversation_id: id,
      user_id: ctx.userId,
      participant_role: "member",
      added_by: ctx.userId,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
  }

  return NextResponse.json({ ok: true, joined: true });
}
