# Business Hub — Incremental migration and testing

## v0.11 security sign-off — 2026-12-15

The owner accepted the v0.11 real-data security gate, explicitly without backups (Free plan, no restore drill yet). Real data may be entered; accepted risks and what was verified are in [the sign-off](docs/SECURITY_SIGNOFF.md). Next milestone: v0.12 live AI.

## Own mailboxes over IMAP (v0.13, read-first) — 2026-12-16

The owner chose standard protocols over provider-specific integrations: a company connects its existing mailbox with IMAP and an app password (SMTP sending later). Owners connect/disconnect at Nastavení → E-mailové schránky; owners/operators load new mail into the inbox on demand and send replies over SMTP after reviewing the exact recipient and text (one reply per message, uncertain outcomes resolved by the owner). Server mail is never deleted, deduplicated, password encrypted with a server-only key, public mail servers only. Microsoft 365/Outlook.com are not supported by password IMAP. See [mail connections](docs/MAIL_CONNECTIONS.md).

## Hosted AI over company data (v0.12, first slice) — 2026-12-15

Signed-in members can ask the assistant about their selected company and get AI reply suggestions for inbox mails. Context is built server-side from the authorized workspace (supplier contacts, documents and credentials excluded); the model has no tools or web and cannot send, approve or change anything. Durable database limits (10/min per member, 300/day per company) with a metadata-only log; OpenRouter routing restricted to providers without data retention. Enabled by server env only. Web research, scoped tools and usage reporting remain later v0.12 work. See [AI connection](docs/AI_CONNECTION.md).

## Stock ledger and reservations — 2026-12-15

Business Hub now keeps the real stock (owner decision): receiving a catalog-linked purchase adds stock, confirmed orders reserve their material until dispatch, dispatch issues it (blocked when stock is short), and manual counts or edits are recorded adjustments with a reason. The inventory shows reserved/available quantities, a count form and movement history. The database keeps the ledger append-only and rejects balance changes without movements. This completes the v0.11 inventory-rules item; multiple locations, partial receipts and source-system reconciliation remain later work. See [rules and limits](docs/STOCK_LEDGER.md). Earlier entries below describe preceding slices.

## Access review and data retention — 2026-12-14

Owners get `/settings/access`: members with role, verified e-mail and last recorded change, pending invitations, findings (overdue review, unverified or inactive members, single owner, expired invitations) and an explicit review confirmation bound to the team revision. A fixed retention policy removes aged invitations (30 days), deleted-document tombstones and download events (365 days) only after the owner confirms the exact previewed counts; each run is recorded. Business records and audit history are kept. No scheduler. See [scope and boundaries](docs/ACCESS_REVIEW.md). Earlier entries below describe preceding slices.

## Private documents and order attachments — 2026-12-14

Implemented; schema installed in the existing hosted project before application publication: company-scoped private files with owner/operator/viewer rules, an owner-only visibility level, order attachment links, request-bound uploads, revisioned edits, confirmed deletes with tombstones and an owner-visible access history. Content is type-verified, capped (3 MB per file, 50 MB per company) and only downloadable as an attachment through scoped database calls. Small fixes from hosted testing: the new-company name field starts empty, empty companies are no longer described as demo, their first order is Z-1, and an empty stock shows its own message. See [scope and boundaries](docs/PRIVATE_DOCUMENTS.md). Earlier entries below describe preceding slices.

## Durable simulation processing and recovery — 2026-12-14

Implemented for release: the next v0.11 slice adds exclusive timed claims, durable attempt/receipt history, bounded delayed retries and explicit reconciliation of interrupted/uncertain simulation outcomes. Processing still uses only a fixed database-backed simulation adapter, invoked by authenticated requests; no scheduled worker or live provider is enabled. Exact scope/version/hash, current roles and approval expiry are rechecked before effects. The previous direct simulation mutation is retired, and active/unknown outcomes must resolve before editing. Multi-connection tests on real PostgreSQL now verify a single effect under eight parallel workers, recovery after a worker crash before or after the receipt, races with edit/cancel/role change without deadlocks, and two-company independence. See [processing, recovery and rollout boundaries](docs/OUTBOX_PROCESSING.md). Earlier entries below describe preceding slices.

## Demo and empty company selection — 2026-12-14

The current company name links to the membership selector, with a choice between the personal demo, joined companies and separately created empty companies. Empty creation is explicit, request-bound and does not switch/copy data. The normalized empty company has no demo catalog, directory, mail or orders; its reviewed reset stays empty. Existing personal demo provisioning, scoped selection and company isolation remain intact. Catalog editing/live-data approval remain separate gates. See [empty-company scope and rollout](docs/EMPTY_WORKSPACES.md). Earlier entries below describe preceding slices.

## Version-bound approvals and simulation outbox — 2026-12-14

The next v0.11 slice adds manually prepared fictional email proposals, immutable versions, explicit human review, 15-minute server-bound approvals and an atomic simulation queue. Edits cancel queued old versions; execution rechecks exact scope/version/hash, current roles and expiry. Metadata history and request replay are durable. Existing inbox/case/quote/purchase demo flags remain separate and grant no new execution authority. No live sender or background worker is enabled. Both schemas are installed in the existing Supabase project before application publication. See [scope, validation and future live-execution gates](docs/ACTION_APPROVALS.md). Earlier entries below describe preceding slices.

## Shared workspaces and role management — 2026-12-14

The next v0.11 slice adds owner/operator/viewer permissions, manually shared invitations bound to verified recipient email, revocation, team metadata audit and explicit multi-company selection. Cloud commands, full saves, resets and history reads carry a server-checked selection scope; old unscoped RPCs fail after account enrollment. Personal fictional data stays separate. The team schema is installed in the existing Supabase project before application publication; hosted signed-in acceptance remains separate. Consequential approvals/outbox, private storage and the real-data security gate remain planned. See [implementation and rollout limits](docs/TEAM_ACCESS.md). Earlier entries below describe preceding slices.

## First release and v0.11 audit foundation — 2026-12-14

The delivery/mail/assistant schemas are installed in the existing Supabase project and application commit `71bc463` is deployed to production. Anonymous checks confirmed public landing/login and protected workspace/API access; no hosted account was bulk converted/reset. The next implemented slice adds database-enforced workspace-save metadata and a Settings history page, with tenant-scoped read-only access and transactional rollback. This is an audit foundation, not action-specific approval/outbox or completion of v0.11. See [scope and rollout](docs/WORKSPACE_AUDIT.md). Earlier local-only deployment descriptions below are historical.

## Assistant record persistence and server commands — 2026-12-13

Implemented locally: `AssistantRepository` stores the fictional assistant conversation/ordered turns outside residual JSON, with stable IDs and migration from all five preceding formats. `/api/assistant` generates rule-based responses from the current authenticated workspace, binds retries to request IDs and guards reviewed history clears with revision CAS. Live hosted AI remains disabled. The delivery/mail/assistant migrations must be installed before application rollout; none was applied to hosted Supabase in these local slices. This advances v0.10; inventory policy work, hosted acceptance and the v0.11 permissions/audit/approval gates remain. See [scope, rollout and limits](docs/ASSISTANT_RECORDS.md). Earlier updates below describe preceding slices.

## Inbox record persistence and recipient addresses — 2026-12-13

Implemented locally: `MailRepository` stores inbox messages, separate reply drafts and optional explicit mailbox accounts in tenant-scoped tables, with a quotation-to-source-message FK. Provider labels are open text; workspaces can have multiple addresses/accounts from the same or different providers. The inbox filters by recipient address, preserving unknown legacy recipients without guessing. Conversion accepts the four preceding formats and removes mails/mailboxes from residual JSON; assistant chat remains. Reply edits require fresh simulated approval. Both delivery and mail migrations remain local and must precede application rollout. No live mailbox is connected. See [scope, rollout and limits](docs/MAIL_RECORDS.md). Earlier updates below describe preceding slices.

## Delivery record persistence — 2026-12-13

The next v0.10 slice is implemented locally: `DeliveryRepository` persists the workspace delivery plan, exact manual distance and ordered stops in tenant-scoped tables linked to orders. Conversion accepts original snapshots, business records and supply records, removes route/distance fields from residual JSON and blocks older writers after cutover. React behavior and simulated actions remain unchanged. The new schema must be installed before application rollout; neither hosted installation nor deployment is included in this task. See [scope, rollout and limits](docs/DELIVERY_RECORDS.md). Earlier updates below describe preceding slices.

## Product/supplier/purchase database update — 2026-12-13

The new cloud repository persists products, suppliers and purchase headers/items in tenant-scoped tables, with explicit links to quotation revisions/lines and orders. Inventory, calculations, purchasing and the supplier directory consume the assembled catalog. Approved simulated purchases are immutable and receipts leave stock balances unchanged. Catalog/directory metadata remain read-only; residual email/route/chat data retains JSON compatibility. See [scope, rollout and security limits](docs/SUPPLY_RECORDS.md). Application publication is a separate step; earlier persistence descriptions below record previous slices.

## Quotation/order database update — 2026-12-13

Cloud persistence now has a normalized repository for quotation headers, current lines, sealed revisions/lines and orders, with tenant-scoped keys/RLS, immutable simulated revisions and transactional conversion from existing fictional snapshots. Residual modules retain JSON compatibility and workspace-level revision CAS. See [scope, rollout and security limits](docs/BUSINESS_RECORDS.md); schema installation and application deployment are separate steps. Production Vercel Authentication is now disabled per user instruction; preview protection and Supabase application authentication remain enabled. Earlier snapshot-only and all-deployment protection descriptions below are historical.

## Prototype retirement — 2026-12-13

React-only desktop/mobile inquiry-to-delivery verification passed before removal. The root HTML, `/prototype` route, public cloud bridge and original-only test server/capture code are retired. All business navigation targets React; original source remains in pushed Git commit `33ca7ec9cc4f8059621a1f528ce52c7a298edaaf`, and immutable screenshot/fixture archives remain. See [retirement evidence and recovery](docs/PROTOTYPE_RETIREMENT.md). The positional fictional snapshot model, Supabase permissions/audit work and live integrations remain separate roadmap items. Older entries below are historical migration records, not current runtime requirements.

## Standalone orders update — 2026-12-13

All business screens now run in React. `/orders` lists fictional orders; `/orders/[orderId]` manages standalone records with request-bound creation, guarded preparation, shared delivery commands and stable dashboard/pipeline/planner links. Quote-linked records open their case detail. See [order migration and limits](docs/ORDERS_MIGRATION.md). The original HTML and compatibility bridge remain in the repository pending separate workflow/visual acceptance and retirement; no real records or integrations are enabled.

## Settings and suppliers update — 2026-12-13

General settings and the fictional supplier directory now run in React at `/settings` and `/settings/suppliers`, with integration information/status, explicit material/purchase links and a reviewed demo reset. Reset requires confirmation of the current snapshot and successful persistence; cloud writes use authentication, SHA comparison and revision CAS. No provider/credentials/contact management is enabled. See [settings migration and limits](docs/SETTINGS_MIGRATION.md). Standalone-order management remains on the prototype bridge. `index.html` is unchanged; fictional data only.

## Delivery planning update — 2026-12-13

The global delivery planner now runs in React at `/deliveries`, with stable ordered stops, manual kilometers/transport estimate and simulated dispatch/completion linked to case, dashboard and pipeline state. Existing positional routes normalize to canonical order IDs; no Mapy.com API, geocoding or real delivery action is enabled. Cloud commands use authenticated server validation and revision CAS. See [delivery migration and limits](docs/DELIVERY_MIGRATION.md). General settings/suppliers and standalone-order management remain on the prototype bridge. `index.html` is unchanged; fictional data only.

## Purchasing update — 2026-12-13

The main purchasing overview now runs in React at `/purchases`, linking inventory replenishment, case proposals and manual drafts. It includes source/status filters, possible-overlap warnings, separate simulated approval/receipt and authenticated server commands with revision CAS. Overlaps use explicit material/unit IDs; nothing is automatically merged or ordered. Receipt leaves stock unchanged. See [purchasing migration and limits](docs/PURCHASING_MIGRATION.md). Global logistics, general settings/suppliers and standalone-order management remain on the prototype bridge. `index.html` is unchanged; fictional data only.

## Inventory update — 2026-12-13

The stock screen now runs in React at `/inventory`, with search/filters, minimum-stock warnings, explicit material-to-case links and unapproved fictional replenishment proposals. Per-case shortages share calculation rules; no shared reservation, stock movement or source-system sync is implied. Cloud proposals use authenticated server commands and revision CAS. Global purchasing/logistics and standalone orders still use the prototype bridge. See [inventory migration and limits](docs/INVENTORY_MIGRATION.md). The next v0.8 slice is global purchasing, then logistics/settings. `index.html` remains unchanged.

## Case and calculation update — 2026-12-13

Quotation-linked calculations and all six case-detail sections now run in React at `/cases/[quoteId]`, with stable command IDs, exact decimal totals, simulated approval revisions and validated workflow transitions. Supabase case writes use a session-scoped command endpoint with optimistic concurrency; the full JSON snapshot remains temporary demo debt, not production approval enforcement. General stock/purchasing/logistics and standalone orders still use the prototype bridge. Fictional data only; `index.html` remains unchanged. See [implementation, corrections and tests](docs/CASE_MIGRATION.md). The next v0.8 slice is global inventory/purchasing, followed by logistics/settings; no milestone commitment is implied.

## Supabase foundation update — 2026-12-12

The repository is pushed and the fictional-data demo is hosted on Vercel. Supabase email/password login, server-only cookie sessions, per-account fictional tenants/memberships, RLS and versioned cloud snapshots are implemented. The original HTML is unchanged. The snapshot schema is temporary prototype compatibility debt; normalized business records, company collaboration, full role management, audited approvals and live integrations remain planned. Production cloud configuration is separate from preview local-demo mode. See [Supabase implementation and security limits](docs/SUPABASE.md). Earlier sections below are historical audit/planning records, not the current deployment status.

Proposal after the v0.7 audit, 2026-12-11. No rewrite, deployment, repository creation, or live integration is part of this documentation task. These milestones adapt the user's proposed sequence; they are not estimates or commitments. See [PRODUCT.md](PRODUCT.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

## Update — inbox, AI connection and deployment planning (2026-12-12)

The React inbox is implemented at `/inbox`, preserving provider filtering, local drafts, simulated reply approval and quote handoff. Stable demo mail IDs and validated commands replace direct component/index mutations; the remaining prototype bridge is unchanged on disk. Optional OpenRouter/Chat Completions-compatible AI is server-configured, fictional-context-only and restricted to explicitly enabled local development. It is not a production AI integration. No credentials were supplied and no real provider calls were made.

See [inbox migration](docs/INBOX_MIGRATION.md), [AI setup and limits](docs/AI_CONNECTION.md), and [cloud deployment plan](docs/DEPLOYMENT.md). Hosting remains a proposal; no push, deployment, paid resource or database was created.

## Progress — first v0.8 slice

The shell, today dashboard, pipeline board/list, and simulated global assistant now run in Next.js/React/TypeScript. Tailwind is configured without preflight to preserve the original CSS. Typed demo state, Zod validation, and decimal net aggregation are implemented; other workflows remain in the temporary `/prototype` bridge. Both use a separate fictional v0.8 sandbox, with no automatic v0.7 import. Original `index.html` is unchanged. The subsequently authorized dashboard polish adds a responsive assistant dock/modal, mobile navigation disclosure, clearer action hierarchy, linked metrics, pipeline scrolling controls and improved text contrast. Original references are preserved alongside separate polished snapshots.

The source audit below describes the original v0.7, not the current scaffold. See [README.md](README.md), [baseline evidence](docs/BASELINE.md), and [design review](docs/DESIGN_REVIEW.md) for implemented scope, commands, limitations and the next polish backlog. This is the first slice, not completion of the full v0.8 milestone.

## Milestones and release gates

| Milestone             | Objective and incremental work                                                                                                                                                                                          | Exit criteria                                                                                                                                                      |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Baseline / v0.7 audit | Retain original; document behavior/defects; capture browser baseline before implementation                                                                                                                              | Plan reviewed; screenshots/interaction fixtures recorded; intended behavior distinguished from defects                                                             |
| v0.8                  | Next.js/React and TypeScript with fictional data. Extract domain rules and demo repository interface, then shell/tokens and screen slices: overview/inbox → quotation/case → stock/purchases → deliveries/settings/chat | Workflow/visual parity, reduced motion and keyboard review; type/build checks and characterization tests pass; original remains runnable                           |
| v0.9                  | GitHub repository, CI, hosted fictional-data demo; choose hosting and isolate preview/staging configuration                                                                                                             | Reproducible build, HTTPS demo, CI and rollback; no credentials/real data; clear simulation labels                                                                 |
| v0.10                 | PostgreSQL/Supabase migrations, authentication, sessions, stable IDs, versioned quotes, validated database repositories                                                                                                 | Persistence/session tests; server validation and transactions; tenant keys/membership foundations already present; fictional data only                             |
| v0.11                 | Complete multi-company permissions, RLS, private storage, audit, approvals/outbox and job isolation                                                                                                                     | Two-tenant negative tests across all paths pass; no browser secrets; restore/access review completed; security gate explicitly accepted before real data           |
| v0.12                 | Live AI chat, authorized retrieval and isolated public web research                                                                                                                                                     | Source-linked answers and scoped tools; injection/isolation tests; budgets/rate limits; explicit approval enforced; no autonomous sends/purchases                  |
| v0.13                 | Real email adapters, one at a time; choose the first supported connection with the partner; support multiple accounts and arbitrary providers through verified adapters                                                 | Read-only sync verified first; deduplication/revocation/reconciliation; approved sends in controlled accounts; other providers visibly disconnected                |
| v0.14                 | Mapy.com geocoding/routing; ordered stops and distance estimates; reconcile delivery pricing                                                                                                                            | Provider requirements verified; failures/manual fallback tested; route and quotation charges clearly reconciled                                                    |
| v1.0                  | First controlled commercial pilot for Dřevo Smutný                                                                                                                                                                      | Partner acceptance, security/access review, financial-policy validation, monitoring, restore/rollback drill, support ownership, pilot limits and go/no-go approval |

Adjustments: design tenant-aware schema in v0.10 rather than retrofit it in v0.11. Block real data until v0.11 passes. Approvals and durable jobs precede real sends and supplier orders. Logistics can be developed with mocks alongside mailbox work after security foundations. One agreed mailbox connection can serve the first pilot; the account model supports multiple addresses and providers without a fixed three-provider limit.

Inventory/purchasing is a workstream across milestones: mock parity in v0.8, transactional movements/reservations and approval records in v0.10–v0.11, read-only source-system reconciliation after v0.11, and approved supplier ordering only after vendor interfaces and execution safeguards are verified. SB Complete/Shoptet scope requires discovery, not an implied v1.0 commitment. If no supported inventory interface exists, agree an explicit manual workflow and source of truth before pilot.

## Method and rollback

1. Preserve and hash the HTML. Record browser artifacts using clean fictional localStorage. Create parity checks from the product inventory.
2. Build alongside the original. Copy CSS/tokens first; selectively introduce Tailwind/primitives. Do not re-theme during the port.
3. Extract typed domain rules with characterization tests and a validated demo repository adapter. Port one screen slice at a time; avoid mutable globals shared between implementations.
4. Route demo users to migrated slices only after parity review. Keep the standalone reference runnable. Its localStorage schema is not production-ready.
5. Add database repositories behind the same domain interfaces after authentication foundations. Test migrations on disposable fixtures and staging first.
6. Add integrations behind per-tenant feature flags, read-only first; external writes require concrete human approval, audit, and recovery controls.

Do not silently import browser demo records into a real tenant. Any future import must be requested, validated, tenant-scoped, deduplicated, and previewed. After production writes begin, rollback means reverting application versions or disabling connectors while preserving committed records/audit. Do not fall back to writable localStorage for production recovery. Use compatible migrations, tested backups, and reconciliation of provider effects.

## Testing strategy

### Audit checks performed

Static review and a temporary isolated Node VM harness exercised the actual extracted script with synthetic DOM/storage. All assertions passed. This establishes selected code-path behavior only, not browser/security assurance. No maintained framework or test files were added.

The first email's default quotation provides a deterministic fixture:

| Value            | Expected v0.7 result                                                      |
| ---------------- | ------------------------------------------------------------------------- |
| Lines            | 22 m² modřín at 890 Kč; 2 screw packs at 350 Kč; 42 km transport at 20 Kč |
| Purchase cost    | 14,584 Kč                                                                 |
| Net sale         | 21,120 Kč                                                                 |
| Gross difference | 6,536 Kč                                                                  |
| VAT at demo 21%  | 4,435.20 Kč                                                               |
| Gross sale       | 25,555.20 Kč                                                              |
| Margin           | 30.9% displayed                                                           |
| Shortages        | 10 m² modřín; 2 screw packs; none for transport service                   |

Initial dashboard: 3 pending emails, 6 active pipeline cases (3 emails plus 3 independent orders), 2 low-stock products, 2 route stops. At 42 km, the standalone delivery calculator shows 840 Kč net and 1,016.40 Kč gross. UI output uses Czech separators and spacing.

### Domain and database coverage

Use a TypeScript unit runner such as Vitest for pure rules, PostgreSQL/Supabase integration tests for constraints/RLS/transactions, and Playwright for browser workflows. Choose versions during implementation. Test observable rules and failures, not component internals.

- Financial: fractional quantities, zero net, allowed/forbidden negative amounts, malformed/non-finite values, repeated products, service lines, rounding boundaries, margin vs markup, tax snapshots, transport and revision locks. Derive decimal expectations from the agreed accounting policy.
- Inventory: sequential allocation across repeated lines, concurrent reservations, partial receipt/cancellation/release, retry-safe movements. Characterize demo receipt-without-stock-change, then deliberately replace that expectation when inventory becomes real.
- Workflow: valid/invalid transitions; idempotent email-to-quote and quote-to-order; separate purchase/quote approval; no case purchases before acceptance; authorized readiness overrides with reasons; delivery prerequisites; consistent pipeline counts/values.
- Persistence: tenant-aware foreign keys and constraints, stale-version rejection, atomic approval/outbox, migrations from preceding version, restore, malformed demo storage, and surfaced save failures.
- Security: tenant A cannot read, change, search, export, download, subscribe to, enqueue work for, or retrieve via AI tenant B's data. Include anonymous users, removed members, lower roles, workspace switches, revoked connectors, privileged workers, guessed IDs, and signed links.

### Browser regression matrix

Start with clean fictional fixtures, then authenticated staging after v0.11. Assert durable state as well as visible feedback.

| Scenario       | Expected observations                                                                                                                                |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inbox/replies  | Filters select correct message; edits survive navigation/reload; simulated approval updates pending count; no external send                          |
| Quotation      | Email reuses one quote; edits update totals/shortages; invalid/empty lines block approval; approved version locks and exports without internal costs |
| Confirmation   | One linked order despite repeated clicks; case/dashboard agree; acceptance evidence required in production                                           |
| Purchasing     | Correct shortage proposals once; independent approval; receipt/readiness explicit; no external order without approved payload                        |
| Delivery       | Stops/distance save and reload; dispatch/delivery update pipeline; completion removes stop; demo quote transport remains independent                 |
| Pipeline       | Seven phases, search/filter, board/list parity, links and unpriced cases; phase changes follow commands                                              |
| Case detail    | Six sections, notes, history, linked records, filenames, valid HTML download; standalone-order limitations documented                                |
| Assistant      | Global open, shortcuts, Enter/Escape, clear/persist, module links; demo states lack of AI/web; live mode enforces scoped tools and approvals         |
| Settings/reset | Demo integrations disconnected; suppliers under Settings; reset confirms/restores fixtures without stale selections                                  |

### Visual and accessibility baseline

Capture overview, inbox, populated quotation/case tabs, board/list, stock, purchase approval, logistics, settings, and chat open/closed at 1440×900, 1024×768, 768×1024, and 390×844. Include empty, warning, loading, failure, and long-Czech-text states as available. Check navigation around 760px and chat layout around 1450px.

Compare screenshots with controlled fonts, fixtures, dates, and animation timing. Check spacing, typography, tokens, radii, focus indicators, horizontal overflow, responsive navigation, and chat occlusion. Run keyboard review and automated accessibility checks; verify labels, focus management, live feedback, contrast, zoom, and reduced motion. Existing focus styles and motion preferences alone do not prove accessibility.

### Adapters and AI

Mock provider contracts in CI. Cover token expiry, denied scopes, disconnection, throttling, duplicate/out-of-order webhooks, cursor reset, outages, attachment limits, and ambiguous sends. Use opt-in sandbox checks for real contracts; never send customer emails in general CI.

AI checks include authorized/denied retrieval, malicious email/web instructions, unsupported claims, source attribution, private data excluded from web queries, tool validation, cost/time limits, and blocked execution without approval. Changed recipients, totals, attachments, or content invalidate approval. Test restart/retry behavior with fake providers before controlled external trials.

### CI and pilot readiness

From v0.8 run type checking, lint, build, domain tests, and critical browser flows per change. From v0.10 add migrations/transactions/database checks; from v0.11 require tenant/authorization/approval tests. Add visual comparison for UI changes and adapter contracts for connector changes. Security/workflow checks are release gates.

Before v1.0, complete partner acceptance of inquiry → reviewed quotation → acceptance → material procurement → delivery with both shortage/in-stock cases. Exercise revoked access, failed/uncertain sends, restore, rollback, and degraded providers. Assign ownership for alerts, failed jobs, reconciliation, support, and incidents. Measure synchronization lag, errors, queue age, AI cost, and workflow latency using redacted telemetry; agree pilot thresholds before go-live.

## Current next steps

1. Delivery/mail/assistant schemas and the first application release are deployed. The additive workspace-audit schema is installed and this release adds its Settings history; complete hosted fictional-account acceptance; no bulk account conversion/reset.
2. Continue v0.10 in bounded slices: assistant conversation persistence and server commands are now implemented locally alongside messages/drafts/accounts and explicit quotation source links. Define inventory source-of-truth and allocation/receipt rules before implementing transactional stock movements/reservations; current receipt still leaves stock unchanged.
3. Continue v0.11: workspace-save audit metadata is implemented in this slice; multi-company permissions, private storage and action-specific audit/payload-bound approvals/outbox remain before real records or integrations.
4. Add scoped live AI, one read-only mailbox provider first, then mapping integration and controlled pilot acceptance under the gates above.

The v0.8 React screen migration and prototype retirement are complete. Milestone numbers are workstreams, not proof that all exit gates have passed; full hosted/security acceptance remains distinct from local/fake-provider tests.
