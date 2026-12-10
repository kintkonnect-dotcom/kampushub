# KAMPUSHUB Architecture

## Stack and boundaries

- **Web:** Next.js App Router, React, TypeScript, Tailwind, reusable shadcn-style components.
- **Identity/data:** Supabase Auth, Postgres, Storage, RLS; browser and cookie-aware server clients are separate from the server-only admin client.
- **Payments:** Paystack (NGN test mode) and Stripe (test mode), provider adapters, webhook routes, verification route, settlement and ledger services.
- **AI/email:** Gemini and Resend are server-side integrations configured by environment variables.
- **Deployment:** Next.js production build. Standard Vercel Next deployment; do not set a static export or `public` output directory.

## Request/data paths

### Authentication

1. Login/register client components call Supabase Auth through the browser client.
2. Auth callback exchanges the one-time code and redirects to `/auth/continue`.
3. Supabase middleware refreshes cookies/session and protects configured paths.
4. Shared auth context loads the user, profile, and roles; education details are optional and loaded separately.
5. `/auth/continue` sends the user to login, onboarding, suspended handling, or the real marketplace page based on session/profile state.
6. Server APIs/actions independently authorize each operation; the client redirect is not an authorization boundary.

The table `profile_education` is supplied by migration 0007. A missing relation must remain an explicit setup error, not be treated as absence of the authenticated user.

### Marketplace and commerce

- App Router pages load listing data through Supabase/client/server helpers.
- API routes validate request bodies, authenticate users, check profile completion/ownership/roles, then read/write Supabase.
- RLS constrains direct database access; service-role clients are reserved for server operations requiring privileged atomic workflows.
- Orders, bookings, deliveries, messages, offers, notifications, audit, and moderation use existing migrations/APIs. Do not duplicate these entities.

### Payment and wallet

1. Server checkout validates eligibility and amount, initializes provider checkout, stores a pending payment/reference.
2. Provider callback is for navigation only.
3. Verification route and signed webhook independently validate provider evidence and expected payment data.
4. Settlement is idempotent and writes order/subscription state and ledger entries.
5. Wallet balances are derived from ledger accounts/entries; there is no separate duplicate `wallets` balance table.
6. Withdrawal reservation/review uses atomic database functions and encrypted account detail storage; the implemented payout is simulated, not a bank transfer.

## Route inventory notes

The application has real home, auth, onboarding, marketplace/listing, seller-listing, and API routes. The prior route inventory found no generic `/dashboard`, `/admin`, `/services`, `/accommodation`, or `/assistant` page. Some payment/auth links have historically pointed into dashboard paths; verify each destination before release.

## Environment variable boundaries

See `.env.example` for names only. Public browser configuration may include `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and legacy public anon-key fallback. Server-only secrets include `SUPABASE_SECRET_KEY`/legacy service-role key, payment secret/webhook keys, `WITHDRAWAL_DETAILS_ENCRYPTION_KEY`, and `GEMINI_API_KEY`. Never expose secret values in client code or documentation.

## Database evolution

Migrations `0001`–`0007` define the current code's schema evolution. Migration 0007 adds institution/campus and education data, wallet ledger account types, payment kind, encrypted withdrawal fields, and atomic withdrawal functions. It is not applied by this documentation work. Inspect [database relations](./database-relations.md) and [security](./security.md) before an authorized migration review.

## Operational constraints

- RLS must remain enabled and policies must be exercised with anon/authenticated/service-role contexts.
- Environment names in Vercel must match the code and be configured separately by environment.
- Production readiness requires migration status, redirect URLs, webhook endpoints, seed data, and provider test round-trips to be verified.
- No additional package, external service, or static-export deployment configuration is required for the currently documented architecture.
