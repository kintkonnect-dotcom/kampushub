# KAMPUSHUB Delivery Tasks

This is a prioritized implementation checklist, not evidence that a task is complete. Statuses use `working`, `partially working`, `UI only`, `missing`, and `blocked by configuration`; task state is explicitly marked separately.

## P0 — Release-critical auth and environment validation

- [x] Improve visible auth, onboarding, error, loading, and not-found experiences; route logged-out continuation to login and authenticated users according to profile completion. **Locally smoke-tested for visible pages and logged-out redirects only.**
- [x] Decouple core auth identity/roles from optional education data; surface missing schema safely rather than silently losing authenticated context.
- [ ] Confirm migration 0007 is reviewed and applied to the intended Supabase environment. **Not applied by this work; requires authorized operator approval.**
- [ ] Verify Vercel Supabase URL/public key and server secret variable names without disclosing values; verify callback URL and Supabase redirect allowlist.
- [ ] Test successful signup, email confirmation, login, reset, onboarding, and post-login routing with an authorized test account.
- [ ] Verify the actual production account role through authorized controls. No administrator assignment has been made.

## P1 — Complete marketplace commerce journey

- [x] Keep product discovery/search/filter and a seller listing create/manage surface on existing routes. Successful listing creation now stays on the seller page with confirmation instead of auto-navigating to the detail route.
- [ ] Validate listing creation/editing, image upload policies, ownership, moderation, and profile-completion gates against the deployed schema.
- [ ] Build/test buyer order history and fulfilment states using existing orders, delivery, notifications, and payment APIs; do not create duplicate tables/routes.
- [ ] Test booking creation and lifecycle, including nullable notification-recipient edge case and existing authorization.
- [ ] Confirm delivery PIN limits, expiry, authorization, and ledger release behavior with tests.

## P1 — Paystack NGN test payment

- [ ] Confirm Paystack test credentials and webhook secret are configured in the correct Vercel environment without printing values.
- [ ] Exercise initialize → provider checkout → server verification/webhook → idempotent settlement → user-visible result using a test transaction.
- [ ] Test invalid signature, wrong amount/currency/reference/metadata, duplicate event, failed payment, and browser redirect without verified payment.
- [ ] Ensure success/cancel URLs point to existing pages; the wallet return route now exists, but order and subscription callbacks still reference missing pages.
- [ ] Keep Stripe in sandbox/test mode and separately smoke-test its verify/webhook path if credentials and test fixtures are available.

## P2 — User journeys with incomplete or absent UI

- [x] Add a protected wallet page over existing APIs/ledger. It distinguishes pending verification, seller balances, and simulated payouts; profile-gated actions remain disabled as appropriate.
- [ ] After migration/configuration is approved, test wallet balance/history, Paystack/Stripe test top-up, server verification, and withdrawal review. Wallet debit for purchases remains unsupported.
- [ ] Add protected admin/moderation and institution management UI over existing APIs; preserve audit records and role checks.
- [ ] Complete services and accommodation discovery/management and booking pages; current links to nonexistent routes must stay removed until routes exist.
- [ ] Decide and scope a community feed (posts/comments/reactions) separately from existing group conversations.
- [ ] Add subscription management and enforce entitlements, or keep plans clearly described as seeded/planned rather than active benefits.
- [ ] Add a campus-assistant UI and verified Gemini diagnostics/rate limits before exposing broad use.

## P3 — Explicitly unimplemented media and platform extensions

- [ ] Decide whether product needs profile photos, covers, galleries, reels, stories, voice messages, or live streaming; inspect privacy and moderation requirements first.
- [ ] Select and approve media storage/streaming providers only after requirements, cost, data-region, retention, access-control, and abuse-review decisions.
- [ ] Do not interpret existing call-session metadata as audio/video transport.

## Release gate

- [x] `npm.cmd run typecheck`
- [x] `npm.cmd run lint` (five existing warnings; no errors)
- [x] `npm.cmd run build`
- [ ] Focused route and payment tests pass; automated tests exist for critical flows.
- [ ] Deployment schema/configuration and authorized-account smoke tests are recorded in [log](./log.md).
- [x] No secrets, production data changes, migrations, or role changes were made without explicit authorization.
