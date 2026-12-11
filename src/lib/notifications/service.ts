import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { sendTransactionalEmail } from "@/lib/email/resend";

export interface AppNotificationInput {
  userId: string;
  type: string;
  title: string;
  body: string;
  eventKey: string;
  link?: string | null;
  email?: {
    to: string;
    subject: string;
    html: string;
  };
}

export function escapeNotificationHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character] ?? character;
  });
}

export async function createNotification(
  input: AppNotificationInput
): Promise<{ created: boolean }> {
  try {
    const admin = createAdminSupabaseClient();
    const { error } = await admin.from("notifications").insert({
      user_id: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      link: input.link ?? null,
      event_key: input.eventKey,
    });

    if (error?.code === "23505") return { created: false };
    if (error) {
      console.error("Notification insert failed", {
        code: error.code,
        type: input.type,
        eventKey: input.eventKey,
      });
      return { created: false };
    }

    if (input.email) {
      const emailResult = await sendTransactionalEmail(input.email);
      if (!emailResult.acceptedByProvider) {
        console.error("Notification email was not accepted", {
          attempted: emailResult.attempted,
          type: input.type,
          eventKey: input.eventKey,
          note: emailResult.note,
        });
      }
    }

    return { created: true };
  } catch (error) {
    console.error("Notification service failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
      type: input.type,
      eventKey: input.eventKey,
    });
    return { created: false };
  }
}

export async function notifyAdministrators(
  input: Omit<AppNotificationInput, "userId" | "email">
): Promise<void> {
  try {
    const admin = createAdminSupabaseClient();
    const { data: admins, error } = await admin
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin");

    if (error) {
      console.error("Administrator notification recipients lookup failed", {
        code: error.code,
        eventKey: input.eventKey,
      });
      return;
    }

    await Promise.all(
      [...new Set((admins ?? []).map((row) => row.user_id))].map((userId) =>
        createNotification({
          ...input,
          userId,
          eventKey: `${input.eventKey}:${userId}`,
        })
      )
    );
  } catch (error) {
    console.error("Administrator notification dispatch failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
      eventKey: input.eventKey,
    });
  }
}
