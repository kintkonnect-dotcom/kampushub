import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getApiAuthContext, requireCompletedProfile } from "@/lib/auth/api";
import { getSellerBalances, getUserWalletBalance } from "@/lib/ledger/service";
import { getPaymentProvider, isPaymentProviderConfigured } from "@/lib/payments";
import type { CheckoutSessionResult } from "@/lib/payments/types";
import { getConfiguredAppOrigin } from "@/lib/app-origin";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { walletTopupSchema } from "@/lib/validations/schemas";

export async function GET() {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  let admin: ReturnType<typeof createAdminSupabaseClient>;
  let walletBalanceKobo: number;
  try {
    admin = createAdminSupabaseClient();
    walletBalanceKobo = await getUserWalletBalance(ctx.userId);
  } catch (error) {
    console.error("Wallet ledger lookup failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Wallet services are unavailable; database setup or server configuration may be pending." },
      { status: 503 }
    );
  }

  const accountTypes = [
    "user_wallet",
    "seller_pending",
    "seller_available",
    "seller_withdrawn",
  ];
  const { data: accounts, error: accountError } = await admin
    .from("ledger_accounts")
    .select("id, account_type")
    .eq("owner_id", ctx.userId)
    .in("account_type", accountTypes);

  if (accountError) {
    return NextResponse.json({ error: accountError.message }, { status: 500 });
  }

  const accountIds = (accounts ?? []).map((account) => account.id);
  let transactions: Array<Record<string, unknown>> = [];
  if (accountIds.length > 0) {
    const ids = accountIds.join(",");
    const { data, error } = await admin
      .from("ledger_entries")
      .select(
        "id, amount_kobo, currency, reference_type, reference_id, description, created_at, debit_account_id, credit_account_id"
      )
      .or(`debit_account_id.in.(${ids}),credit_account_id.in.(${ids})`)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const accountTypeById = new Map(
      (accounts ?? []).map((account) => [account.id, account.account_type])
    );
    transactions = (data ?? []).map((entry) => {
      const creditAccountType = accountTypeById.get(entry.credit_account_id);
      const debitAccountType = accountTypeById.get(entry.debit_account_id);
      return {
        ...entry,
        direction:
          creditAccountType && debitAccountType
            ? "transfer"
            : creditAccountType
              ? "credit"
              : "debit",
        accountType: creditAccountType ?? debitAccountType,
      };
    });
  }

  let sellerBalances: Awaited<ReturnType<typeof getSellerBalances>> | null = null;
  if (ctx.roles.includes("seller")) {
    try {
      sellerBalances = await getSellerBalances(ctx.userId);
    } catch (error) {
      console.error("Seller ledger lookup failed", {
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
      return NextResponse.json(
        { error: "Seller earnings are temporarily unavailable." },
        { status: 503 }
      );
    }
  }

  return NextResponse.json({
    currency: "NGN",
    walletBalanceKobo,
    sellerBalances,
    transactions,
  });
}

export async function POST(request: Request) {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;
  const profileError = requireCompletedProfile(ctx);
  if (profileError) return profileError;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const parsed = walletTopupSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid wallet top-up details." },
      { status: 400 }
    );
  }

  const provider = parsed.data.provider;
  if (!isPaymentProviderConfigured(provider)) {
    return NextResponse.json(
      {
        error:
          provider === "paystack"
            ? "A Paystack test-mode secret key is not configured."
            : "A Stripe test-mode secret key is not configured.",
      },
      { status: 503 }
    );
  }

  const paymentId = crypto.randomUUID();
  const amountKobo = parsed.data.amountNaira * 100;
  const origin = getConfiguredAppOrigin();
  if (!origin) {
    return NextResponse.json(
      { error: "Set a valid NEXT_PUBLIC_APP_URL before starting checkout." },
      { status: 503 }
    );
  }
  const successUrl =
    provider === "stripe"
      ? `${origin}/dashboard/wallet?provider=stripe&session_id={CHECKOUT_SESSION_ID}`
      : `${origin}/dashboard/wallet?provider=paystack`;
  let session: CheckoutSessionResult;
  try {
    session = await getPaymentProvider(provider).createCheckoutSession({
      paymentId,
      paymentKind: "wallet_topup",
      referenceId: paymentId,
      userId: ctx.userId,
      customerEmail: ctx.email,
      title: "KAMPUSHUB Wallet Top-up",
      amountKobo,
      currency: "NGN",
      successUrl,
      cancelUrl: `${origin}/dashboard/wallet?cancelled=1`,
    });
  } catch (error) {
    console.error("Wallet top-up checkout initialization failed", {
      provider,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Unable to initialize checkout. Check test-mode configuration and try again." },
      { status: 502 }
    );
  }

  const admin = createAdminSupabaseClient();
  const { error } = await admin.from("payments").insert({
    id: paymentId,
    user_id: ctx.userId,
    payment_kind: "wallet_topup",
    provider: session.provider,
    provider_reference: session.providerReference,
    gross_amount_kobo: amountKobo,
    commission_bps: 0,
    commission_kobo: 0,
    seller_net_kobo: 0,
    currency: "NGN",
    status: "pending",
    is_test_mode: session.isTestMode,
    metadata: { payment_kind: "wallet_topup" },
  });

  if (error) {
    return NextResponse.json(
      { error: `Unable to record wallet top-up: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({
    checkoutUrl: session.checkoutUrl,
    providerReference: session.providerReference,
    provider: session.provider,
    amountKobo,
    currency: "NGN",
    isTestMode: session.isTestMode,
  });
}
