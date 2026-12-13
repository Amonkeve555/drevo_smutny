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

## React purchasing migration (2026-12-13)

Strict TypeScript, ESLint, Prettier, 37 unit/domain/API/database tests and the production build passed. New routes are `/purchases` and `/api/purchases`. The full production browser run passed 68 of 69 scenarios; a test-selector replacement had accidentally changed the standalone original-stock baseline from its original button to a React navigation link. Restoring the original-only selector and rerunning that targeted scenario passed. All 69 scenarios were therefore verified against the production runtime; the suite was not redundantly rerun after this test-only correction.

Six cloud browser tests passed against the isolated fake Supabase provider in production runtime. The new purchasing scenario covers anonymous command denial, durable manual proposal creation, possible overlap with inventory replenishment, simulated approval/receipt after reload, unchanged stock, no browser business storage, and retained drafts/blocked writes/no navigation after a revision conflict. The legacy logout test now uses the still-unmigrated delivery screen. No new hosted workflow or supplier-provider contract was exercised.

Before implementation, all original four-viewport workflow/screenshot baselines passed. Four new purchasing screenshots at 1440/1024/768/390px were inspected separately. New browser checks cover Axe including contrast, reduced motion, overflow, keyboard detail/form focus, assistant access, search/source/status filters, possible-overlap navigation, shared case/stock state, catalog/custom drafts, fractional quantities, escaping, reload, empty/unknown records and failed local saves. Existing dashboard/inbox/case/inventory/original references were unchanged.

Domain/API checks cover explicit source links, material/unit overlap across suppliers, exclusion of received records, unknown/free-text review warnings, request IDs bound to content, validation, idempotent approval/receipt, current-payload comparison, delegated case history and origin/session/strict-input denial plus revision rejection at read and save boundaries. The current snapshot/RPC demo limitations remain as documented in [purchasing migration](PURCHASING_MIGRATION.md).

Original HTML and both original baseline manifests were hash-verified unchanged. Source secret-pattern checks passed and `.env.local` remains ignored. No database migration, hosted configuration change, real record import, email, supplier order or paid AI call was performed. Changes remain local until a separately requested Git push/deployment.

## React delivery planning migration (2026-12-13)

Strict TypeScript, ESLint, Prettier, 43 unit/domain/API/database tests and the production build passed. New routes are `/deliveries` and `/api/deliveries`. The full production browser run passed 76 of 77 scenarios; the remaining existing mobile-navigation assertion expected the legacy `#title` instead of the migrated React heading. Updating it to assert `/deliveries` and the accessible heading, then rerunning that targeted scenario, passed. All 77 scenarios were therefore verified against the production runtime; the suite was not redundantly rerun after this test-only correction.

Seven cloud browser tests passed against the isolated fake Supabase provider in production runtime. The new delivery scenario verifies anonymous API denial, manual distance persistence after reload, standalone dispatch/completion, canonical stop removal, unchanged browser-storage isolation, and retained unsaved distance/blocked actions after a revision conflict. The legacy logout regression now uses general settings, because delivery planning has migrated. No hosted account workflow or mapping-provider contract was exercised.

Before implementation, the original workflow and 48 screenshot references passed at four widths. Four separate React delivery screenshots at 1440/1024/768/390px were inspected. New browser coverage includes Axe contrast, keyboard distance input, reduced motion, overflow, assistant access, manual stops/reordering, dispatch/completion, reload, case/dashboard/pipeline consistency, standalone orders, missing addresses, unknown/empty states, filters, invalid input and failed local saves. Existing original/dashboard/inbox/case/inventory/purchasing references were unchanged.

Domain tests cover legacy-route normalization, stable IDs after order-array reordering, exact transport/VAT estimates, invalid distance, idempotent and stale/duplicate/missing stop handling, readiness/address prerequisites, shared case/standalone transitions and history, route removal, origin/session/strict-input denial and revision rejection at read/save. Canonical route IDs remain fictional snapshot compatibility; the full-snapshot RPC is not production workflow/audit enforcement. See [delivery scope and limits](DELIVERY_MIGRATION.md).

Original source and original baseline hashes were verified unchanged. Source secret-pattern checks passed; `.env.local` stays ignored. No database migration, hosted configuration change, real record import, Mapy.com call, email, supplier order or paid AI request was performed. Changes remain local until a separately requested Git push/deployment.

## React settings and supplier migration (2026-12-13)

Strict TypeScript, ESLint, Prettier, 47 unit/domain/API/database tests and the production build passed. All 85 production browser scenarios passed in one full run, followed by eight passing cloud browser scenarios against the isolated fake Supabase provider. New routes are `/settings`, `/settings/suppliers` and `/api/settings`; `/settings/ai` remains available. No new hosted user/reset workflow was exercised.

Before implementation, the original workflow and 48 screenshot references passed at four widths. Eight new React settings/supplier screenshots at 1440/1024/768/390px were inspected separately, together with the mobile reset dialog. Browser checks cover Axe including contrast, reduced motion, overflow, assistant access, integration details, supplier search/material/purchase links, unknown states and legacy redirects. The reset checks cover reviewed impact, explicit cancellation/confirmation, keyboard focus containment/return at all four widths, successful reload, stale snapshot rejection and retained data after storage failure. A native-dialog Shift+Tab escape was corrected with explicit keyboard cycling before the final passing regression run.

Unit/API coverage includes default restoration without source mutation, SHA-256 stability across serialization, changed-review rejection, acknowledgement/strict-input validation, controlled fixture supplier mapping, anonymous/foreign-origin denial and stale revisions at both command read and final save. The common command handler now awaits async Web Crypto validation; all earlier case/inventory/purchase/delivery tests still pass. The local reset adapter additionally rechecks raw storage after hashing; it is not a transactional persistence system.

The new cloud scenario verifies anonymous reset denial, successful reset within the same tenant snapshot, retained sign-in/verified account identity, default data after reload, no browser business storage, and visible paused failure on a rejected save. The legacy logout test now uses standalone orders, the remaining bridge screen. These use the fake provider, not a live Supabase account. Current demo snapshot/RPC and supplier-label mapping limits are documented in [settings migration](SETTINGS_MIGRATION.md).

Original source and original baseline hashes were verified unchanged; all prior original and React snapshot references remained unchanged. Source secret-pattern checks passed; `.env.local` stays ignored. No database migration, hosted configuration change, real record import, provider connection, message/order or paid AI request was performed. Changes remain local until a separately requested Git push/deployment.

## React standalone-order migration (2026-12-13)

Strict TypeScript, ESLint, Prettier, 51 unit/domain/API/database tests and the production build passed. All 94 production browser scenarios passed in one full run, followed by nine passing cloud browser scenarios against the isolated fake Supabase provider. New routes are `/orders`, `/orders/[orderId]` and `/api/orders`. No hosted account workflow or provider contract was exercised.

Before implementation, the original workflow and 48 screenshot references were checked at four widths. The first run's 1024px scenario hit a temporary trace-file collision with another Playwright invocation; its isolated rerun passed, and the final full production run passed all four originals together. Four supplemental original-order screenshots plus original create/status/reload behavior were captured separately. Supplemental originals reload the unchanged page at each viewport to avoid resize paint artifacts; their own SHA manifest was updated after inspection. Eight separate React list/detail references were inspected at 1440/1024/768/390px. Existing original and all earlier React references remained unchanged.

New browser coverage includes Axe with contrast, reduced motion, overflow, keyboard preparation confirmation, global assistant access, search/status filters, empty/unknown records, quote-linked detail navigation, stable links after array reordering and legacy-index resolution. Full standalone creation/edit/readiness/planning/dispatch/completion updates one persisted snapshot, removes completed stops and agrees with pipeline/dashboard counts. Stale manual reviews become unchecked; stale edits and failed local saves retain drafts without success. Test selectors and detail-navigation waiting were corrected before the final passing run.

Domain/API checks cover request-bound idempotent creation, strict/required fields, unchanged source snapshots, explicit quote/orphan rejection, stale review signatures, planned/transit/completed edit restrictions, acknowledged material readiness, shared delivery history and unchanged stock/purchases. Authentication, foreign origins, arbitrary tenant/payload injection and stale revisions at read/save are denied. Existing RLS tests still exercise the actual PostgreSQL migration. The new cloud scenario confirms durable order creation/readiness/planning across reload, no browser business storage, and retained edits/blocked actions after a command conflict. The old logout scenario now follows the redirected React order screen and its account menu.

Original HTML and original baseline hashes were verified unchanged. A source scan for configured secret values and key patterns passed; `.env.local` and Vercel metadata remain ignored. No database migration, hosted configuration change, real record import, provider connection, message/order or paid AI request was performed. All business screens now run in React, but the original HTML and compatibility code remain for separately authorized retirement after acceptance. Changes remain local until a separately requested Git push/deployment. See [order scope and limitations](ORDERS_MIGRATION.md).

## Prototype retirement and React-only workflow verification (2026-12-13)

Before deletion, new desktop-shortage and mobile-in-stock end-to-end scenarios passed from fictional inbox reply/quotation through inventory, optional global purchasing, manual readiness, global delivery completion, pipeline/dashboard/reload, quotation download and standalone/settings/assistant navigation. A request observer confirmed no legacy HTML/bridge requests. The audit corrected the last case-list link and assistant fallbacks before this verification.

After removal of the root HTML, `/prototype` route, public cloud bridge and original-only test server/capture code, the production build and all 84 active React browser scenarios passed in one full run. Nine cloud scenarios then passed against the isolated fake Supabase provider in production runtime. The total is lower than the preceding 94-scenario suite because 11 original-only characterizations and two source/bridge checks were retired, with three new React-only workflow/entry-point checks replacing the runtime dependency. No current React visual references were changed.

Strict TypeScript, ESLint, Prettier and all 52 unit/domain/API/database tests passed. An initial typecheck read a stale generated validator for the deleted route; the normal production build regenerated route types, and the final standalone typecheck passed. `npm run test:baseline` verified all 65 archived screenshot/fixture hashes without loading the old HTML. The original source was hash-verified in pushed commit `33ca7ec9cc4f8059621a1f528ce52c7a298edaaf` before deletion; archive manifests and screenshot files remain unchanged.

The new workflow tests cover shortage/in-stock branches, explicit material/case/purchase links, simulated approvals and receipts, unchanged inventory, route removal, state consistency after reload and both desktop/mobile operation. Entry-point checks visit all current page modules, reject obsolete links/scripts and verify `/prototype`, `/index.html` and `/cloud-bridge.js` return 404. The authenticated fake-cloud order scenario additionally verifies those retired endpoints return 404. Guest authentication behavior is unchanged. Earlier keyboard/contrast/reduced-motion/failure/isolation regressions remain active.

The production route manifest contains no `/prototype` handler, and production file traces have no dependency on the removed root HTML. There is no port 4174 server in active test configuration. A scan for configured secret values and key patterns passed; `.env.local` and Vercel metadata remain ignored. No hosted account, database/configuration change, real record import, provider connection, message/order or paid AI call was exercised. The snapshot API and typed positional data adapters remain required demo compatibility; their security/audit limitations are unchanged. Git history was not rewritten. This cleanup remains local until a separately requested commit/push/deployment. See [retirement evidence, limits and recovery](PROTOTYPE_RETIREMENT.md).

## Normalized quotation/order persistence and production access (2026-12-13)

Strict TypeScript, ESLint, Prettier, 61 unit/domain/API/PostgreSQL tests and the production build passed. All 84 production React browser scenarios passed in one full run without changing any visual references. Ten cloud browser scenarios passed against a fake authentication service backed by PGlite executing the actual two migrations; the final cloud run also passed after migration filenames were aligned with hosted history. Archive hash verification passed for all 65 original screenshot/fixture files. No original HTML/bridge was reintroduced.

New database tests cover record projection/financial round trips, quotation/order data outside the residual JSON, stable mail/product/order/revision links, exact numeric arithmetic, immutable archived/current sealed versions, new revisions, explicit reset, anonymous/foreign-tenant/viewer/revoked access, direct-write/helper denial, forged tenant references, null/stale/concurrent CAS, invalid-FK/numeric rollback and stable route projection after array reorder. Legacy conversion is idempotent and reconciles a racing old writer; old public/private snapshot writers cannot modify converted workspaces. Concurrency checks use isolated database execution and CAS rejection, not a hosted multi-session load test.

The new full cloud scenario exercises two approved simulated quotation revisions, global purchasing/receipts, readiness, route planning/dispatch/completion and reload. It verifies both preserved revision quantities, unchanged stock, no browser business storage and rejection of a historical-price rewrite through the older general workspace PUT API. Canonical persisted state is returned to the client; reset SHA comparisons now ignore JSON object-key order while retaining content/array change detection.

Supabase migration `business_records` was applied successfully to the authorized project `iqhuazzpyooqiyoqecbo` as hosted version `20261213125814`. Local source was aligned to that version; the unchanged initial SQL file was renamed to match existing hosted version `20261212195436` and its identical Git blob hash verified. Hosted metadata queries confirmed all six new tables have RLS, authenticated member read grants and no direct write grants. All six public RPCs are security invokers with anonymous execute denied. No hosted workspace was bulk converted (`converted_workspaces = 0` at schema-install verification). A preflight aggregate found zero existing non-draft quotations and zero unsupported sealed quotations lacking revision metadata; no historical approval timestamps were synthesized. Invalid/unsupported legacy records fail conversion without overwriting their source.

Security advisors no longer report the two previous public SECURITY DEFINER RPC warnings. The pre-existing Auth warning for disabled leaked-password protection remains outside this schema change; auth/billing settings were not altered. Performance advisors no longer report the missing residual-snapshot actor FK index. They report the three newly created covering indexes as unused because no converted workload had run yet; the FK indexes are intentionally retained. This is not a completed production security/approval audit. See [scope and remaining limits](BUSINESS_RECORDS.md).

The user separately authorized disabling Vercel Authentication for production after creating Supabase accounts. Project protection changed from `all_except_custom_domains` to `preview` and was reread successfully. Anonymous requests with no bypass headers/cookies verified production landing/login return 200, inbox redirects to `/login`, and `/api/workspace` returns 401. Preview protection and Supabase application authorization remain intact. No invitation emails or Vercel access approvals were sent.

Source scans for configured secret values/key patterns pass; `.env.local` and Vercel linkage stay ignored. Hosted checks inspected schema/permissions/counts and access boundaries, not private account data or a live signed-in user's workflow. All new business-write workflows used fictional isolated fixtures; no real records, paid AI, external email, supplier order or mapping call was used. Application publication/deployment is explicitly authorized by the user after these checks; per-tenant conversion occurs on the first successful load through the new application, rather than a bulk reset/import.
