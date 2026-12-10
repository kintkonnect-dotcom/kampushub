# KAMPUSHUB Feature Catalogue

Statuses describe repository evidence, not a promise of production availability:

- **working** — a coherent implementation is present and the relevant behavior has been verified.
- **partially working** — some code/UI exists, but a material journey, test, or dependency is missing.
- **UI only** — visible interface without confirmed working backend behavior.
- **missing** — no implementation was found.
- **blocked by configuration** — implementation depends on an unverified environment, deployment, or migration.

| Feature | Status | Evidence and limits |
|---|---|---|
| Registration and login | partially working | Supabase Auth forms and shared auth client exist; local pages rendered. No successful live signup/login was tested. |
| Auth callback/session refresh | partially working | Callback exchanges the auth code; middleware refreshes session. Production allowlist/cookie behavior is unverified. |
| Auth continuation | partially working | Routes to login, onboarding, marketplace, or suspended handling. Logged-out local redirect tested; authenticated path not tested against a live profile. |
| Password reset | partially working | Reset request and reset page exist; email delivery and token round-trip are unverified. |
| Institution/profile onboarding | blocked by configuration | Onboarding and completion checks exist; `profile_education` and institution/campus schema require migration 0007 and reference data. |
| Institution types/campuses | partially working | Migration 0007 and admin institution API define categories/campus fields; migration and admin UI are not confirmed deployed. |
| Verification requests | partially working | Schema/API and admin review actions exist; end-user/admin complete UI and live tests are not confirmed. |
| Product marketplace browsing | partially working | Marketplace search/filter/page exists; local data was empty. Production listing data and full purchase journey are unverified. |
| Seller listing management | partially working | Protected seller management page and listing API exist; image upload and deployed RLS/schema need verification. |
| Product categories | partially working | Categories and seed data are in migration 0003; remote seed state is unknown. |
| Services | partially working | Service schema/category/booking primitives exist; complete route/UI journey is missing. |
| Accommodation | partially working | Property schema and inspection booking primitives exist; complete route/UI journey is missing. |
| Seller profiles | partially working | Profile data and seller detail route exist; a complete configurable seller storefront is not confirmed. |
| Campus community feed | missing | No feed/posts/comments/reactions implementation was found. |
| Group discussions | partially working | Conversation/group schema and API primitives exist; production behavior and a complete community experience are not validated. |
| Messaging and offers | partially working | Conversation/message/offer APIs and related data model exist; signed-in real-time end-to-end tests are absent. |
| Chat file sharing | partially working | Private bucket and membership policies are defined in migration 0004; uploads and production storage policies are unverified. |
| Orders | partially working | Order schema/API and payment integration exist; customer-facing order history/fulfilment pages are absent. |
| Bookings | partially working | Booking API/schema exists, including a null-recipient guard; service/property user journey is incomplete. |
| Delivery PIN | partially working | Delivery schema/API logic exists; complete UI and end-to-end delivery test are absent. |
| Notifications | partially working | Notification table and APIs/actions exist; complete notification center and production behavior are unverified. |
| Admin/moderation | partially working | Protected admin API supports verification, suspension, reports, withdrawal review, institution and commission actions; no complete admin console exists. |
| Audit logging | partially working | Audit table and write helpers are used in sensitive flows; coverage and deployed retention/access policies need review. |
| Wallet balance/top-up/ledger | blocked by configuration | Protected wallet UI and APIs use idempotent postings; migration 0007 is unapplied and no authenticated end-to-end test exists. |
| Wallet-funded orders/bookings | missing | No confirmed wallet debit flow for purchases or bookings. |
| Withdrawal request/review | blocked by configuration | User request/history UI, atomic reserve, encrypted details, admin approval/rejection and simulated payout code exist; depends on migration 0007 and encryption config. |
| Real bank payout | missing | No actual payout provider/integration. Existing payout result is explicitly simulated. |
| Paystack NGN checkout | partially working | Test-mode initialization, server verification, signed webhook, NGN/kobo settlement, and refund provider support exist; no live test transaction performed. |
| Stripe Sandbox | partially working | Test-only checkout, verification/webhook and provider refund support exist; no test transaction performed. |
| Subscription plans/checkout | partially working | Plan schema/seed and payment primitives exist; no confirmed plan-management UI or complete entitlement enforcement. Current seeded IDs are `free`, `seller_pro`, and `business_pro`. |
| AI listing helper/campus assistant | blocked by configuration | API code and server-only Gemini variable exist; no dedicated assistant page or verified configured request was tested. |
| AI request safeguards | partially working | Must review route error/fallback behavior and add/verify abuse controls before public launch; no app-level rate limit or App Check was found in the source search. |
| Profile images/gallery | missing | No complete profile media upload flow or policy was found. |
| Reels/stories/live streaming | missing | No media transport/provider exists. Listing images and call-session metadata are not streaming. |
| Automated test suite | missing | `npm.cmd test` returns success with zero tests. |
| Production readiness | blocked by configuration | Deployed migration state, Vercel env values, auth allowlists, seed data, authorized-account flows, and payments remain unverified. |
