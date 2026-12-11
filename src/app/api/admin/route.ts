import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createNotification, writeAuditLog } from "@/lib/audit";
import {
  escapeNotificationHtml,
  notifyAdministrators,
} from "@/lib/notifications/service";
import { requireApiAdmin } from "@/lib/auth/api";
import {
  decryptWithdrawalAccountNumber,
  isWithdrawalEncryptionConfigured,
} from "@/lib/withdrawals/encryption";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  commissionSettingsSchema,
  institutionSchema,
} from "@/lib/validations/schemas";

export async function GET() {
  const auth = await requireApiAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const admin = createAdminSupabaseClient();
  const { data: withdrawals, error } = await admin
    .from("withdrawal_requests")
    .select(
      "id, seller_id, amount_kobo, bank_name, account_number_masked, account_name, status, admin_note, reviewed_by, reviewed_at, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const ids = (withdrawals ?? []).map((withdrawal) => withdrawal.id);
  if (ids.length === 0) {
    return NextResponse.json({ withdrawals: [] });
  }

  const { data: payouts, error: payoutError } = await admin
    .from("payout_records")
    .select("withdrawal_request_id, payout_reference, status, is_simulated, created_at")
    .in("withdrawal_request_id", ids);

  if (payoutError) {
    return NextResponse.json({ error: payoutError.message }, { status: 500 });
  }

  const payoutByWithdrawal = new Map(
    (payouts ?? []).map((payout) => [payout.withdrawal_request_id, payout])
  );
  return NextResponse.json({
    withdrawals: (withdrawals ?? []).map((withdrawal) => ({
      ...withdrawal,
      payout: payoutByWithdrawal.get(withdrawal.id) ?? null,
    })),
  });
}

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

    const { error: requestUpdateError } = await admin
      .from("verification_requests")
      .update({
        status: decision,
        reviewed_by: ctx.userId,
        review_note: reviewNote || null,
        reviewed_at: nowIso,
      })
      .eq("id", vr.id);
    if (requestUpdateError) {
      console.error("Verification request review failed", { code: requestUpdateError.code });
      return NextResponse.json({ error: "Could not review verification request." }, { status: 500 });
    }

    const { error: profileUpdateError } = await admin
      .from("profiles")
      .update({
        verification_status: decision === "approved" ? "verified" : "rejected",
        verified_at: decision === "approved" ? nowIso : null,
      })
      .eq("id", vr.user_id);
    if (profileUpdateError) {
      console.error("Verified profile status update failed", { code: profileUpdateError.code });
      return NextResponse.json({ error: "Verification request was reviewed, but profile status could not be updated." }, { status: 500 });
    }

    const { data: verificationProfile } = await admin
      .from("profiles")
      .select("email")
      .eq("id", vr.user_id)
      .maybeSingle();

    await createNotification({
      userId: vr.user_id,
      type: "verification_reviewed",
      title: `Campus verification ${decision}`,
      body:
        decision === "approved"
          ? "Your campus identity has been verified by KAMPUSHUB administration."
          : `Your verification request was rejected.${reviewNote ? ` Note: ${reviewNote}` : ""}`,
      eventKey: `verification:${vr.id}:${decision}`,
      ...(verificationProfile?.email
        ? {
            email: {
              to: verificationProfile.email,
              subject: `KAMPUSHUB campus verification ${decision}`,
              html: `<p>Your campus identity verification request was ${decision}.${reviewNote ? ` Review note: ${escapeNotificationHtml(reviewNote)}` : ""}</p>`,
            },
          }
        : {}),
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

    if (
      !withdrawalId ||
      !["approved", "rejected", "simulated_paid"].includes(decision)
    ) {
      return NextResponse.json({ error: "Invalid withdrawal action." }, { status: 400 });
    }

    const payoutReference =
      decision === "simulated_paid"
        ? `SIM-PAYOUT-${crypto.randomBytes(4).toString("hex").toUpperCase()}`
        : null;
    const { data: status, error } = await admin.rpc("review_withdrawal_request", {
      p_withdrawal_id: withdrawalId,
      p_admin_id: ctx.userId,
      p_decision: decision,
      p_admin_note: adminNote || null,
      p_payout_reference: payoutReference,
    });

    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: error.message.includes("not found") ? 404 : 409 }
      );
    }

    const { data: requestRow, error: requestLookupError } = await admin
      .from("withdrawal_requests")
      .select("seller_id")
      .eq("id", withdrawalId)
      .single();

    if (requestLookupError) {
      console.error("Reviewed withdrawal could not be loaded for notification", {
        code: requestLookupError.code,
      });
    }
    if (requestRow) {
      await createNotification({
        userId: requestRow.seller_id,
        type: "withdrawal_processed",
        title:
          status === "simulated_paid"
            ? "Simulated withdrawal payout recorded"
            : status === "approved"
              ? "Withdrawal request approved"
              : "Withdrawal request rejected",
        body:
          status === "simulated_paid"
            ? "This payout is simulated and is not a real bank transfer."
            : status === "approved"
              ? "Your withdrawal request is approved and remains reserved pending payout."
              : `Withdrawal request was rejected.${adminNote ? ` Note: ${adminNote}` : ""}`,
        link: "/dashboard/wallet",
        eventKey: `withdrawal:${withdrawalId}:${status}`,
      });
    }

    return NextResponse.json({ ok: true, status, payoutReference });
  }

  if (action === "withdrawal_details") {
    const withdrawalId = String(body.withdrawalId ?? "");
    if (!withdrawalId) {
      return NextResponse.json({ error: "Withdrawal ID is required." }, { status: 400 });
    }

    const { data: withdrawal, error } = await admin
      .from("withdrawal_requests")
      .select("id, seller_id, bank_name, account_name, account_number_masked, account_number_ciphertext")
      .eq("id", withdrawalId)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!withdrawal) {
      return NextResponse.json({ error: "Withdrawal request not found." }, { status: 404 });
    }
    if (withdrawal.account_number_ciphertext && !isWithdrawalEncryptionConfigured()) {
      return NextResponse.json(
        { error: "Withdrawal account encryption is not configured." },
        { status: 503 }
      );
    }

    await writeAuditLog({
      actorId: ctx.userId,
      action: "withdrawal.details_accessed",
      entityType: "withdrawal_request",
      entityId: withdrawal.id,
    });

    return NextResponse.json({
      id: withdrawal.id,
      sellerId: withdrawal.seller_id,
      bankName: withdrawal.bank_name,
      accountName: withdrawal.account_name,
      accountNumber: withdrawal.account_number_ciphertext
        ? decryptWithdrawalAccountNumber(withdrawal.account_number_ciphertext)
        : null,
      accountNumberMasked: withdrawal.account_number_masked,
    });
  }

  if (action === "manage_institution") {
    const parsed = institutionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message ?? "Invalid institution details." },
        { status: 400 }
      );
    }

    const institution = parsed.data;
    const values = {
      name: institution.name,
      short_name: institution.shortName,
      institution_type: institution.institutionType,
      campus_name: institution.campusName,
      city: institution.city,
      state: institution.state,
      email_domain: institution.emailDomain || null,
    };
    const result = institution.id
      ? await admin
          .from("universities")
          .update(values)
          .eq("id", institution.id)
          .select("id")
          .maybeSingle()
      : await admin
          .from("universities")
          .insert(values)
          .select("id")
          .single();

    if (result.error || !result.data) {
      return NextResponse.json(
        { error: result.error?.message ?? "Institution was not found." },
        { status: result.error ? 409 : 404 }
      );
    }

    await writeAuditLog({
      actorId: ctx.userId,
      action: institution.id ? "institution.updated" : "institution.created",
      entityType: "university",
      entityId: result.data.id,
      metadata: {
        institution_type: institution.institutionType,
        campus_name: institution.campusName,
      },
    });

    return NextResponse.json({ id: result.data.id });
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
