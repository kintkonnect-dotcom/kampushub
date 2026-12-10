# KAMPUSHUB UI and Interaction Design

## Design intent

Present a trustworthy, welcoming Nigerian campus product with a consistent KAMPUSHUB identity. Favor clarity and completed journeys over decorative complexity. The landing page was already considered functional and should not receive unrelated redesign.

## Current UI baseline

- Next.js App Router with Tailwind and reusable shadcn-style controls.
- Root typography uses Plus Jakarta Sans.
- Home and marketplace have existing branded layouts; auth pages were restyled with a shared auth layout.
- Local smoke checks showed visible `/`, `/register`, `/login`, and `/marketplace`; the local marketplace empty state was visible. These checks do not establish authenticated behavior.
- `dashboard-shell.tsx` is a reusable layout component, not evidence that a `/dashboard` route exists.

## Visual system requirements

- Use the existing palette, type scale, spacing, radii, and shared components where possible; inspect source before introducing tokens or dependencies.
- Use a clear content hierarchy: page title, brief context, primary action, then supporting content.
- Keep layouts fluid and mobile-first. At narrow widths, forms and cards become single-column; navigation remains usable without horizontal overflow.
- Use readable body sizes, accessible contrast, visible focus rings, and non-color status labels.
- Keep primary actions visually distinct; destructive/moderation actions require explicit confirmation and clear consequences.
- Use consistent skeleton/loading, empty, error, and success states. Never render an empty shell to hide a failure.

## Auth and onboarding

- Login and registration must remain branded, responsive, and visibly functional, with labels, validation, pending state, and readable errors.
- Password visibility controls should expose their state to assistive technology.
- Explain that institution and academic details are collected during onboarding if not collected during signup.
- Onboarding must explain when required schema or institution reference data is unavailable; do not show a nonfunctional form.
- Auth callback and continuation routes should navigate directly to an existing route, not a blank dashboard.

## Marketplace

- Search and filters should be prominent and usable on mobile.
- Listing cards should clearly show title, price in NGN, condition/category, seller/campus context when available, and safe image fallbacks.
- Empty results should explain how to broaden search or clear filters.
- Seller management should separate draft/active/paused states and show only actions the current seller may perform.
- Do not link users to routes that do not exist. Current verified route inventory has no `/services`, `/accommodation`, `/assistant`, `/admin`, or generic `/dashboard` page; `/dashboard/listings` and `/dashboard/wallet` are real routes.

## Authenticated navigation

- Navigation must be derived from existing routes and supported roles. Hide dead links rather than linking to blank or missing pages.
- Keep buyer browsing distinct from seller tools without implying unsupported dashboards.
- Admin-only tools must not be presented as accessible merely because a link is hidden; server authorization remains authoritative.

## Content, errors, and localization

- Use plain language and NGN formatting; keep financial actions explicit about pending/verified/simulated state.
- User-facing errors should be actionable and must not expose SQL, stack traces, keys, or sensitive provider payloads.
- Use labels and helper text rather than placeholder-only forms.
- Respect reduced-motion preferences and avoid motion as the sole status signal.

## UI work not yet implemented

- Complete order history/fulfilment, wallet, admin, services, accommodation, community feed, and assistant pages.
- Profile photo/cover/gallery management; current migration policies cover listing images and chat attachments, not a complete profile-media system.
- No UI should claim live video, voice calls, automatic payout, or a functioning subscription entitlement unless its full backing journey exists.
