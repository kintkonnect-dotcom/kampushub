import { createAdminSupabaseClient } from "@/lib/supabase/admin";
export { createNotification } from "@/lib/notifications/service";

export async function writeAuditLog(params: {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    const admin = createAdminSupabaseClient();
    await admin.from("audit_logs").insert({
      actor_id: params.actorId,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId ?? null,
      metadata: params.metadata ?? {},
    });
  } catch (err) {
    console.error("[audit_log] failed:", err instanceof Error ? err.message : "unknown");
  }
}

