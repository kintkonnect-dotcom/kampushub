import { NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import { getApiAuthContext } from "@/lib/auth/api";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { reportSchema } from "@/lib/validations/schemas";

export async function POST(request: Request) {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  const admin = createAdminSupabaseClient();

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = reportSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid report input." },
      { status: 400 }
    );
  }

  const { data: report, error } = await admin
    .from("reports")
    .insert({
      reporter_id: ctx.userId,
      target_type: parsed.data.targetType,
      target_id: parsed.data.targetId,
      reason: parsed.data.reason,
      description: parsed.data.description,
      status: "open",
    })
    .select("id")
    .single();

  if (error || !report) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to submit report." },
      { status: 500 }
    );
  }

  await writeAuditLog({
    actorId: ctx.userId,
    action: "report.submitted",
    entityType: "report",
    entityId: report.id,
    metadata: { target_type: parsed.data.targetType, target_id: parsed.data.targetId },
  });

  return NextResponse.json({ reportId: report.id });
}
