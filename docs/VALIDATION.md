# v0.8 inbox and optional AI adapter — Validation record

Completed 2026-12-12 on macOS, Node 24, local Google Chrome, fictional data only. This supersedes the dashboard polish's 27-browser-check record; original parity evidence remains in the unchanged v0.7 references.

| Check | Result |
| --- | --- |
| TypeScript strict checking | Passed |
| ESLint / Prettier | Passed without warnings |
| Domain and adapter tests | 14 passed |
| Production build | Passed with `/`, `/inbox`, `/settings/ai`, `/api/ai`, and `/prototype` |
| Browser suite against production build | 41 passed |
| Modern visual regression | 17 dashboard/assistant/navigation snapshots and 8 inbox snapshots |
| Original baseline | All 48 original screenshots and completed-workflow assertions passed |
| Original integrity | HTML plus 49 original artifact hashes verified unchanged |
| Browser bundle inspection | No server AI key/base-URL configuration identifiers in browser chunks |
| Production packaging | Original HTML included in prototype route file tracing |

## Inbox and workflow checks

Provider filtering, history/deep links, mobile detail navigation, drafts across selection/reload, simulated approval, approval invalidation, dashboard counts, quote creation/reuse and legacy return passed. Failed writes retain the mounted draft and prevent successful approval/handoff. Empty/unknown selection, corrupted snapshots, concurrent unrelated edits and escaped text were exercised. The full inquiry-to-delivery round-trip remains covered.

## AI checks

Injected fake providers and browser route mocks cover provider payload/auth headers, configured model, fixed fictional context, explicit API mode, reviewed suggestion application, disabled/foreign-origin/malformed/oversized/rate-limited requests, provider failures and safe errors. Production live calls remain blocked. No credentials were supplied and no real OpenRouter/other provider request was made; configured live-provider verification is still required locally after setup.

## Design and accessibility checks

The existing assistant dock/modal, mobile navigation, pipeline scroll controls and reduced motion continue to pass. Automated Axe checks including contrast pass for tested dashboard, board/list, assistant and selected inbox states at desktop/mobile sizes. This is not a full WCAG assessment or screen-reader audit; Safari/Firefox verification remains before wider release. Legacy modules keep their previous limitations.

Original source SHA-256: `7954cda5b9f15c05c6c47e53f42c00f615018758407d14027509f265b671feb6`. No external messages/orders were sent, no deployment or paid resources were created, and no commits were pushed. The cloud plan is a proposal, not a completed deployment.

## Local OpenRouter activation check (2026-12-12)

The configured local connection returned ready status and completed one real OpenRouter request with fictional data. A localhost/127.0.0.1 canonical-URL mismatch was corrected by checking the loopback Host/Origin pair and matching ports. Foreign hosts/origins remain rejected, and the production guard is unchanged. Fifteen unit/adapter tests, strict type checking, and lint passed after the correction. Credentials were not displayed or recorded. This does not constitute a hosted-production integration test.

## Supabase foundation (2026-12-12)

Type checking, lint, formatting, 18 unit/domain/database tests, production build and the 41-test original/React production regression suite passed. Both new cloud browser tests passed against the production runtime with an isolated fake Supabase Auth/Data API. They cover login failure/success, origin rejection, HTTP-only cookies, persistence across separate browser contexts, the cloud prototype handoff, reload, logout, failed draft retention and blocked approval/handoff. Desktop/mobile login screenshots were inspected; overflow and Axe checks passed. Original screenshot references and `index.html` remain unchanged.

The migration was applied to the user-selected existing AIBiz Supabase project. A rollback-only hosted test verified cross-tenant read denial and stale-save rejection, without retaining its fictional test users or data. The security advisor reports the two intentional authenticated SECURITY DEFINER RPC warnings, documented in SUPABASE.md; no other findings were returned. No real user password login or real business record was used. Hosted first-account acceptance remains a human step. AI stays disabled and all business sends/orders remain simulated.

## Landing and account navigation (2026-12-12)

Production build, type checking, lint, formatting and the 18 unit/database tests passed. The full production browser suite now has 44 passing tests, including landing checks at 1440/768/390px with Axe, keyboard navigation, reduced motion and overflow checks. All original and polished screenshot references stayed unchanged. Desktop/mobile landing and mobile account-menu screenshots were inspected; the new landing preview is recorded separately in `docs/landing-preview.png`.

Three cloud browser tests passed against the isolated fake provider in production runtime. They cover guest landing → login → workspace, signed-in welcome navigation, account identity/menu focus, mobile logout, prototype logout, failed-save discard and post-logout API denial. The user had separately confirmed real-account login before this slice. These checks do not claim a new real hosted logout test or public internet access: Vercel platform protection remains enabled. Original HTML hash is unchanged.

## React case/calculation migration (2026-12-13)

Strict TypeScript, ESLint, Prettier, 27 unit/domain/API/database tests and the production build passed. The build includes `/cases`, `/cases/[quoteId]` and `/api/cases`. Of 53 production browser scenarios, 52 passed in the full run; the remaining existing inbox test still expected a legacy button where React now renders a navigation link. After updating that selector and awaiting the saved state, the targeted regression passed. All 53 scenarios have therefore been verified against the production runtime; the full suite was not redundantly rerun after this test-only correction.

Four cloud browser tests passed against an isolated fake Supabase provider in production runtime. These verify cookie-session case edits, persistence after reload, anonymous command denial, and conflict retention with blocked approval. Unit tests cover the command handler's origin/session/schema guards and stale-revision rejection both before mutation and at the save boundary. Existing PostgreSQL migration/RLS tests continue to pass. No database migration or hosted data mutation was performed for this slice.

Eight new React screenshots (overview/calculation at four widths) were inspected. Axe including contrast, keyboard tabs, reduced motion and document overflow checks pass across all six case sections. Twelve supplemental original screenshots were captured before the port and successfully compared afterward. Original HTML and all 49 original baseline artifact hashes were verified unchanged; supplemental original hashes also match their separate manifest. Source secret-pattern checks passed; `.env.local` and `.vercel` remain ignored.

The full simulated workflow, revision locks, exact totals, shortage allocation, document download/escaping, failed local saves and dashboard/pipeline consistency passed. No email, supplier order, paid AI request or other live connector action was executed. This is a fictional snapshot demo, not production financial/approval certification. See [case migration and limits](CASE_MIGRATION.md).

## React inventory migration (2026-12-13)

Strict TypeScript, ESLint, Prettier, 32 unit/domain/API/database tests and the production build passed. All 61 production browser scenarios passed in one full run, followed by five passing cloud browser scenarios against the isolated fake Supabase provider. New routes are `/inventory` and `/api/inventory`. No hosted application workflow or real supplier/provider contract was exercised.

The original stock views and complete workflow passed at four widths before implementation. The full final run again verified all original references plus existing dashboard/inbox/case snapshots without updating them. Four new React inventory screenshots at 1440/1024/768/390px were inspected separately. Stock scenarios cover Axe including contrast, reduced motion, overflow, keyboard detail focus, assistant access, search/filters, unknown/empty states, case links, legacy purchase handoff, reload, failed writes and malformed storage. The existing legacy logout regression now uses the still-unmigrated purchase screen, because stock redirects to React.

Domain tests cover exact fractional shortages and minimum replenishment, repeated products, explicit case links, unknown stock, service exclusion, manually verified/completed cases and idempotent unapproved proposals without stock mutation. Shared server command guards continue to pass case tests and new inventory tests for origin/session/schema denial and both pre-mutation and save-time revision conflicts. Cloud tests verify authenticated proposal persistence, anonymous denial, duplicate prevention across reload, no browser business storage, and visible failure with paused writes after a conflict.

The original HTML and original baseline hashes (including the supplemental original case manifest) were verified unchanged. Source secret-pattern checks passed; `.env.local` stays ignored. No migration, real business data import, hosted configuration change, email, supplier order or paid AI request was performed. Changes remain local until a separately requested Git push/deployment. See [inventory scope and limitations](INVENTORY_MIGRATION.md).
