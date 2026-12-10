# KAMPUSHUB Software Requirements

## System context

KAMPUSHUB is a Next.js App Router application using TypeScript, Supabase Auth/Postgres/Storage/RLS, Paystack for NGN test payments, Stripe in test mode, and a server-side Gemini integration. The repository contains API routes, server actions, client components, and ordered SQL migrations. See [architecture](./architecture.md).

## Functional requirements

### Identity and profile

- Register and sign users in through Supabase Auth; preserve session refresh and secure callback handling.
- Collect a user's full name, institution and campus, department/faculty, course/programme, study level, and applicable verification details.
- Support University, Polytechnic, College of Education, College of Health Technology, and Other tertiary institution categories.
- Keep identity and role loading independent from optional education data so a missing optional relation does not silently erase the authenticated context.
- Report missing schema/configuration safely; do not bypass RLS or fabricate profile data.
- Browsing is not blocked by incomplete profiles. Listing, selling, booking, transactions, and withdrawals require server-side profile completion checks; admins receive the documented exception.

### Marketplace and services

- Discover products by search, category, campus, and applicable filters; show useful loading, empty, and error states.
- Allow an authorized seller to create, edit, pause, and manage only their own listings.
- Preserve listing ownership, positive integer-kobo prices, valid categories/statuses, and image storage policies.
- Support service and property records and bookings only through existing validated routes/schema. Do not add a competing implementation.

### Communication and community

- Enforce conversation membership for messages, offers, and private attachments.
- Support group discussion primitives and system-recorded call session metadata where currently implemented.
- Do not describe the current system as having a social feed, reactions, real-time media calls, or live streaming; those capabilities are not established by the code.

### Commerce and payment

- Validate order, booking, subscription, and wallet amounts on the server in integer minor units.
- Initialize checkout server-side; persist provider references and expected amount/currency/owner/metadata.
- Confirm payment only through server-side provider verification or signature-validated webhooks.
- Make settlement idempotent and verify reference, status, amount, currency, and expected metadata before ledger/order state changes.
- Keep Stripe and Paystack in test mode unless a separate, explicit release approval changes that policy.
- Support wallet deposit/ledger APIs and UI only when required schema and encryption/configuration prerequisites are deployed.
- Do not claim wallet debits fund orders/bookings or that a payout is real unless implemented and tested.

### Administration and audit

- Require server-verified administrator authorization on admin APIs.
- Log sensitive state changes and sensitive data access.
- Maintain review history for verification, moderation, withdrawals, and institution changes.
- Do not bootstrap or promote an administrator from a public signup flow or email string.

## Non-functional requirements

- **Security:** Supabase RLS remains enabled; secrets are server-only; service-role operations are narrowly scoped.
- **Reliability:** Errors are surfaced with safe messages; no blank-component fallback or success-shaped failure.
- **Accessibility:** Keyboard-operable controls, associated labels, visible focus, sufficient contrast, and responsive layouts.
- **Performance:** Prefer server-rendered data where appropriate; avoid loading large media or dependencies for absent features.
- **Data integrity:** Database constraints, idempotency keys, ownership checks, and transactional functions protect critical writes.
- **Privacy:** Do not log passwords, tokens, full payout account numbers, or secret configuration values.

## Acceptance tests

1. Logged-out `/auth/continue` sends the user to `/login`; a complete authenticated profile reaches `/marketplace`; an incomplete one reaches `/onboarding`; no path loops.
2. Auth pages render useful forms and readable validation/errors. The most recent local smoke check verified visible login and registration pages, not successful real authentication.
3. A missing `profile_education` table is reported as a setup/configuration issue and does not masquerade as an unauthenticated user.
4. A payment redirect alone never marks an order, subscription, or wallet top-up paid.
5. Duplicate webhook delivery cannot create duplicate credits or settlement.
6. Non-admin users cannot access admin operations, other users' private data, or another seller's listing-management actions.
7. Typecheck, lint, production build, and the relevant route/payment tests pass before release. Current commands and their last recorded results are in [log](./log.md).

## Known gaps

- Signed-in auth, signup email delivery, wallet actions, real provider callbacks, and payments have not been end-to-end tested with production-like credentials.
- There are no automated test cases currently reported by `npm.cmd test` (the runner exits successfully with zero tests).
- Migration state in the deployed Supabase project and actual Vercel environment values are unknown.
- Admin, full order, service/property, feed, subscription, and AI user interfaces are incomplete or absent. Wallet UI is present but schema/configuration and end-to-end validation remain blocked.
