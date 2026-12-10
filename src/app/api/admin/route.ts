import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createNotification, writeAuditLog } from "@/lib/audit";
import { requireApiAdmin } from "@/lib/auth/api";
import { postWithdrawalLedger } from "@/lib/ledger/service";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { commissionSettingsSchema } from "@/lib/validations/schemas";

export async function POST(request: Request) {
  const auth = await requireApiAdmin();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  const admin = createAdminSupabaseClient();

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const action = String(body.action ?? "");
  const nowIso = new Date().toISOString();

  if (action === "review_verification") {
    const requestId = String(body.requestId ?? "");
    const decision = String(body.decision ?? "");
    const reviewNote = String(body.reviewNote ?? "").trim();

    if (!requestId || !["approved", "rejected"].includes(decision)) {
      return NextResponse.json({ error: "Invalid verification decision." }, { status: 400 });
    }

    const { data: vr } = await admin
      .from("verification_requests")
      .select("*")
      .eq("id", requestId)
      .maybeSingle();

    if (!vr) {
      return NextResponse.json({ error: "Verification request not found." }, { status: 404 });
    }

    await admin
      .from("verification_requests")
      .update({
        status: decision,
        reviewed_by: ctx.userId,
        review_note: reviewNote || null,
        reviewed_at: nowIso,
      })
      .eq("id", vr.id);

    await admin
      .from("profiles")
      .update({
        verification_status: decision === "approved" ? "verified" : "rejected",
        verified_at: decision === "approved" ? nowIso : null,
      })
      .eq("id", vr.user_id);

    await createNotification({
      userId: vr.user_id,
      type: "verification_reviewed",
      title: `Campus verification ${decision}`,
      body:
        decision === "approved"
          ? "Your campus identity has been verified by KAMPUSHUB administration."
          : `Your verification request was rejected.${reviewNote ? ` Note: ${reviewNote}` : ""}`,
      link: "/dashboard/profile",
    });

    await writeAuditLog({
      actorId: ctx.userId,
      action: `verification.${decision}`,
      entityType: "verification_request",
      entityId: vr.id,
      metadata: { target_user_id: vr.user_id },
    });

    return NextResponse.json({ ok: true });
  }

  if (action === "toggle_suspend") {
    const userId = String(body.userId ?? "");
    const suspend = Boolean(body.suspend);
    const reason = String(body.reason ?? "").trim();

    if (!userId || userId === ctx.userId) {
      return NextResponse.json({ error: "Invalid target user." }, { status: 400 });
    }

    await admin
      .from("profiles")
      .update({
        is_suspended: suspend,
        suspended_reason: suspend ? reason || "Suspended by platform moderation" : null,
      })
      .eq("id", userId);

    await writeAuditLog({
      actorId: ctx.userId,
      action: suspend ? "user.suspended" : "user.unsuspended",
      entityType: "profile",
      entityId: userId,
    });

    return NextResponse.json({ ok: true });
  }

  if (action === "resolve_report") {
    const reportId = String(body.reportId ?? "");
    const status = String(body.status ?? "");
    const adminNote = String(body.adminNote ?? "").trim();

    if (!reportId || !["under_review", "resolved", "dismissed"].includes(status)) {
      return NextResponse.json({ error: "Invalid report status." }, { status: 400 });
    }

    await admin
      .from("reports")
      .update({
        status,
        admin_note: adminNote || null,
        resolved_by: ctx.userId,
        resolved_at: nowIso,
      })
      .eq("id", reportId);

    await writeAuditLog({
      actorId: ctx.userId,
      action: `report.${status}`,
      entityType: "report",
      entityId: reportId,
    });

    return NextResponse.json({ ok: true });
  }

  if (action === "process_withdrawal") {
    const withdrawalId = String(body.withdrawalId ?? "");
    const decision = String(body.decision ?? "");
    const adminNote = String(body.adminNote ?? "").trim();

    if (!withdrawalId || !["simulated_paid", "rejected"].includes(decision)) {
      return NextResponse.json({ error: "Invalid withdrawal action." }, { status: 400 });
    }

    const { data: wr } = await admin
      .from("withdrawal_requests")
      .select("*")
      .eq("id", withdrawalId)
      .maybeSingle();

    if (!wr || wr.status !== "pending") {
      return NextResponse.json({ error: "Pending withdrawal not found." }, { status: 404 });
    }

    if (decision === "simulated_paid") {
      await postWithdrawalLedger({
        withdrawalId: wr.id,
        sellerId: wr.seller_id,
        amountKobo: Number(wr.amount_kobo),
        actorId: ctx.userId,
      });

      const payoutRef = `SIM-PAYOUT-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
      await admin.from("payout_records").insert({
        withdrawal_request_id: wr.id,
        seller_id: wr.seller_id,
        amount_kobo: wr.amount_kobo,
        provider: "simulated",
        payout_reference: payoutRef,
        status: "simulated_completed",
        is_simulated: true,
        notice: "SIMULATED — NOT A REAL BANK TRANSFER",
        processed_by: ctx.userId,
      });
    }

    await admin
      .from("withdrawal_requests")
      .update({
        status: decision,
        admin_note: adminNote || null,
        reviewed_by: ctx.userId,
        reviewed_at: nowIso,
      })
      .eq("id", wr.id);

    await createNotification({
      userId: wr.seller_id,
      type: "withdrawal_processed",
      title:
        decision === "simulated_paid"
          ? "Simulated withdrawal payout recorded"
          : "Withdrawal request rejected",
      body:
        decision === "simulated_paid"
          ? "Your withdrawal request has been marked SIMULATED PAID in the MVP ledger."
          : `Withdrawal request was rejected.${adminNote ? ` Note: ${adminNote}` : ""}`,
      link: "/dashboard/wallet",
    });

    await writeAuditLog({
      actorId: ctx.userId,
      action: `withdrawal.${decision}`,
      entityType: "withdrawal_request",
      entityId: wr.id,
    });

    return NextResponse.json({ ok: true });
  }

  if (action === "update_commission") {
    const parsed = commissionSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message ?? "Invalid settings." },
        { status: 400 }
      );
    }

    await admin
      .from("platform_settings")
      .update({
        commission_bps: parsed.data.commissionBps,
        buyer_surcharge_enabled: parsed.data.buyerSurchargeEnabled,
        updated_by: ctx.userId,
        updated_at: nowIso,
      })
      .eq("id", 1);

    await writeAuditLog({
      actorId: ctx.userId,
      action: "platform_settings.updated",
      entityType: "platform_settings",
      entityId: "1",
      metadata: parsed.data,
    });

    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported admin action." }, { status: 400 });
}
