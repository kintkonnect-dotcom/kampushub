import { NextResponse } from "next/server";
import { createNotification, writeAuditLog } from "@/lib/audit";
import { getApiAuthContext } from "@/lib/auth/api";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  createGroupRoomSchema,
  startConversationSchema,
} from "@/lib/validations/schemas";

export async function GET() {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  const admin = createAdminSupabaseClient();

  const { data: myRows } = await admin
    .from("conversation_participants")
    .select("conversation_id")
    .eq("user_id", ctx.userId);

  const myIds = (myRows ?? []).map((r) => r.conversation_id);

  let myConversations: unknown[] = [];
  if (myIds.length > 0) {
    const { data } = await admin
      .from("conversations")
      .select(
        "*, participants:conversation_participants(user_id, participant_role, profile:profiles(id, full_name, verification_status))"
      )
      .in("id", myIds)
      .order("last_message_at", { ascending: false })
      .limit(50);
    myConversations = data ?? [];
  }

  const { data: publicRooms } = await admin
    .from("conversations")
    .select(
      "*, participants:conversation_participants(user_id), university:universities(short_name)"
    )
    .eq("is_group", true)
    .eq("is_public_room", true)
    .order("last_message_at", { ascending: false })
    .limit(20);

  return NextResponse.json({
    conversations: myConversations,
    publicRooms: publicRooms ?? [],
  });
}

export async function POST(request: Request) {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  const admin = createAdminSupabaseClient();

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  // Branch 1: Create a group discussion / live product advertising room
  if (body.isGroup === true) {
    const parsed = createGroupRoomSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message ?? "Invalid group room payload." },
        { status: 400 }
      );
    }

    const { data: conv, error: convErr } = await admin
      .from("conversations")
      .insert({
        listing_type: "general",
        subject: parsed.data.subject,
        description: parsed.data.description || null,
        is_group: true,
        is_public_room: parsed.data.isPublicRoom,
        topic_type: parsed.data.topicType,
        university_id: parsed.data.universityId ?? ctx.profile.university_id ?? null,
        created_by: ctx.userId,
      })
      .select("id")
      .single();

    if (convErr || !conv) {
      return NextResponse.json(
        { error: convErr?.message ?? "Could not create discussion room." },
        { status: 500 }
      );
    }

    await admin.from("conversation_participants").insert({
      conversation_id: conv.id,
      user_id: ctx.userId,
      participant_role: "group_admin",
      added_by: ctx.userId,
    });

    await admin.from("messages").insert({
      conversation_id: conv.id,
      sender_id: ctx.userId,
      message_type: "system",
      body: `${ctx.profile.full_name} opened this live discussion room: "${parsed.data.subject}".`,
    });

    await writeAuditLog({
      actorId: ctx.userId,
      action: "conversation.group_created",
      entityType: "conversation",
      entityId: conv.id,
      metadata: { is_public_room: parsed.data.isPublicRoom, topic_type: parsed.data.topicType },
    });

    return NextResponse.json({ conversationId: conv.id });
  }

  // Branch 2: Start or reuse a 1:1 private listing conversation
  const parsed = startConversationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid conversation payload." },
      { status: 400 }
    );
  }

  if (parsed.data.recipientId === ctx.userId) {
    return NextResponse.json(
      { error: "You cannot start a private chat with yourself." },
      { status: 400 }
    );
  }

  // Reuse existing 1:1 conversation for the same listing if one already exists
  const { data: myPartRows } = await admin
    .from("conversation_participants")
    .select("conversation_id")
    .eq("user_id", ctx.userId);

  const myConvIds = (myPartRows ?? []).map((r) => r.conversation_id);
  if (myConvIds.length > 0) {
    const { data: sharedRows } = await admin
      .from("conversation_participants")
      .select("conversation_id")
      .eq("user_id", parsed.data.recipientId)
      .in("conversation_id", myConvIds);

    const sharedIds = (sharedRows ?? []).map((r) => r.conversation_id);
    if (sharedIds.length > 0) {
      let existingQuery = admin
        .from("conversations")
        .select("id")
        .in("id", sharedIds)
        .eq("is_group", false)
        .eq("listing_type", parsed.data.listingType);

      if (parsed.data.listingId) {
        existingQuery = existingQuery.eq("listing_id", parsed.data.listingId);
      }

      const { data: existingConv } = await existingQuery.limit(1).maybeSingle();
      if (existingConv) {
        await admin.from("messages").insert({
          conversation_id: existingConv.id,
          sender_id: ctx.userId,
          message_type: "text",
          body: parsed.data.initialMessage,
        });
        await admin
          .from("conversations")
          .update({ last_message_at: new Date().toISOString() })
          .eq("id", existingConv.id);

        return NextResponse.json({ conversationId: existingConv.id, reused: true });
      }
    }
  }

  const { data: conv, error: convErr } = await admin
    .from("conversations")
    .insert({
      listing_type: parsed.data.listingType,
      listing_id: parsed.data.listingId ?? null,
      subject: parsed.data.subject,
      is_group: false,
      is_public_room: false,
      topic_type: parsed.data.listingType === "general" ? "general" : parsed.data.listingType,
      created_by: ctx.userId,
    })
    .select("id")
    .single();

  if (convErr || !conv) {
    return NextResponse.json(
      { error: convErr?.message ?? "Failed to create conversation." },
      { status: 500 }
    );
  }

  await admin.from("conversation_participants").insert([
    {
      conversation_id: conv.id,
      user_id: ctx.userId,
      participant_role: "member",
      added_by: ctx.userId,
    },
    {
      conversation_id: conv.id,
      user_id: parsed.data.recipientId,
      participant_role: "member",
      added_by: ctx.userId,
    },
  ]);

  const { data: initialMessage, error: initialMessageError } = await admin
    .from("messages")
    .insert({
      conversation_id: conv.id,
      sender_id: ctx.userId,
      message_type: "text",
      body: parsed.data.initialMessage,
    })
    .select("id")
    .single();
  if (initialMessageError || !initialMessage) {
    console.error("Initial conversation message creation failed", {
      code: initialMessageError?.code,
    });
    return NextResponse.json({ error: "Could not send the initial message." }, { status: 500 });
  }

    await createNotification({
    userId: parsed.data.recipientId,
    type: "new_message",
    title: `New message from ${ctx.profile.full_name}`,
    body: parsed.data.subject,
    eventKey: `message:${initialMessage.id}:recipient:${parsed.data.recipientId}`,
  });

  return NextResponse.json({ conversationId: conv.id });
}
