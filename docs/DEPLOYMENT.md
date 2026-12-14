# Business Hub — Cloud deployment plan

## Current releases — 2026-12-14

The user authorized the durable simulation-processing release. Migration `20261214142114_outbox_processing.sql` is installed in the existing Supabase project before application publication. Exclusive timed claims, bounded delayed retries and explicit reconciliation remain request-driven simulations with no live sender or scheduled worker. Older direct simulation execution is retired; recovery must preserve job/attempt/receipt/audit rows and use a processing-compatible release or forward fix. See [processing scope and recovery](OUTBOX_PROCESSING.md).

The user explicitly authorized publishing the completed delivery/inbox/assistant slice, continuing implementation and publishing a second release. Commit `71bc463` is deployed READY as `dpl_5rKkg5hSjp4Azu8jSanXk1vYv3Vq` at [the production application](https://business-hub-aib-iz.vercel.app). Delivery/mail/assistant migrations were installed before its application rollout and local filenames aligned to hosted versions. Anonymous checks confirmed landing/login 200, inbox redirect to login and workspace/assistant API 401. Preview Vercel Authentication and Supabase application authorization are retained.

The second release adds the v0.11 workspace-save audit foundation; its additive schema is installed before application publication. See [audit behavior and limits](WORKSPACE_AUDIT.md). Rollback of the audit UI can use `71bc463` while retaining the audit trigger/schema; do not remove logs. Once tenants have converted to assistant records, older pre-assistant writers must not be used for rollback. Recovery from older persistence cutovers requires a compatible forward fix.

No hosted account was bulk converted/reset, no real business record/provider connection/message/order was used as a deployment test, and no new project, paid plan or environment credential was provisioned. Hosted schema/permission checks and anonymous HTTP checks are separate from human signed-in acceptance. Automated signed-in workflows use fake Supabase Auth/Data APIs backed by actual SQL. Earlier sections below are historical planning records; they do not override these releases.

Access update (2026-12-13): the user authorized removing the extra Vercel Authentication gate from production. The project is set to `preview` protection; production app authentication remains enforced by Supabase. Unauthenticated production landing/login access and protected page/API denial were verified without bypass tokens.

Retirement update (2026-12-13): the HTML and `/prototype` runtime are removed after React-only workflow verification. Any earlier bridge/original capture instructions below describe historical migration behavior. See [current retirement scope and recovery](PROTOTYPE_RETIREMENT.md) and [active regression policy](BASELINE.md).

Current update: the user authorized GitHub publication, Vercel deployment and the Supabase fictional-data login/storage slice. The demo is hosted at https://business-hub-aib-iz.vercel.app. See [Supabase status](SUPABASE.md) for current implementation; the plan below remains historical guidance for future production gates.

Prepared 2026-12-12. This is a deployment proposal, not authorization to create paid resources, publish the repository, deploy a site, or connect production credentials. The app still uses fictional browser-local data. Database persistence, authentication and tenant isolation are not implemented.

## Recommendation

Use **Vercel for the Next.js application and Supabase for managed PostgreSQL, authentication and private document storage**. This follows the existing stack and avoids maintaining servers for the initial pilot. Vercel supports Git-based deployments and separate deployment environments; Supabase combines the persistence/auth/storage capabilities the roadmap needs. [Vercel environments](https://vercel.com/docs/deployments/environments), [Supabase platform](https://supabase.com/pricing).

Deploy the fictional-data demo first **without a database**. Add Supabase during v0.10–v0.11, with tenant-aware schema and permissions from the beginning. Do not treat deployed localStorage as shared or durable business persistence: different browsers/devices remain independent.

## Options

| Option             | Fit for Business Hub                                                               | Tradeoff / decision                                                                                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel + Supabase  | Recommended: straightforward Next.js deployment plus managed database/auth/storage | Two accounts and separate usage budgets; keep interfaces portable                                                                                                      |
| Railway + Supabase | Alternative if conventional Node services and workers become central               | More runtime/capacity ownership; usage-based pricing needs monitoring. [Railway pricing](https://railway.com/pricing)                                                  |
| Render + Supabase  | Alternative for a conventional web service and continuous worker                   | Separate web/worker services to operate. Render explicitly supports continuously running queue consumers. [Render workers](https://render.com/docs/background-workers) |
| Self-managed VPS   | Consider only when operations ownership is available                               | We would own patching, backups, scaling, incident response and deployment reliability; not the simplest start                                                          |

Do not add another platform merely for hypothetical future requirements. Validate email sync, IMAP connections and queue workload before choosing a worker runtime. Vercel now documents Daemons for continuous workers, so “Vercel cannot run workers” is not a sound blanket assumption; assess its current availability, limits and pricing against Railway/Render at the integration milestone. [Vercel worker guidance](https://vercel.com/i/where-to-host-background-workers).

## Budget

Indicative list prices checked 2026-12-12: Vercel Pro starts at **$20/month**, and Supabase Pro starts at **$25/month**. A small production setup therefore starts around **$45/month**, before extra seats, usage, staging resources, AI tokens, domain, tax, email delivery and optional monitoring. Treat this as a starting estimate, not a quote or spending cap. [Vercel pricing](https://vercel.com/pricing), [Supabase pricing](https://supabase.com/pricing).

Plan for Vercel Pro for the commercial product rather than assuming Hobby is eligible; Vercel's terms limit Hobby to personal or non-commercial use. Supabase Free is useful for disposable development, but its pricing page lists inactivity pausing, which is unsuitable for a dependable pilot. [Vercel terms](https://vercel.com/legal/terms), [Supabase pricing](https://supabase.com/pricing).

Agree budgets and alerts before creating resources. Set provider-side AI spending controls in addition to application limits. A staging database/project has its own cost; price it explicitly before purchase. Choose an appropriate backup/PITR plan and validate restore procedures rather than assuming every paid tier includes the required recovery guarantees.

## Deployment stages

### 1. Hosted fictional demo — no database or live integrations

1. Review the current code, dependency lockfile, ignored files and baseline integrity. Confirm that no credentials or real business data are present.
2. Commit and push the source to the supplied repository. The user authorized the initial commit and push on 2026-12-12. Keep `.env.local`, credentials, generated builds, and test-run artifacts excluded. Vercel import and deployment remain separate steps.
3. Import `Amonkeve555/drevo_smutny` into Vercel using the intended company/team account. Select Next.js, repository root, Node 24, `npm ci`, and `npm run build`. The repository pins `engines.node` to `24.x` to match local testing; a broad `>=22` range can otherwise select a newer Vercel runtime. [Vercel Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions). Use the default Next.js output; do not select static export, because the prototype bridge and API routes need Node execution.
4. Keep all live integration credentials absent. Leave `BUSINESS_HUB_AI_DEMO_ENABLED=false`. The current AI endpoint additionally refuses live provider calls in production, even if the flag is mistakenly enabled. Rules-based chat remains usable.
5. Protect review deployments using the platform's available access controls. Verify which controls the chosen plan includes before relying on them. Keep demonstration banners visible and discourage indexing of the review environment.
6. Run post-deployment checks: dashboard → React inbox → quote bridge → simulated purchase → delivery → dashboard; mobile navigation and assistant; persistence/reload; original file packaged with `/prototype`; API POST blocked; no provider credentials in client bundles.
7. Share the review URL after deployment succeeds. Set up a custom domain and DNS only after the deployment and audience are approved.

The original HTML must remain included in Next.js output tracing while the bridge exists. Hosted demo records are device-local and can be reset/lost; they must never be treated as operational records.

### 2. Staging database and identity foundation

1. Create a separate Supabase staging project, preferably in Central EU/Frankfurt for the Czech pilot, and select nearby application compute where supported. Verify current region availability; a region choice alone is not a complete data-protection assessment. [Supabase regions](https://supabase.com/docs/guides/platform/regions).
2. Add versioned migrations for tenants, memberships, stable business IDs, quotes/revisions, orders, stock, approvals, jobs and audit. All cross-entity relationships must preserve tenant scope.
3. Add Supabase authentication and server session validation; define owner/operator/read-only permissions with the partner.
4. Implement and test RLS and server authorization, including two-tenant denial tests, private document access, AI retrieval, jobs and exports. Keep privileged keys server-only.
5. Configure exact authentication redirect URLs per environment. Use distinct secrets/projects for local, staging and production. Preview builds must never inherit production service-role keys or provider tokens.
6. Seed only fictional data. Do not automatically import browser demo snapshots into a real tenant.

### 3. Controlled commercial pilot

1. Create an independent production database/project and provider credentials with agreed billing owners and restricted access.
2. Apply reviewed migrations through a controlled release, not ad-hoc dashboard changes. Test backups/restore, rollback, migration compatibility and incident ownership.
3. Enable hosted AI only after replacing the local-demo guard with authenticated, tenant-authorized access, durable rate/spend controls, appropriate context minimization and auditable tool policies. Do not simply remove the guard to “make AI work on Vercel.”
4. Introduce live mailbox reads first, with synchronization cursors, revocation and reconciliation. Enable sends only after payload-bound human approvals, outbox/idempotency and uncertain-outcome handling pass tests.
5. Validate inventory source of truth and vendor interfaces before purchasing writes; add a worker runtime only when needed. Mapy.com follows the same server-side adapter/secrets pattern.
6. Run partner acceptance on real access roles before onboarding real records; complete operational go/no-go review.

## Environment ownership

| Environment      | Data                                        | Credentials                                             | Allowed external actions                                                                           |
| ---------------- | ------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Local now        | Fictional fixtures/local sandbox            | Optional developer-owned AI key in ignored `.env.local` | Explicit local AI requests against fixed fictional context; business sends/orders remain simulated |
| Preview/demo now | Fictional fixtures, browser-local state     | No live provider keys                                   | None; live AI endpoint blocked                                                                     |
| Staging later    | Fictional tenant fixtures                   | Separate staging accounts/secrets                       | Controlled sandbox tests with explicit approval                                                    |
| Production later | Authorized company data after security gate | Production credentials in protected server settings     | Only authorized and explicitly approved consequential actions                                      |

Never put AI keys or Supabase privileged credentials in `NEXT_PUBLIC_*`, browser storage, fixtures, logs or repository files. A public Supabase client key, once introduced, does not replace RLS. Keep deployment administration under a company-owned account with recovery ownership.

## CI and release process

Before merging/releasing run `npm ci`, type checking, lint, formatting, unit tests and production build. Run the browser suite on a macOS/Chrome runner matching the committed snapshots, or establish separately reviewed Linux references. Do not blindly accept pixel diffs from a different operating system. Original reference artifacts must remain intact.

Use pull-request previews with staging-only configuration. Database migrations must be backward compatible with rollback of the web deployment. Disable a failing integration independently of the rest of the app; reconcile external side effects instead of replaying them blindly. Monitor errors, job age, sync lag, auth failures and provider costs with redacted telemetry.

## Concrete next step

Once this inbox slice is reviewed, publish a **fictional-data Vercel demo first**. Supabase account/project creation can follow when the database/authentication slice begins. Before the first deployment, confirm billing ownership, the Vercel plan, preview audience and domain. No paid resources or public deployment have been created by this planning work.
