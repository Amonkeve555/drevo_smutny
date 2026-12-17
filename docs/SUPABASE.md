# Supabase login and fictional workspace storage

Assistant persistence update (2026-12-13): cloud code now uses `AssistantRepository` over the preceding repositories, with stable conversation turns and authenticated rule-based question/clear commands. Delivery/mail/assistant migrations remain local. See [current scope, rollout and limits](ASSISTANT_RECORDS.md); earlier runtime descriptions below record preceding slices.

Mail persistence update (2026-12-13): cloud code now uses `MailRepository`, extending the earlier repositories with messages, drafts, multiple optional accounts and explicit source-message FKs. The inbox filters by recipient address; providers are unrestricted labels. The delivery/mail migrations remain local until separately installed. See [current scope, rollout and limits](MAIL_RECORDS.md); earlier runtime descriptions below record preceding slices.

Delivery persistence update (2026-12-13): cloud code now uses `DeliveryRepository`, extending supply/core records with tenant-scoped plans/stops and exact manual distance. The new migration is local and must be installed before application rollout. Earlier route-in-JSON / `SupplyRepository` runtime descriptions below describe the preceding slice. See [delivery records and limits](DELIVERY_RECORDS.md).

Current extension: [products, suppliers and purchase persistence](SUPPLY_RECORDS.md) adds the supply repository and tables; earlier snapshot and repository descriptions below document the previous slices.

Record update (2026-12-13): quotations, lines, sealed revisions and orders have a new normalized repository and migration. Other modules retain JSON compatibility; older snapshot-only descriptions below are historical. See [current record architecture and rollout](BUSINESS_RECORDS.md). Vercel protection now applies only to previews, per explicit user instruction; production uses application login.

Implemented 2026-12-12. This is a demo persistence foundation, not clearance for real business records or live integrations.

## Scope

Production uses Supabase email/password login and a private, server-provisioned fictional workspace per account. Administrators create accounts. Public signup remains disabled. See [shared workspace access](TEAM_ACCESS.md) for membership, invitations and company switching. The interface remains Czech and uses the existing indigo/graphite design. Vercel platform sign-in protection remains separate from application login.

The selected project is `iqhuazzpyooqiyoqecbo` in AIBiz, Ireland (`eu-west-1`). Its existing region was retained at the user's request; no additional project or paid plan was provisioned. Migration `supabase/migrations/20261212195436_business_hub_demo_workspaces.sql` creates only Business Hub tables and functions.

## Configuration

Use these **server-only** environment variables:

```dotenv
BUSINESS_HUB_STORAGE_MODE=supabase
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
BUSINESS_HUB_AI_DEMO_ENABLED=false
```

No service-role key is required. Never add one. The publishable key is intentionally kept server-side as well. `.env.local` and `.vercel/` remain ignored. With `BUSINESS_HUB_STORAGE_MODE=local` or unset, the original browser-local demo is available without an account. Missing configuration in Supabase mode fails closed; it never falls back to local data.

Vercel production receives the Supabase configuration. Preview deployments stay in local fictional demo mode until a separate staging database is configured; they do not inherit production database credentials. Do not equate this with a completed test/live database pipeline.

## First account

1. In the [Supabase authentication users screen](https://supabase.com/dashboard/project/iqhuazzpyooqiyoqecbo/auth/users), choose **Add user → Create new user**.
2. Enter your login email and a strong password privately in Supabase. Confirm the email through the administrator's create-user option. Do not paste credentials into chat or source files.
3. Open the hosted app's `/login` page and sign in. The first authenticated load provisions a fresh fictional workspace. Existing localStorage is never imported.
4. Verify a fictional reply edit, reload, second-device login and logout. Accounts created independently receive separate workspaces; collaboration/invites are a later slice.

Administrator-created accounts avoid requiring an SMTP provider or confirmation redirect setup for this first slice. Invitation emails remain outside this flow. Do not disable email confirmation or deploy a shared password to simplify onboarding.

## Password recovery

In cloud mode, **Zapomenuté heslo** leads from `/login` to `/auth/password`. Supabase Auth allows the following exact production redirect URLs. Keep the two previous hosts available for links and browser-bound recovery sessions started there.

- https://untangle-team.vercel.app/auth/recovery
- https://business-hub-weld.vercel.app/auth/recovery
- https://business-hub-aib-iz.vercel.app/auth/recovery

Keep the default Supabase recovery template with its confirmation link. The [built-in sender](https://supabase.com/docs/guides/auth/auth-smtp) restricts delivery to organization team addresses and has low rate limits. Configure a verified custom SMTP sender before extending recovery to other recipients. Do not grant project access for mail delivery.

The request and password update share the bounded, same-origin POST checks used for login. Open the newest email in the requesting browser. A verifier cookie is scoped to /auth for up to an hour. The callback moves the short-lived code to a separate HTTP-only cookie and redirects to a clean page. Submit the password within five minutes of opening the link. A normal login cookie cannot authorize the recovery flow. The isolated SDK client exchanges the code only on password submission, updates the password and signs out the temporary recovery session. No business records are fetched. Check the PKCE storage contract with tests/cloud/recovery.spec.ts on SDK upgrades. A live mailbox acceptance check remains separate from automated tests.

## Session and authorization boundaries

The app uses `@supabase/ssr` exclusively on the server. Sessions are stored in HTTP-only, SameSite=Lax cookies, Secure in production. No refresh/access tokens are written to localStorage or exposed through client configuration. The Next.js proxy refreshes sessions; API handlers and the bridge additionally verify the user themselves. Hot paths (proxy, page identity, workspace read/save and every business command) use `verifiedUser()` (`getClaims()`), which checks the access-token signature locally against the project's cached public keys instead of calling Supabase Auth each time; a session revoked elsewhere therefore stays usable until its token expires (1 hour), the same window PostgREST/RLS already allows. With a legacy shared-secret signing key the library falls back to `getUser()`. Team, access-review, audit, action and document routes still call `getUser()`. Never trust a client session object or a client-supplied tenant ID. Personalized responses use private/no-store caching.

Cookie-authenticated mutations require the same browser origin, validated bodies and bounded payloads. Supabase Auth supplies login throttling; application-wide durable abuse controls and MFA policy remain future work. API failures never include credentials or provider error objects. A canonical localhost redirect defect discovered in tests was corrected by retaining the validated browser origin after login/logout.

## Database boundaries

- `bh_tenants`: one fictional workspace per creator, unique creator ID.
- `bh_memberships`: explicit tenant/user/role association. Direct client writes are revoked.
- `bh_demo_snapshots`: one validated snapshot and monotonically increasing revision per tenant.
- RLS scopes table reads to current membership; anonymous table access is denied.
- `get_demo_workspace()` bootstraps only fresh accounts using fixed fictional fixtures. It does not recreate revoked memberships.
- `save_demo_workspace()` derives the workspace and role from `auth.uid()`, locks membership against concurrent revocation and performs an atomic revision comparison. A stale save returns no revision and becomes HTTP 409. Viewers cannot write. There is no client tenant selector or arbitrary tenant parameter.

The two RPC functions intentionally use SECURITY DEFINER with an empty search path, fully qualified table names, explicit identity/membership/role checks and restricted execute grants. Supabase's security advisor warns that authenticated users can execute them; this is intentional and covered by denial tests. Anonymous execute permission is revoked. These functions are not a general privileged SQL interface.

The snapshot format retains positional relationships solely for compatibility with the prototype bridge. This is temporary migration debt, not the normalized business schema. Approval flags remain simulations, not authoritative external approvals. Before real records or integrations, replace snapshots with typed commands, normalized tenant-aware domain tables, immutable quote revisions, durable approvals/audit/outbox, and recovery controls.

## Client behavior and bridge

Cloud mode keeps its snapshot only in session memory and serializes writes against the confirmed revision. Conflicts or uncertain network outcomes stop further writes and require a reload; writes are not blindly retried. A failed inbox edit remains visible and blocks approval/handoff. A new browser session fetches from the database, never from another user's browser cache.

The standalone HTML and served cloud bridge are retired after React-only workflow verification. React alone uses the authenticated versioned snapshot and command endpoints. Existing snapshots, memberships and login are unchanged; no browser snapshot is imported. Full normalized workflow concurrency and approved-action invariants remain planned. See [retirement evidence](PROTOTYPE_RETIREMENT.md).

## Verification

`npm test` includes an embedded PostgreSQL test using the real migration: two-tenant read denial, anonymous access denial, direct write denial, viewer write denial, revoked-member denial, idempotent provisioning and stale revision rejection. Cloud-store tests cover serialized edits and no retry after conflicts. A rollback-only test in hosted Supabase also verified cross-tenant read denial and stale-save rejection; fictional test users and snapshots were rolled back.

`npm run test:cloud` runs against an isolated fake Supabase Auth/Data API, with no email or paid AI calls. It checks login failures/success, cookie flags, origin rejection, persistence across separate browser contexts, the cloud prototype handoff, reload, logout, failed-save retention, mobile overflow and Axe accessibility. For the production runtime, first build and then run `PLAYWRIGHT_PRODUCTION=1 npm run test:cloud`. This validates our integration contract; it does not prove a real user's hosted password login.

The standard 41-test production workflow and visual suite remains in local demo mode. Original and polished references are preserved. A real user's first hosted login remains a human acceptance check; do not claim it was tested using fictional auth provider mocks.

## Landing and logout update (2026-12-12)

The user reported that real-account login succeeded. Signed-out production visitors now see the Czech landing page at `/`, with links to `/login`; authenticated visitors keep the dashboard at `/`. `/welcome` is an explicit landing route for signed-in users and local-demo review. Other workspace pages and APIs remain authenticated. The public landing contains only authored fictional previews and does not load a business snapshot. Vercel's platform access gate remains enabled; this change does not make the deployment publicly accessible on the internet.

The workspace top bar has an account disclosure displaying only the verified current account's email, with logout available on desktop/mobile. Escape restores focus and outside clicks close the disclosure. Logout waits for queued React saves; an actual failed save offers an explicit discard-and-logout action. Successful logout clears the app session and returns to a signed-out landing; protected APIs deny subsequent access. No provider or tenant permissions changed.
