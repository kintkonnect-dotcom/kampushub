# KAMPUSHUB Roles and Permissions

## Roles currently supported

The TypeScript `UserRole` union and baseline `user_roles.role` check support:

| Role | Intended responsibility | Current evidence |
|---|---|---|
| `buyer` | Browse, communicate, purchase | Supported role and marketplace/auth model. |
| `seller` | Manage product listings and receive seller proceeds | Supported role; seller listing route/API exists. |
| `service_provider` | Offer services and receive booking requests | Supported role/schema; complete service UI is absent. |
| `accommodation_agent` | Manage properties and inspection bookings | Supported role/schema; complete accommodation UI is absent. |
| `delivery_partner` | Fulfil eligible campus deliveries | Supported role/schema; complete delivery UI is absent. |
| `university_staff` | Institution-related participation/moderation | Supported role; detailed institution-manager permissions are not fully represented. |
| `admin` | Platform-wide moderation and administration | Protected server API uses administrator checks; no complete admin console or authorized account assignment is confirmed. |

Users may have multiple role rows, so the data model can represent buyer plus seller/provider roles. A complete role-switcher experience is not confirmed.

## Authorization rules

- Authenticate through Supabase Auth; derive actor identity server-side.
- Authorize every mutation on the server and through RLS/database policy where applicable.
- Enforce ownership independently of navigation visibility.
- Admin routes call server-side admin authorization; never treat a hidden link or client role as proof.
- Privileged role changes require an authorized, audited administrative procedure. Public signup cannot self-assign `admin`.
- The request to designate `kreemjay@gmail.com` as the test admin has not been executed. No database or role write was made.

## Institution support

Migration 0007 defines institution categories:

- `university`
- `polytechnic`
- `college_of_education`
- `college_of_health_technology`
- `other`

Institution name/campus, city/state/domain, department/faculty, course/programme, and study level are represented by existing schema/API design. The education relation and campus schema depend on migration 0007; deployed availability is unknown.

## Permissions matrix (intended; verify deployed RLS)

| Capability | Anonymous | Signed-in user | Resource owner/eligible role | Admin |
|---|---:|---:|---:|---:|
| Browse public marketplace | Yes | Yes | Yes | Yes |
| Create/manage own listing | No | Only if eligible and complete | Yes | By explicit admin path |
| View/edit own profile/education | No | Yes | Yes | Review access as authorized |
| View private conversation/attachment | No | Conversation participant | Yes | Only documented support/moderation need |
| Create booking/order/payment | No | Only if eligible and complete | As buyer/requester | Exempt from profile-completion gate; normal audit/authorization still applies |
| Request withdrawal | No | Eligible seller with available funds and complete profile | Yes | Review, not self-approve |
| Moderate user/report/institution | No | No | No | Yes, server-verified and audited |
| Grant/revoke admin role | No | No | No | Restricted, separately authorized, audited procedure |

The matrix is a policy target; verify exact RLS and route behavior before treating every row as deployed.

## Future role expansion

Any new roles (for example dedicated moderator, institution manager, or campus ambassador) require a coordinated migration/schema/type/validation/RLS/API/UI change and a migration review. Do not expand role unions or weaken checks as a shortcut.
