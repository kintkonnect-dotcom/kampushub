# KAMPUSHUB Database Relations and Migration Notes

## Migration inventory

| Migration | Purpose evidenced in source |
|---|---|
| `0001_initial_schema.sql` | Profiles, roles, institutions, products/services/properties, conversations/offers/messages, orders/bookings/deliveries, payments, ledger, subscriptions, withdrawals, notifications, moderation and audit tables. |
| `0002_rls_and_functions.sql` | Row-level policies and database helper/business functions. |
| `0003_reference_data_and_storage.sql` | Platform defaults, subscription/category/institution seed data, public listing image bucket and policies. |
| `0004_group_messaging_files_calls.sql` | Group discussions, private chat attachments, and call-session/member metadata. |
| `0005_live_discussion_and_product_ads.sql` | Discussion/live-ad related schema noted in repository audit; not equivalent to a social feed or video transport. |
| `0006_function_privilege_hardening.sql` | Function search-path and execute-grant hardening. |
| `0007_wallet_withdrawal_profile_completion.sql` | Institution type/campus, education relation, wallet ledger/payment extensions, encrypted/idempotent withdrawals and atomic review functions. |

Migrations were inspected read-only for this documentation; none were applied. Confirm the remote migration history with an authorized operator.

## Main entity relationships

### Identity and institution

- `auth.users` **1:1** `profiles` (`profiles.id` references auth user).
- `profiles` **1:N** `user_roles`.
- `profiles` **0:1** `profile_education` (added in migration 0007).
- `universities` **1:N** profiles, products, services, and properties (nullable references where schema permits).
- `universities` **1:N** verification requests; requests may reference reviewing profile.
- Institution name/campus uniqueness changes in migration 0007 from unique `name` to unique `(name, campus_name)`.

### Marketplace and communication

- `categories` **1:N** products and services.
- `profiles` **1:N** products (seller), services (provider), and properties (agent).
- Products/services/properties **1:N** corresponding image records.
- `conversations` **N:M** profiles through `conversation_participants`.
- Conversations **1:N** messages and offers; offers reference proposer/recipient profiles and may reference a parent offer.
- Migration 0004 adds group creator, participant roles, attachment metadata, and call session/member records.
- Existing conversation metadata does not imply a feed/post/comment/reaction schema.

### Commerce and fulfilment

- `orders` reference buyer, seller, product, optional accepted offer; `order_items` reference orders and products.
- `bookings` reference requester/provider plus optional service/property/offer.
- `deliveries` are **0:1** per order and may reference a delivery partner.
- `reviews` may reference an order or booking and reference reviewer/target profiles.
- Notifications reference a recipient profile.

### Payments and accounting

- `payments` reference a user and optional order or subscription; `provider_reference` is unique.
- `payment_events` are unique by provider plus provider event ID.
- `ledger_accounts` represent owner/type/currency accounts; balance is derived from `ledger_entries`.
- A ledger entry posts a positive integer kobo amount between distinct debit/credit accounts and has a unique idempotency key.
- No separate duplicate `wallets` balance table is defined.
- `withdrawal_requests` reference seller/reviewer; `payout_records` are unique per withdrawal and carry provider/reference/simulated status.
- `reports`, `audit_logs`, and `platform_settings` provide moderation/configuration history.

## RLS and privileged operations

- Migrations enable RLS and define ownership/participant/admin policies for protected data and storage.
- Migration 0006 revokes direct execution of server-only ledger functions from public/anon/authenticated and grants service-role execution.
- Migration 0007 adds owner/admin policies for `profile_education`; withdrawal atomic/review functions are restricted to `service_role`.
- Verify effective policies and grants against the deployed migration state before relying on them.

## Migration 0007 review before approval

- It adds institution category/campus fields, with defaults, and creates `profile_education`.
- It **drops and replaces constraints** on `universities`, `payments`, and `ledger_accounts`; this does not delete rows but changes accepted values/uniqueness. Audit existing duplicates and application assumptions first.
- It creates encrypted account fields and an idempotency index for withdrawals.
- It defines `SECURITY DEFINER` functions with a fixed search path and service-role-only grants; review owner and execution privileges on the target database.
- Code and UI depend on this migration; absence should be surfaced clearly. Do not apply it automatically.

## Not represented in the current schema

No dedicated social feed posts/comments/reactions, referral/points system, profile media gallery model, real streaming transport records, or bank payout-provider integration was found. These require explicit product/schema design and migration review before implementation.
