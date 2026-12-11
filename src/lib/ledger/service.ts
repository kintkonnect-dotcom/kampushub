import crypto from "node:crypto";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { SellerBalanceSummary } from "@/lib/types";

/**
 * Pure integer math in kobo. Never use floating-point arithmetic for financial calculations.
 * Example: 300 bps = 3.00%.
 */
export function calculateCommissionSplit(
  grossAmountKobo: number,
  commissionBps: number
): {
  grossAmountKobo: number;
  commissionBps: number;
  commissionKobo: number;
  sellerNetKobo: number;
} {
  if (!Number.isInteger(grossAmountKobo) || grossAmountKobo <= 0) {
    throw new Error("grossAmountKobo must be a positive integer.");
  }
  if (!Number.isInteger(commissionBps) || commissionBps < 0 || commissionBps > 2500) {
    throw new Error("commissionBps must be an integer between 0 and 2500.");
  }

  // Integer floor division with half-up rounding in basis points (10,000 bps = 100%)
  const commissionKobo = Math.trunc((grossAmountKobo * commissionBps + 5000) / 10000);
  const sellerNetKobo = grossAmountKobo - commissionKobo;

  return {
    grossAmountKobo,
    commissionBps,
    commissionKobo,
    sellerNetKobo,
  };
}

async function ensureAccountId(
  ownerId: string | null,
  accountType:
    | "buyer_clearing"
    | "wallet_clearing"
    | "user_wallet"
    | "platform_revenue"
    | "seller_pending"
    | "seller_available"
    | "seller_withdrawn",
  currency = "NGN"
): Promise<string> {
  const admin = createAdminSupabaseClient();
  const { data, error } = await admin.rpc("ensure_ledger_account", {
    p_owner_id: ownerId,
    p_account_type: accountType,
    p_currency: currency,
  });

  if (error || !data) {
    throw new Error(`Failed to ensure ledger account (${accountType}): ${error?.message ?? "unknown"}`);
  }
  return data as string;
}

export async function getUserWalletBalance(
  userId: string,
  currency = "NGN"
): Promise<number> {
  const admin = createAdminSupabaseClient();
  const accountId = await ensureAccountId(userId, "user_wallet", currency);
  const { data, error } = await admin.rpc("get_account_balance_kobo", {
    p_account_id: accountId,
  });
  if (error) {
    throw new Error(`Unable to compute wallet balance: ${error.message}`);
  }
  return Number(data ?? 0);
}

export async function postVerifiedWalletTopup(params: {
  paymentId: string;
  userId: string;
  amountKobo: number;
  currency?: string;
}): Promise<void> {
  if (!Number.isSafeInteger(params.amountKobo) || params.amountKobo <= 0) {
    throw new Error("Wallet top-up amount must be a positive integer in kobo.");
  }

  const admin = createAdminSupabaseClient();
  const currency = params.currency ?? "NGN";
  const [clearingAccountId, walletAccountId] = await Promise.all([
    ensureAccountId(null, "wallet_clearing", currency),
    ensureAccountId(params.userId, "user_wallet", currency),
  ]);
  const { error } = await admin.from("ledger_entries").upsert(
    {
      transaction_group_id: crypto.randomUUID(),
      debit_account_id: clearingAccountId,
      credit_account_id: walletAccountId,
      amount_kobo: params.amountKobo,
      currency,
      reference_type: "wallet_topup",
      reference_id: params.paymentId,
      description: `Verified wallet top-up ${params.paymentId}`,
      idempotency_key: `wallet_topup:${params.paymentId}`,
      created_by: params.userId,
    },
    { onConflict: "idempotency_key", ignoreDuplicates: true }
  );
  if (error) {
    throw new Error(`Failed to credit wallet top-up: ${error.message}`);
  }
}

export async function getSellerBalances(
  sellerId: string,
  currency = "NGN"
): Promise<SellerBalanceSummary> {
  const admin = createAdminSupabaseClient();
  const { data, error } = await admin.rpc("get_seller_balances", {
    p_seller_id: sellerId,
    p_currency: currency,
  });

  if (error) {
    throw new Error(`Unable to compute seller balances: ${error.message}`);
  }

  const row = Array.isArray(data) ? data[0] : data;
  return {
    pending_kobo: Number(row?.pending_kobo ?? 0),
    available_kobo: Number(row?.available_kobo ?? 0),
    withdrawn_kobo: Number(row?.withdrawn_kobo ?? 0),
  };
}

/**
 * Posts balanced double-entry ledger records for a verified order payment.
 * Idempotent per orderId via unique idempotency_key.
 */
export async function postVerifiedOrderPaymentLedger(params: {
  orderId: string;
  sellerId: string;
  grossAmountKobo: number;
  commissionKobo: number;
  sellerNetKobo: number;
  deliveryFeeKobo: number;
  currency?: string;
  actorId?: string | null;
}): Promise<void> {
  const amounts = [
    params.grossAmountKobo,
    params.commissionKobo,
    params.sellerNetKobo,
    params.deliveryFeeKobo,
  ];
  if (
    !amounts.every(Number.isSafeInteger) ||
    params.grossAmountKobo <= 0 ||
    params.commissionKobo < 0 ||
    params.sellerNetKobo < 0 ||
    params.deliveryFeeKobo < 0 ||
    params.commissionKobo + params.sellerNetKobo + params.deliveryFeeKobo !==
      params.grossAmountKobo
  ) {
    throw new Error("Order payment allocations must be non-negative kobo amounts summing to gross.");
  }

  const admin = createAdminSupabaseClient();
  const currency = params.currency ?? "NGN";
  const groupId = crypto.randomUUID();

  const [clearingAcct, revenueAcct, sellerPendingAcct] = await Promise.all([
    ensureAccountId(null, "buyer_clearing", currency),
    ensureAccountId(null, "platform_revenue", currency),
    ensureAccountId(params.sellerId, "seller_pending", currency),
  ]);

  const entries: Array<Record<string, unknown>> = [];

  if (params.sellerNetKobo > 0) {
    entries.push({
      transaction_group_id: groupId,
      debit_account_id: clearingAcct,
      credit_account_id: sellerPendingAcct,
      amount_kobo: params.sellerNetKobo,
      currency,
      reference_type: "order_payment_seller_pending",
      reference_id: params.orderId,
      description: `Order ${params.orderId} net earnings credited to seller pending ledger`,
      idempotency_key: `order_pay_pending:${params.orderId}`,
      created_by: params.actorId ?? null,
    });
  }

  if (params.commissionKobo > 0) {
    entries.push({
      transaction_group_id: groupId,
      debit_account_id: clearingAcct,
      credit_account_id: revenueAcct,
      amount_kobo: params.commissionKobo,
      currency,
      reference_type: "order_payment_commission",
      reference_id: params.orderId,
      description: `Order ${params.orderId} platform commission credited to revenue`,
      idempotency_key: `order_pay_comm:${params.orderId}`,
      created_by: params.actorId ?? null,
    });
  }

  if (params.deliveryFeeKobo > 0) {
    entries.push({
      transaction_group_id: groupId,
      debit_account_id: clearingAcct,
      credit_account_id: revenueAcct,
      amount_kobo: params.deliveryFeeKobo,
      currency,
      reference_type: "order_delivery_fee_revenue",
      reference_id: params.orderId,
      description: `Order ${params.orderId} campus delivery fee credited to platform revenue`,
      idempotency_key: `order_delivery_fee:${params.orderId}`,
      created_by: params.actorId ?? null,
    });
  }

  if (entries.length === 0) return;

  const { error } = await admin
    .from("ledger_entries")
    .upsert(entries, { onConflict: "idempotency_key", ignoreDuplicates: true });

  if (error) {
    throw new Error(`Failed to post payment ledger entries: ${error.message}`);
  }
}

/**
 * Delivery-Confirmed Earnings Release:
 * Moves eligible net earnings from seller_pending to seller_available after PIN verification.
 */
export async function releasePendingEarningsToAvailable(params: {
  orderId: string;
  sellerId: string;
  sellerNetKobo: number;
  currency?: string;
  actorId?: string | null;
}): Promise<void> {
  if (params.sellerNetKobo <= 0) return;

  const admin = createAdminSupabaseClient();
  const currency = params.currency ?? "NGN";

  const [pendingAcct, availableAcct] = await Promise.all([
    ensureAccountId(params.sellerId, "seller_pending", currency),
    ensureAccountId(params.sellerId, "seller_available", currency),
  ]);

  const { error } = await admin.from("ledger_entries").upsert(
    {
      transaction_group_id: crypto.randomUUID(),
      debit_account_id: pendingAcct,
      credit_account_id: availableAcct,
      amount_kobo: params.sellerNetKobo,
      currency,
      reference_type: "delivery_confirmed_release",
      reference_id: params.orderId,
      description: `Delivery-Confirmed Earnings Release for order ${params.orderId}`,
      idempotency_key: `delivery_release:${params.orderId}`,
      created_by: params.actorId ?? null,
    },
    { onConflict: "idempotency_key", ignoreDuplicates: true }
  );

  if (error) {
    throw new Error(`Failed to release seller pending earnings: ${error.message}`);
  }
}

/**
 * Records a withdrawal ledger movement from seller_available -> seller_withdrawn.
 * Used when an administrator approves/executes a simulated payout.
 */
export async function postWithdrawalLedger(params: {
  withdrawalId: string;
  sellerId: string;
  amountKobo: number;
  currency?: string;
  actorId?: string | null;
}): Promise<void> {
  const admin = createAdminSupabaseClient();
  const currency = params.currency ?? "NGN";

  const [availableAcct, withdrawnAcct] = await Promise.all([
    ensureAccountId(params.sellerId, "seller_available", currency),
    ensureAccountId(params.sellerId, "seller_withdrawn", currency),
  ]);

  const { error } = await admin.from("ledger_entries").upsert(
    {
      transaction_group_id: crypto.randomUUID(),
      debit_account_id: availableAcct,
      credit_account_id: withdrawnAcct,
      amount_kobo: params.amountKobo,
      currency,
      reference_type: "withdrawal_simulated_payout",
      reference_id: params.withdrawalId,
      description: `Simulated payout recorded for withdrawal ${params.withdrawalId}`,
      idempotency_key: `withdrawal_payout:${params.withdrawalId}`,
      created_by: params.actorId ?? null,
    },
    { onConflict: "idempotency_key", ignoreDuplicates: true }
  );

  if (error) {
    throw new Error(`Failed to post withdrawal ledger entry: ${error.message}`);
  }
}
