"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowDownToLine, ArrowUpFromLine, Loader2, RefreshCw, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { formatNaira } from "@/lib/utils";

interface WalletTransaction {
  id: string;
  amountKobo: number;
  currency: string;
  referenceType: string;
  referenceId: string | null;
  description: string;
  createdAt: string;
  direction: "credit" | "debit" | "transfer";
}

interface SellerBalances {
  pendingKobo: number;
  availableKobo: number;
  withdrawnKobo: number;
}

interface WalletData {
  walletBalanceKobo: number;
  sellerBalances: SellerBalances | null;
  transactions: WalletTransaction[];
}

interface Withdrawal {
  id: string;
  amountKobo: number;
  bankName: string;
  accountNumberMasked: string;
  status: string;
  adminNote: string | null;
  createdAt: string;
}

interface WalletDashboardProps {
  isAdmin: boolean;
  isSeller: boolean;
  profileComplete: boolean;
  returnInfo: {
    provider: "paystack" | "stripe" | null;
    reference: string | null;
    cancelled: boolean;
  };
}

interface KeyedWithdrawal {
  fingerprint: string;
  key: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseInteger(value: unknown): number | null {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

function getApiError(value: unknown): string | null {
  if (isRecord(value) && typeof value.error === "string") {
    return value.error;
  }
  return null;
}

function parseWalletData(value: unknown): WalletData | null {
  if (!isRecord(value)) return null;
  const walletBalanceKobo = parseInteger(value.walletBalanceKobo);
  if (walletBalanceKobo === null) return null;

  const sellerBalancesValue = value.sellerBalances;
  let sellerBalances: SellerBalances | null = null;
  if (isRecord(sellerBalancesValue)) {
    const pendingKobo = parseInteger(sellerBalancesValue.pending_kobo);
    const availableKobo = parseInteger(sellerBalancesValue.available_kobo);
    const withdrawnKobo = parseInteger(sellerBalancesValue.withdrawn_kobo);
    if (
      pendingKobo !== null &&
      availableKobo !== null &&
      withdrawnKobo !== null
    ) {
      sellerBalances = { pendingKobo, availableKobo, withdrawnKobo };
    }
  }

  const transactions = Array.isArray(value.transactions)
    ? value.transactions.flatMap((transaction): WalletTransaction[] => {
        if (!isRecord(transaction)) return [];
        const amountKobo = parseInteger(transaction.amount_kobo);
        const direction = transaction.direction;
        if (
          typeof transaction.id !== "string" ||
          amountKobo === null ||
          typeof transaction.currency !== "string" ||
          typeof transaction.reference_type !== "string" ||
          typeof transaction.description !== "string" ||
          typeof transaction.created_at !== "string" ||
          (direction !== "credit" &&
            direction !== "debit" &&
            direction !== "transfer")
        ) {
          return [];
        }
        return [
          {
            id: transaction.id,
            amountKobo,
            currency: transaction.currency,
            referenceType: transaction.reference_type,
            referenceId:
              typeof transaction.reference_id === "string"
                ? transaction.reference_id
                : null,
            description: transaction.description,
            createdAt: transaction.created_at,
            direction,
          },
        ];
      })
    : [];

  return { walletBalanceKobo, sellerBalances, transactions };
}

function parseWithdrawals(value: unknown): Withdrawal[] | null {
  if (!isRecord(value) || !Array.isArray(value.withdrawals)) return null;
  return value.withdrawals.flatMap((item): Withdrawal[] => {
    if (!isRecord(item)) return [];
    const amountKobo = parseInteger(item.amount_kobo);
    if (
      typeof item.id !== "string" ||
      amountKobo === null ||
      typeof item.bank_name !== "string" ||
      typeof item.account_number_masked !== "string" ||
      typeof item.status !== "string" ||
      typeof item.created_at !== "string"
    ) {
      return [];
    }
    return [
      {
        id: item.id,
        amountKobo,
        bankName: item.bank_name,
        accountNumberMasked: item.account_number_masked,
        status: item.status,
        adminNote: typeof item.admin_note === "string" ? item.admin_note : null,
        createdAt: item.created_at,
      },
    ];
  });
}

async function readJson(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

interface WalletSnapshot {
  wallet: WalletData | null;
  walletError: string | null;
  withdrawals: Withdrawal[];
  withdrawalError: string | null;
}

async function fetchWalletSnapshot(isSeller: boolean): Promise<WalletSnapshot> {
  let wallet: WalletData | null = null;
  let walletError: string | null = null;
  let withdrawals: Withdrawal[] = [];
  let withdrawalError: string | null = null;

  try {
    const response = await fetch("/api/wallet", { cache: "no-store" });
    const result = await readJson(response);
    wallet = parseWalletData(result);
    if (!response.ok || !wallet) {
      wallet = null;
      walletError =
        "Wallet information is unavailable. Required database setup or configuration may be pending.";
    }
  } catch {
    walletError = "We couldn’t load your wallet. Check your connection and try again.";
  }

  if (isSeller) {
    try {
      const response = await fetch("/api/wallet/withdraw", { cache: "no-store" });
      const result = await readJson(response);
      const parsed = parseWithdrawals(result);
      if (!response.ok || !parsed) {
        withdrawalError = "Withdrawal history is temporarily unavailable.";
      } else {
        withdrawals = parsed;
      }
    } catch {
      withdrawalError = "We couldn’t load withdrawal history. Please try again.";
    }
  }

  return { wallet, walletError, withdrawals, withdrawalError };
}

function withdrawalStatusLabel(status: string): string {
  if (status === "pending") return "Pending review";
  if (status === "approved") return "Approved; funds remain reserved";
  if (status === "rejected") return "Rejected";
  if (status === "simulated_paid") return "Simulated payout — not a bank transfer";
  return "Status unavailable";
}

export function WalletDashboard({
  isAdmin,
  isSeller,
  profileComplete,
  returnInfo,
}: WalletDashboardProps) {
  const [wallet, setWallet] = React.useState<WalletData | null>(null);
  const [withdrawals, setWithdrawals] = React.useState<Withdrawal[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [walletError, setWalletError] = React.useState<string | null>(null);
  const [withdrawalError, setWithdrawalError] = React.useState<string | null>(null);
  const [topupError, setTopupError] = React.useState<string | null>(null);
  const [withdrawalFormError, setWithdrawalFormError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [topupBusy, setTopupBusy] = React.useState(false);
  const [withdrawalBusy, setWithdrawalBusy] = React.useState(false);
  const withdrawalKey = React.useRef<KeyedWithdrawal | null>(null);
  const verificationAttempted = React.useRef<string | null>(null);
  const canTransact = profileComplete || isAdmin;

  const loadWallet = React.useCallback(async () => {
    const snapshot = await fetchWalletSnapshot(isSeller);
    setWallet(snapshot.wallet);
    setWalletError(snapshot.walletError);
    setWithdrawals(snapshot.withdrawals);
    setWithdrawalError(snapshot.withdrawalError);
    setLoading(false);
    setRefreshing(false);
  }, [isSeller]);

  React.useEffect(() => {
    let active = true;
    void fetchWalletSnapshot(isSeller).then((snapshot) => {
      if (!active) return;
      setWallet(snapshot.wallet);
      setWalletError(snapshot.walletError);
      setWithdrawals(snapshot.withdrawals);
      setWithdrawalError(snapshot.withdrawalError);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [isSeller]);

  React.useEffect(() => {
    if (returnInfo.cancelled) {
      return;
    }
    if (!returnInfo.provider) return;
    if (!returnInfo.reference) {
      return;
    }

    const attemptKey = `${returnInfo.provider}:${returnInfo.reference}`;
    if (verificationAttempted.current === attemptKey) return;
    verificationAttempted.current = attemptKey;

    async function verifyReturnedPayment() {
      try {
        const response = await fetch("/api/payments/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: returnInfo.provider,
            reference: returnInfo.reference,
          }),
        });
        if (!response.ok) {
          setNotice(
            "Payment is not confirmed yet. Your wallet will be credited only after server-side verification; refresh in a moment."
          );
          return;
        }
        setNotice("Payment was verified by the server. Refreshing your wallet balance…");
        setRefreshing(true);
        await loadWallet();
      } catch {
        setNotice(
          "We couldn’t confirm the payment yet. Your wallet will be credited only after server-side verification."
        );
      }
    }

    void verifyReturnedPayment();
  }, [loadWallet, returnInfo.cancelled, returnInfo.provider, returnInfo.reference]);

  const initialNotice = returnInfo.cancelled
    ? "Checkout was cancelled. No wallet credit was recorded."
    : returnInfo.provider && returnInfo.reference
      ? "Verifying payment securely with the provider…"
      : returnInfo.provider
        ? "Payment is awaiting server-side confirmation. Your balance will change only after verification."
        : null;
  const visibleNotice = notice ?? initialNotice;

  async function startTopup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTopupError(null);
    setTopupBusy(true);
    const form = event.currentTarget;
    const formData = new FormData(form);

    try {
      const response = await fetch("/api/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountNaira: Number(formData.get("amountNaira")),
          provider: formData.get("provider"),
        }),
      });
      const result: unknown = await readJson(response);
      if (
        !response.ok ||
        !isRecord(result) ||
        typeof result.checkoutUrl !== "string"
      ) {
        setTopupError(
          getApiError(result) ??
            "We couldn’t start checkout. No wallet credit has been made."
        );
        return;
      }
      window.location.assign(result.checkoutUrl);
    } catch {
      setTopupError("We couldn’t connect to checkout. No wallet credit has been made.");
    } finally {
      setTopupBusy(false);
    }
  }

  async function requestWithdrawal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWithdrawalFormError(null);
    setWithdrawalBusy(true);
    const form = event.currentTarget;
    const formData = new FormData(form);
    const payload = {
      amountNaira: Number(formData.get("amountNaira")),
      bankName: String(formData.get("bankName") ?? "").trim(),
      accountNumber: String(formData.get("accountNumber") ?? ""),
      accountName: String(formData.get("accountName") ?? "").trim(),
    };
    const fingerprint = JSON.stringify(payload);
    if (!withdrawalKey.current || withdrawalKey.current.fingerprint !== fingerprint) {
      withdrawalKey.current = { fingerprint, key: crypto.randomUUID() };
    }

    try {
      const response = await fetch("/api/wallet/withdraw", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": withdrawalKey.current.key,
        },
        body: JSON.stringify(payload),
      });
      const result: unknown = await readJson(response);
      if (!response.ok) {
        setWithdrawalFormError(
          getApiError(result) ?? "We couldn’t submit the withdrawal request."
        );
        return;
      }
      withdrawalKey.current = null;
      form.reset();
      setNotice(
        "Withdrawal request submitted. Funds remain reserved while it is reviewed; payout is not automatic."
      );
      setRefreshing(true);
      await loadWallet();
    } catch {
      setWithdrawalFormError(
        "We couldn’t confirm the request. Retry with the same details to avoid a duplicate request."
      );
    } finally {
      setWithdrawalBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {visibleNotice && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900"
        >
          {visibleNotice}
        </div>
      )}

      {!canTransact && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Complete your campus profile before making transactions or requesting withdrawals.{" "}
          <Link href="/onboarding" className="font-semibold underline">
            Continue onboarding
          </Link>
        </div>
      )}

      {walletError && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 sm:flex-row sm:items-center sm:justify-between"
        >
          <p>{walletError}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setRefreshing(true);
              void loadWallet();
            }}
          >
            <RefreshCw className="h-4 w-4" />
            Retry
          </Button>
        </div>
      )}

      <section aria-label="Wallet balances" className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-teal-700" />
              Wallet balance
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold text-[#0f2942]">
              {loading ? "Loading…" : wallet ? formatNaira(wallet.walletBalanceKobo) : "—"}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              NGN balance from verified ledger entries.
            </p>
          </CardContent>
        </Card>
        {isSeller && (
          <Card>
            <CardHeader>
              <CardTitle>Seller earnings</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-3 gap-3">
              <Balance label="Pending" value={wallet?.sellerBalances?.pendingKobo} loading={loading} />
              <Balance label="Available" value={wallet?.sellerBalances?.availableKobo} loading={loading} />
              <Balance label="Withdrawn" value={wallet?.sellerBalances?.withdrawnKobo} loading={loading} />
            </CardContent>
          </Card>
        )}
      </section>

      {refreshing && (
        <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Loader2 className="h-4 w-4 animate-spin" />
          Updating wallet data…
        </p>
      )}

      <section className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ArrowDownToLine className="h-5 w-5 text-teal-700" />
              Add funds
            </CardTitle>
            <p className="text-sm text-slate-500">
              Test-mode checkout only. Your balance changes after server verification.
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={startTopup} className="space-y-4">
              {topupError && (
                <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                  {topupError}
                </p>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="wallet-topup-amount">Amount (whole Naira)</Label>
                <Input
                  id="wallet-topup-amount"
                  name="amountNaira"
                  type="number"
                  min={100}
                  max={50000000}
                  step={1}
                  required
                  disabled={!canTransact || topupBusy}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wallet-topup-provider">Test payment provider</Label>
                <Select
                  id="wallet-topup-provider"
                  name="provider"
                  defaultValue="paystack"
                  disabled={!canTransact || topupBusy}
                >
                  <option value="paystack">Paystack (NGN test mode)</option>
                  <option value="stripe">Stripe (test mode)</option>
                </Select>
              </div>
              <Button type="submit" className="w-full" disabled={!canTransact || topupBusy}>
                {topupBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                Continue to secure checkout
              </Button>
            </form>
          </CardContent>
        </Card>

        {isSeller ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ArrowUpFromLine className="h-5 w-5 text-teal-700" />
                Request a withdrawal
              </CardTitle>
              <p className="text-sm text-slate-500">
                Requests reserve available funds. Approval is manual; no automatic bank payout is connected.
              </p>
            </CardHeader>
            <CardContent>
              <form onSubmit={requestWithdrawal} className="space-y-4">
                {withdrawalFormError && (
                  <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                    {withdrawalFormError}
                  </p>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="withdrawal-amount">Amount (Naira)</Label>
                  <Input
                    id="withdrawal-amount"
                    name="amountNaira"
                    type="number"
                    min={500}
                    max={10000000}
                    step={1}
                    required
                    disabled={!canTransact || withdrawalBusy}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="withdrawal-bank">Bank name</Label>
                  <Input
                    id="withdrawal-bank"
                    name="bankName"
                    autoComplete="off"
                    required
                    maxLength={100}
                    disabled={!canTransact || withdrawalBusy}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="withdrawal-account-number">10-digit account number</Label>
                    <Input
                      id="withdrawal-account-number"
                      name="accountNumber"
                      inputMode="numeric"
                      autoComplete="off"
                      pattern="[0-9]{10}"
                      minLength={10}
                      maxLength={10}
                      required
                      disabled={!canTransact || withdrawalBusy}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="withdrawal-account-name">Account name</Label>
                    <Input
                      id="withdrawal-account-name"
                      name="accountName"
                      autoComplete="off"
                      required
                      maxLength={120}
                      disabled={!canTransact || withdrawalBusy}
                    />
                  </div>
                </div>
                <Button type="submit" variant="accent" className="w-full" disabled={!canTransact || withdrawalBusy}>
                  {withdrawalBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                  Submit withdrawal request
                </Button>
              </form>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Seller earnings</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-slate-600">
                Withdrawal requests are available to seller accounts after eligible earnings have been recorded.
              </p>
            </CardContent>
          </Card>
        )}
      </section>

      {isSeller && (
        <Card>
          <CardHeader>
            <CardTitle>Withdrawal requests</CardTitle>
          </CardHeader>
          <CardContent>
            {withdrawalError ? (
              <p role="alert" className="text-sm text-amber-800">{withdrawalError}</p>
            ) : withdrawals.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 px-4 py-7 text-center text-sm text-slate-500">
                No withdrawal requests yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {withdrawals.map((withdrawal) => (
                  <li key={withdrawal.id} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {formatNaira(withdrawal.amountKobo)} · {withdrawal.bankName} {withdrawal.accountNumberMasked}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {new Date(withdrawal.createdAt).toLocaleString("en-NG")}
                      </p>
                      {withdrawal.adminNote && (
                        <p className="mt-1 text-sm text-slate-600">Review note: {withdrawal.adminNote}</p>
                      )}
                    </div>
                    <Badge variant={withdrawal.status === "rejected" ? "warning" : "default"}>
                      {withdrawalStatusLabel(withdrawal.status)}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Recent wallet and seller ledger activity</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-slate-500">Loading transactions…</p>
          ) : !wallet?.transactions.length ? (
            <p className="rounded-lg border border-dashed border-slate-300 px-4 py-7 text-center text-sm text-slate-500">
              No ledger activity to show yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {wallet.transactions.map((transaction) => (
                <li key={transaction.id} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">{transaction.description}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {transaction.referenceType.replaceAll("_", " ")} ·{" "}
                      {new Date(transaction.createdAt).toLocaleString("en-NG")}
                    </p>
                  </div>
                  <span className="font-semibold text-slate-800">
                    {transaction.direction === "debit" ? "−" : transaction.direction === "credit" ? "+" : ""}
                    {formatNaira(transaction.amountKobo)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {isAdmin && (
        <p className="text-xs text-slate-500">
          Administrator access does not imply a payout was made. Any payout marked simulated is not a bank transfer.
        </p>
      )}
    </div>
  );
}

function Balance({
  label,
  value,
  loading,
}: {
  label: string;
  value: number | undefined;
  loading: boolean;
}) {
  return (
    <div>
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 text-sm font-semibold text-slate-900">
        {loading ? "…" : value === undefined ? "—" : formatNaira(value)}
      </p>
    </div>
  );
}
