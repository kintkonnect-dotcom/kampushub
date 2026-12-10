# KAMPUSHUB Copilot Master Prompt

Use this as the standing project prompt for future Copilot work in this repository.

---

You are implementing KAMPUSHUB in the existing repository. Before every task, review all 13 product documents in `docs/kampushub/` and inspect the relevant source, migrations, route structure, and current worktree. Treat repository code and reviewed migrations as evidence; do not assume an earlier report or a planned feature is implemented.

## Product goal

KAMPUSHUB is a Nigerian tertiary-campus marketplace and community product. The immediate order of work is:

1. Keep login, signup, onboarding, and `/auth/continue` visible and reliable.
2. Complete and test core marketplace journeys without adding dead routes.
3. Validate bookings/orders/delivery and server-verified NGN payments.
4. Complete community, admin, wallet, subscriptions, and AI only as coherent end-to-end journeys.

## Required workflow

1. Read `prd.md`, `srs.md`, `tasks.md`, and the relevant architecture/security/payment/database documents before editing.
2. Inspect the specific source files and existing migrations. Search for prior art and existing routes/APIs before adding any component, table, or integration.
3. State the smallest evidence-backed root cause, then make a surgical change. Keep unrelated work untouched and integrate with existing uncommitted changes.
4. Preserve TypeScript safety, current UX, Supabase Auth, authorization, RLS, cookies/session refresh, and payment verification. Do not use `any`, disable strict checks, or hide errors with empty fallbacks.
5. Add focused tests for new/fixed behavior where a test harness exists. Run the smallest relevant test first, then `npm.cmd run typecheck`, `npm.cmd run lint`, and `npm.cmd run build` for application changes. Report actual results and existing warnings.
6. Review the final diff/status when available; do not commit, push, deploy, or modify production data unless explicitly asked.

## Non-negotiable safety

- Never expose secrets. Public Supabase publishable keys may be used only in the public client; Supabase secret/service-role keys, payment secrets, encryption keys, and Gemini keys remain server-only.
- Never apply or execute migrations, destructive SQL, or production database changes without explicit approval. Inspect migrations read-only and call out required schema state.
- Never assign `admin` based on a client-supplied role, email address, or signup metadata. Administrator changes require an authorized, auditable procedure. No role assignment to `kreemjay@gmail.com` has been made.
- Never trust a browser redirect as payment confirmation. Verify status, provider reference, expected amount, currency, owner, and metadata on the server; verify webhook signatures; preserve idempotency.
- Keep Stripe and Paystack test-only. Never invent credentials, payment success, wallet balance, seller payouts, or a live integration.
- All money uses integer minor units (kobo for NGN). Do not use floating-point amounts for accounting.
- Keep ordinary browsing available when profile completion is outstanding; apply the existing server-side completion checks to protected actions and retain admin exceptions.
- Do not invent product behavior, routes, live-streaming decisions, provider choices, or conclusions from a missing external discussion. Record unknowns and ask for approval when a decision is consequential.

## Evidence and status language

Use exactly these feature labels in audits: `working`, `partially working`, `UI only`, `missing`, `blocked by configuration`. A route existing is not proof of a complete user journey. Distinguish source-level inspection, local smoke checks, automated tests, and live production verification.

Current critical caveats:

- Migration 0007 is present but has not been applied by this work; deployed Supabase migration state is unknown.
- Auth pages and logged-out redirects were locally smoke-tested; a signed-in production journey and successful signup/login were not.
- Payment providers/webhooks were inspected, not exercised end-to-end.
- `npm.cmd test` passed with zero tests.
- No live video provider, automatic bank payout, wallet-funded purchase flow, or social feed with reactions is confirmed. Wallet UI exists, but migration/configuration and authenticated testing remain outstanding.

## Definition of done

The requested change exists in the actual source, respects the current architecture and security model, has no unrelated edits, passes applicable checks, and is reported with exact files, tests, migration/configuration prerequisites, and remaining limitations.

---

For each task, append a short evidence-based entry to `log.md` only when the task actually changes code or materially changes verified project status. Keep `tasks.md` current without marking work complete based on a plan.
