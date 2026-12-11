import { NextResponse } from "next/server";
import { notifyAdministrators } from "@/lib/notifications/service";
import { getApiAuthContext, requireCompletedProfile } from "@/lib/auth/api";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { withdrawalRequestSchema } from "@/lib/validations/schemas";
import {
  decryptWithdrawalAccountNumber,
  encryptWithdrawalAccountNumber,
  isWithdrawalEncryptionConfigured,
} from "@/lib/withdrawals/encryption";
import { z } from "zod";

export async function GET() {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  if (!ctx.roles.includes("seller") && !ctx.roles.includes("admin")) {
    return NextResponse.json({ error: "Seller role required." }, { status: 403 });
  }

  const admin = createAdminSupabaseClient();
  const { data, error } = await admin
    .from("withdrawal_requests")
    .select(
      "id, amount_kobo, bank_name, account_number_masked, account_name, status, admin_note, reviewed_at, created_at"
    )
    .eq("seller_id", ctx.userId)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ withdrawals: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  const profileError = requireCompletedProfile(ctx);
  if (profileError) return profileError;
  if (!ctx.roles.includes("seller") && !ctx.roles.includes("admin")) {
    return NextResponse.json({ error: "Seller role required." }, { status: 403 });
  }

  const parsedIdempotencyKey = z.string().uuid().safeParse(
    request.headers.get("idempotency-key")
  );
  if (!parsedIdempotencyKey.success) {
    return NextResponse.json(
      { error: "Provide a UUID in the Idempotency-Key header." },
      { status: 400 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const parsed = withdrawalRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid withdrawal request." },
      { status: 400 }
    );
  }

  if (!isWithdrawalEncryptionConfigured()) {
    return NextResponse.json(
      { error: "Withdrawal account encryption is not configured." },
      { status: 503 }
    );
  }

  const amountKobo = parsed.data.amountNaira * 100;
  const masked = `******${parsed.data.accountNumber.slice(-4)}`;
  const accountNumberCiphertext = encryptWithdrawalAccountNumber(
    parsed.data.accountNumber
  );
  const admin = createAdminSupabaseClient();
  const { data: withdrawalId, error } = await admin.rpc("request_withdrawal_atomic", {
    p_seller_id: ctx.userId,
    p_amount_kobo: amountKobo,
    p_bank_name: parsed.data.bankName,
    p_account_number_masked: masked,
    p_account_name: parsed.data.accountName,
    p_account_number_ciphertext: accountNumberCiphertext,
    p_idempotency_key: parsedIdempotencyKey.data,
  });

  if (error || !withdrawalId) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to submit withdrawal request." },
      { status: error?.message.includes("exceeds available") ? 400 : 500 }
    );
  }

  const { data: savedRequest, error: savedRequestError } = await admin
    .from("withdrawal_requests")
    .select("amount_kobo, bank_name, account_name, account_number_ciphertext")
    .eq("id", withdrawalId)
    .eq("seller_id", ctx.userId)
    .single();

  if (savedRequestError || !savedRequest) {
    return NextResponse.json(
      { error: savedRequestError?.message ?? "Withdrawal request could not be verified." },
      { status: 500 }
    );
  }

  const savedAccountNumber = savedRequest.account_number_ciphertext;
  const matchesRequest =
    Number(savedRequest.amount_kobo) === amountKobo &&
    savedRequest.bank_name === parsed.data.bankName &&
    savedRequest.account_name === parsed.data.accountName &&
    savedAccountNumber !== null &&
    decryptWithdrawalAccountNumber(savedAccountNumber) ===
      parsed.data.accountNumber;
  if (!matchesRequest) {
    return NextResponse.json(
      { error: "Idempotency-Key was already used for a different withdrawal request." },
      { status: 409 }
    );
  }

  await notifyAdministrators({
    type: "withdrawal_pending",
    title: "Withdrawal request needs review",
    body: `${ctx.profile.full_name} requested a withdrawal of ₦${(amountKobo / 100).toLocaleString("en-NG")}.`,
    link: "/admin",
    eventKey: `withdrawal:${withdrawalId}:pending_review`,
  });

  return NextResponse.json({ withdrawalId });
}
