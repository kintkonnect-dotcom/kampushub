# KAMPUSHUB Product Requirements

## Product

**KAMPUSHUB — Everything Your Campus Needs** is a Nigerian tertiary-campus marketplace and community product. It connects campus buyers and sellers, service providers, accommodation agents, delivery partners, and institution staff through a shared account and campus-aware experience.

## Goals

1. Make registration, sign-in, onboarding, and post-login navigation reliable.
2. Provide a usable campus marketplace for discovering and managing listings.
3. Support safe communication, negotiation, orders, bookings, delivery, and verified NGN payments.
4. Provide campus identity, profile completion, moderation, and auditable administration.
5. Keep unimplemented or configuration-dependent features explicit; never simulate a real payment or payout.

## Primary audiences

- Students and staff buying products or booking services.
- Sellers, service providers, and accommodation agents managing offers.
- Delivery partners fulfilling campus orders.
- Moderators, institution staff, and KAMPUSHUB administrators.

## Product principles

- Browsing should remain available without profile completion; gated actions require an eligible, complete profile.
- A user may hold more than one supported role. `admin` is privileged and must never be granted through signup or an unverified email match.
- Payment state is established only by server-side provider verification or a verified webhook.
- All financial values use integer minor currency units: kobo for NGN.
- Preserve Supabase Auth, server-side authorization, RLS, data, and existing integrations.
- Ship complete user journeys before adding more UI-only screens.

## MVP scope and status

| Area | Current assessment |
|---|---|
| Auth and onboarding | **Partially working.** Auth pages and redirect/error handling were improved and local route smoke-tested. A signed-in end-to-end journey and live schema state remain unverified. |
| Marketplace | **Partially working.** Product discovery and seller listing management exist; the local marketplace had no listings. Complete order/purchase UI is absent. |
| Community and messaging | **Partially working.** Conversation/group discussion primitives exist. A feed with posts, comments, and reactions is not implemented. |
| Payments and wallet | **Partially working / blocked by configuration.** Server-side payment, webhook, ledger code, and a protected wallet UI exist. End-to-end gateway tests are absent; migration 0007 is unapplied in this workspace. |
| Admin and moderation | **Partially working.** Protected admin APIs exist; a complete admin console does not. No administrator account was assigned by this work. |
| Services and accommodation | **Partially working.** Schema and booking-related code exist; complete discovery and management journeys are missing. |
| AI | **Partially working / blocked by configuration.** API code exists, but no dedicated assistant page or verified live Gemini configuration was found. |
| Media/live video | **Missing.** Current storage supports listing images and private chat attachments; call records are metadata only. |

Use the detailed [feature catalogue](./feature-catalogue.md) as the current evidence-based checklist.

## MVP acceptance outcomes

- A new user can register, complete onboarding when required schema is available, and reach a real route without a redirect loop.
- A user can browse and search listings; authorized sellers can create and manage listings.
- Protected actions verify identity, role, profile completion, ownership, and applicable RLS on the server.
- Payment completion cannot be inferred from a browser redirect; duplicate provider events cannot duplicate settlement.
- NGN payment and withdrawal amounts are validated and recorded in kobo.
- Any simulated payout is labeled simulated and is never represented as a bank transfer.
- Empty states and configuration/schema failures are visible and actionable, not blank screens.

## Out of scope until separately approved

- Applying database migrations to any environment.
- Assigning `kreemjay@gmail.com` or any other account an administrator role.
- Activating live payment credentials, real bank payouts, or an unverified payment provider.
- Claiming production readiness based only on local build success.
- Introducing additional tables, roles, integrations, or routes that duplicate existing capabilities.

## Deployment prerequisites

Confirm the production Supabase schema includes all required reviewed migrations (especially 0007), Vercel environment variable names and values are configured securely, auth redirect allowlists include the deployed callback URL, and an authorized user validates the signed-in journey. See [tasks](./tasks.md) and [security](./security.md).
