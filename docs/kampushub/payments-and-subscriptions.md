# KAMPUSHUB Payments, Wallet, and Subscriptions

## Current architecture

Payment adapters initialize and verify provider transactions server-side. Payment records use a provider reference, expected amount in kobo, currency, owner, kind, metadata, and test-mode flag. Webhook routes validate provider signatures; settlement validates expected transaction data and uses unique references/idempotent ledger entries. Browser redirects are for navigation only.

### Paystack

- Intended for Nigerian NGN transactions in test mode.
- Uses integer kobo amounts.
- Server-side checkout initialization, server-side verification, signed webhook, settlement, and provider refund support exist in code.
- A secret must remain in a server environment variable; a public Paystack key may be exposed only where the provider SDK requires it.
- No real test transaction or deployed webhook round-trip was performed.

### Stripe

- Test mode only; do not activate live keys.
- Server-side checkout/verification, webhook validation, settlement, and provider refund support exist in code.
- No real test transaction was performed.

## Payment lifecycle requirements

1. Authenticate and authorize the actor; validate profile completion and purchase eligibility.
2. Compute expected amount server-side in integer minor units; do not trust browser totals.
3. Initialize provider checkout and persist pending payment/reference with expected metadata.
4. Treat return/callback URLs as user navigation; never as proof of payment.
5. Verify provider response or signed webhook, including status, reference, amount, currency, owner and metadata.
6. Settle once using database uniqueness/idempotency and a balanced ledger transaction.
7. Make failure and duplicate-event paths safe and observable.

Provider-level refund methods are present; a complete authorized refund workflow/UI is not confirmed.

## Wallet and ledger

- The schema uses `ledger_accounts` and append-only `ledger_entries`; balance is derived from ledger postings rather than a separate `wallets` balance table.
- Account and idempotency constraints support double-entry/duplicate prevention.
- Wallet balance/top-up API code exists, with server-verified crediting.
- Migration 0007 extends payment kinds and ledger account types for wallet top-ups.
- A protected wallet UI now displays balance, recent ledger activity, seller balances, top-up initiation, and withdrawal request/history through the existing APIs.
- No wallet debit path for orders/bookings is confirmed.
- Wallet behavior is blocked until required migration state is deployed and end-to-end tests are performed.

## Withdrawal workflow

- A database function atomically checks unreserved seller balance and creates an idempotent withdrawal request.
- Sensitive payout details are encrypted server-side; API responses expose masked details to the user.
- Admin review supports approve/reject; approval reserves funds.
- Current completion action is `simulated_paid`, with a `SIM-PAYOUT-...` reference and an explicit “not a real bank transfer” notice.
- No bank payout provider or automatic payout exists.
- `WITHDRAWAL_DETAILS_ENCRYPTION_KEY` must be configured before accepting/storing account data.

## Subscription plans

Migration 0003 seeds `free`, `seller_pro`, and `business_pro` with proposed demo pricing. Baseline schema supports subscriptions and payment references. A complete subscription management page and verified feature-entitlement enforcement are not confirmed. Treat plan prices/benefits as provisional; do not claim paid entitlements unless the enforcement path is verified.

## Required environment variables

Names only; actual values are not in this document:

- `PAYMENT_PROVIDER`
- `PAYSTACK_SECRET_KEY`, `PAYSTACK_WEBHOOK_SECRET`, `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY`
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`
- `WITHDRAWAL_DETAILS_ENCRYPTION_KEY`

See repository `.env.example` and deployment configuration for the authoritative variable names. Never paste secrets into source control, support logs, or documentation.

## Migration and release gate

Migration 0007 has not been applied by this work. Review its constraint changes and function grants, verify target data, approve/apply it through the authorized database process, and confirm the deployed migration state before testing wallet or withdrawal APIs. Do not execute it from this document or application startup.

Before release, run test transactions for success, failure, duplicate webhook, invalid signature, amount/currency mismatch, wrong owner, retry, and redirect-only navigation. Ensure all destinations are real routes; previously observed payment success destinations include dashboard paths not present in the verified route inventory.
