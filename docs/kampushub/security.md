# KAMPUSHUB Security and Privacy

## Security boundaries

- Supabase Auth establishes identity; server-side code must independently authorize every protected action.
- RLS is part of the application boundary, not optional defense in depth. Do not disable it to make a route work.
- Public Supabase publishable/anon keys are intended for browser initialization under RLS. Secret/service-role keys must remain server-only.
- Provider secret keys, webhook secrets, Gemini key, and payout encryption key are server-only.
- Financial and moderation state changes require audit trails, ownership checks, and database constraints/atomic functions where applicable.

## Required controls

### Identity, roles, and profile data

- Resolve the signed-in user from Supabase server cookies, not request-supplied IDs.
- Never accept `admin` or privileged roles from registration metadata or a browser request.
- Keep profile education and verification details private; expose only fields required by a particular flow.
- Apply profile-completion rules on the server for actions, not merely by hiding UI.
- Return safe errors without stack traces, SQL details, keys, tokens, or provider payloads.

### Payments and ledger

- Accept only test credentials for Paystack/Stripe in the current release scope.
- Validate signed webhooks with constant-time signature comparison or the provider's verified SDK.
- Verify payment status, provider reference, expected amount, currency, owner, and metadata before settlement.
- Use idempotency keys and unique provider event/reference constraints; process retries safely.
- Persist NGN as integer kobo. Never trust a browser return URL to credit an account.
- Do not implement or claim real bank payout without provider integration and independently verified payout status.

### Withdrawal data

- The withdrawal design stores account details encrypted and masked; plaintext access is restricted to authorized server-side administration and audited.
- Configure a strong 32-byte encryption key in the server environment and plan for rotation/recovery before accepting real data.
- Existing simulated payout behavior must remain visibly labeled and cannot be represented as a transfer.
- Review admin endpoint error handling, audit-write failures, and rate limiting before production use.

### Storage

- Listing images are public-read by design; uploads are scoped by the authenticated user's storage path and file type/size policy.
- Chat attachments use a private bucket with conversation-participant policies.
- Never place private identity, payout, or verification documents in a public listing bucket.
- Profile image/cover/gallery upload policies are not confirmed; do not assume the listing bucket is appropriate.

### Logging and abuse prevention

- Log identifiers and safe error codes, not secrets, passwords, auth tokens, full payout account numbers, or complete sensitive webhook payloads.
- Add and verify rate limits/abuse controls for signup, AI requests, verification, payments, and report creation before broad public launch.
- A source search did not find application-level rate limiting or Firebase App Check; no such protection should be claimed.
- Use least privilege for database functions; migration 0006 hardens function execution grants. Recheck effective grants and RLS in each deployed database.

## Migration review risks

- Migration 0007 drops/replaces constraints on `universities` and extends existing payment/ledger constraints. It does not delete table rows, but changes the uniqueness rule from institution name to name plus campus. Review duplicates and application assumptions before applying.
- Migration 0007 creates `SECURITY DEFINER` withdrawal functions and grants execution to `service_role`; review ownership, search path, grants, and transactional behavior against the target Supabase version before approval.
- Do not run migrations from application startup or apply them automatically.

## Open security checks

- Verify actual Vercel/Supabase environment values without printing them.
- Verify RLS is enabled and policies/functions match all migrations that the code expects.
- Test unauthorized role escalation, cross-user access, listing ownership, conversation membership, duplicate payment events, and withdrawal races.
- Confirm Supabase Auth email redirect allowlist and production callback origin.
- Establish retention, privacy notice, data deletion, incident response, and encryption-key rotation policies.
