import { NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import { getApiAuthContext } from "@/lib/auth/api";
import { getSellerBalances } from "@/lib/ledger/service";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { withdrawalRequestSchema } from "@/lib/validations/schemas";

export async function POST(request: Request) {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  const admin = createAdminSupabaseClient();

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

  const amountKobo = parsed.data.amountNaira * 100;
  const balances = await getSellerBalances(ctx.userId);

  const { data: openWithdrawals } = await admin
    .from("withdrawal_requests")
    .select("amount_kobo")
    .eq("seller_id", ctx.userId)
    .in("status", ["pending", "approved"]);

  const reservedKobo = (openWithdrawals ?? []).reduce(
    (sum, r) => sum + Number(r.amount_kobo),
    0
  );

  if (amountKobo > balances.available_kobo - reservedKobo) {
    return NextResponse.json(
      { error: "Requested withdrawal exceeds your available (unreserved) balance." },
      { status: 400 }
    );
  }

  const masked = `******${parsed.data.accountNumber.slice(-4)}`;

  const { data: wr, error } = await admin
    .from("withdrawal_requests")
    .insert({
      seller_id: ctx.userId,
      amount_kobo: amountKobo,
      bank_name: parsed.data.bankName,
      account_number_masked: masked,
      account_name: parsed.data.accountName,
      status: "pending",
    })
    .select("id")
    .single();

  if (error || !wr) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to submit withdrawal request." },
      { status: 500 }
    );
  }

  await writeAuditLog({
    actorId: ctx.userId,
    action: "withdrawal.requested",
    entityType: "withdrawal_request",
    entityId: wr.id,
    metadata: { amount_kobo: amountKobo, bank_name: parsed.data.bankName },
  });

  return NextResponse.json({ withdrawalId: wr.id });
}
