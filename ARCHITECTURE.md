# Business Hub — Architecture and audit

## Durable simulation processing and recovery — 2026-12-14

Implemented for release: the next v0.11 slice adds exclusive timed claims, durable attempt/receipt history, bounded delayed retries and explicit reconciliation of interrupted/uncertain simulation outcomes. Processing still uses only a fixed database-backed simulation adapter, invoked by authenticated requests; no scheduled worker or live provider is enabled. Exact scope/version/hash, current roles and approval expiry are rechecked before effects. The previous direct simulation mutation is retired, and active/unknown outcomes must resolve before editing. See [processing, recovery and rollout boundaries](docs/OUTBOX_PROCESSING.md). Earlier entries below describe preceding slices.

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

Status: source audit and proposed target, 2026-12-11. The backend described below does not yet exist. See [PRODUCT.md](PRODUCT.md) for behavior and [ROADMAP.md](ROADMAP.md) for rollout and tests.

## Update — inbox, AI connection and deployment planning (2026-12-12)

The React inbox is implemented at `/inbox`, preserving provider filtering, local drafts, simulated reply approval and quote handoff. Stable demo mail IDs and validated commands replace direct component/index mutations; the remaining prototype bridge is unchanged on disk. Optional OpenRouter/Chat Completions-compatible AI is server-configured, fictional-context-only and restricted to explicitly enabled local development. It is not a production AI integration. No credentials were supplied and no real provider calls were made.

See [inbox migration](docs/INBOX_MIGRATION.md), [AI setup and limits](docs/AI_CONNECTION.md), and [cloud deployment plan](docs/DEPLOYMENT.md). Hosting remains a proposal; no push, deployment, paid resource or database was created.

## Implementation update — first v0.8 slice

The shell, today dashboard, pipeline board/list, and simulated global assistant now run in Next.js/React/TypeScript. Tailwind is configured without preflight to preserve the original CSS. Typed demo state, Zod validation, and decimal net aggregation are implemented; other workflows remain in the temporary `/prototype` bridge. Both use a separate fictional v0.8 sandbox, with no automatic v0.7 import. Original `index.html` is unchanged. The subsequently authorized dashboard polish adds a responsive assistant dock/modal, mobile navigation disclosure, clearer action hierarchy, linked metrics, pipeline scrolling controls and improved text contrast. Original references are preserved alongside separate polished snapshots.

The source audit below describes the original v0.7, not the current scaffold. See [README.md](README.md), [baseline evidence](docs/BASELINE.md), and [design review](docs/DESIGN_REVIEW.md) for implemented scope, commands, limitations and the next polish backlog. This is the first slice, not completion of the full v0.8 milestone.

## Evidence and limits

Inspected the complete `index.html` without modifying it. Baseline SHA-256: `7954cda5b9f15c05c6c47e53f42c00f615018758407d14027509f265b671feb6`. It has 68 long source lines, no external assets/URLs, network clients, dependency manifest, or build configuration. This directory is not initialized as Git.

Executed the extracted script in an isolated Node VM with stubbed DOM and in-memory localStorage. Checks passed for initial counts, first quote totals/shortages, quotation reuse, duplicate-confirmation protection, duplicate purchase-preparation protection, receipt leaving stock unchanged, case delivery/pipeline completion, twelve render branches, and simulated chat. The temporary harness is outside the project, not a maintained suite. Browser rendering, accessibility, provider behavior, and production security were not tested.

## Current architecture

The file contains CSS, static application shell, fixtures, HTML template renderers, and document-level click/input/change/keydown handlers. Numeric `tab` values select twelve render branches. `data-action` dispatches commands; `data-qfield`, `data-order`, and `data-stop` dispatch edits. `render()` replaces view HTML, refreshes chat, and saves state.

Mutable `s` contains mails, orders, stock, purchases, route indexes, distance, chat, and quotations. Navigation and filters are transient globals. Catalog, suppliers, integrations, and statuses are hardcoded. Quotations reference emails by array index; orders/purchases reference locally generated `N-1001`-style quote IDs. Routes reference order indexes. Case notes/events/document names initialize lazily during detail rendering.

| Code                       | Responsibility                                                 |
| -------------------------- | -------------------------------------------------------------- |
| `line`, `needs`, `totals`  | Defaults, within-quote shortage allocation, cost/net/VAT/gross |
| `quoteView`, `caseView`    | Calculations and six-section case workspace                    |
| `pipeRows`, `pipelineView` | Derived pipeline, filters, aggregate values                    |
| `answerChat`, `renderChat` | Keyword rules and global chat                                  |
| `logCase`                  | Local Czech-formatted timestamp and event text                 |
| `render`, event listeners  | Routing, HTML, mutations, simulated actions, persistence       |
| `save`                     | JSON write to `businessHubV07`; storage failures are swallowed |

Financial behavior: net = Σ(quantity × sale price); cost = Σ(quantity × purchase cost); VAT = net × 0.21; gross = net × 1.21; margin = (net − cost) / net, displaying zero for zero net. This is gross margin, not markup. Formatting rounds displayed values; accounting rounding is undefined.

## Debt and limitations

| Priority               | Finding                                                                                                               | Response                                                                         |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Before real data       | No identity, authorization, tenant keys, backend validation, or trustworthy audit                                     | Server services, tenant schema/RLS, permissions, append-only audit               |
| Before external writes | Client-editable demo approvals; no execution lifecycle                                                                | Payload-bound server approvals, outbox, deduplication/reconciliation             |
| High                   | Monolithic templates, globals, numeric routing                                                                        | Typed domain commands, module boundaries, incremental React routes/components    |
| High                   | Float currency, one assumed VAT rate, no quote versions                                                               | Exact arithmetic, rounding/tax policy, immutable revisions                       |
| High                   | No reservations or stock consumption; receipt changes only purchase flag; competing quotes see same stock             | Transactional movements/reservations; source-system reconciliation               |
| High                   | Arbitrary status selector; ready can override shortages; dispatch needs no planned stop                               | Server transitions and permissioned overrides with reasons                       |
| High                   | JSON parsing without schema validation; recovery covers invalid JSON, not malformed valid objects; silent save errors | Versioned validated demo snapshots and visible failures; database for production |
| Medium                 | Index relationships and length-derived IDs                                                                            | Stable IDs, tenant-aware foreign keys and uniqueness                             |
| Medium                 | General status selector saves without refreshing projections or logging history                                       | Central commands, cache invalidation, transition audit                           |
| Medium                 | Order copies delivery place; route and quotation charges independent                                                  | Define authoritative addresses and transport-charge ownership                    |
| Medium                 | Replenishment overlaps case purchases; purchase flag blocks recalculation                                             | Demand allocation and incremental shortage reconciliation                        |
| Medium                 | Full HTML replacement risks focus/unsaved form loss; reset leaves transient state                                     | Controlled inputs and tested routing/reset/focus                                 |
| Medium                 | Legacy assistant view and unused conversion branch                                                                    | Characterize active paths; remove dead paths after parity review                 |
| Medium                 | No backups, migrations, observability, concurrent editing, CI, deployment                                             | Introduce with staged release gates                                              |

## Security

LocalStorage is origin-readable, unencrypted, user-editable, and persistent on shared devices. `esc()` protects many text interpolations, but template HTML and trusted numeric/provider fields do not form a complete untrusted-data boundary. Do not feed real email HTML or arbitrary imported JSON into these renderers. No external integration exists in the demo.

Before real data:

- Authenticate server-side and validate every read/command against trusted membership and role data. Client tenant IDs alone are not authorization. Protect cookie-authenticated mutations against CSRF and validate origins.
- Put `tenant_id` on business records, joins, documents, connections, approvals, jobs, audit, and conversations. Use tenant-aware foreign keys/uniqueness and RLS for reads/writes. Test storage, search, queues, and AI retrieval as well as database access.
- Keep service-role credentials and provider secrets server-only. Encrypt connector credentials with managed keys, minimize scopes, rotate/revoke, and redact logs. Privileged workers must explicitly enforce tenant authorization despite RLS bypass.
- Treat email, files, web content, and model output as untrusted. Sanitize email HTML, block remote tracking by default, scan/limit attachments, and use private storage with short-lived authorized links.
- Enforce AI tool policies on the server; prompts cannot grant authority. Separate web research from private records and exclude confidential context from search queries. Provide source references and test prompt injection.
- Define retention/deletion, processors, data regions, and minimum necessary model/telemetry data before onboarding. Test backup restoration. This plan is not a compliance certification.
- Validate requests, set rate/size limits, verify webhooks and reject replays, check dependencies, and configure safe browser headers. Avoid logging tokens, full emails, or unredacted model prompts.

### Consequential-action approval

Persist each proposal with tenant, actor, connector account, recipients/supplier, exact content/lines, totals, attachments, payload hash/version, and expiry. An authorized human explicitly approves that concrete payload in Czech. A worker executes only that version after rechecking authorization and connection state. Edits/expiry invalidate approval; AI cannot approve itself.

Commit approval and outbox atomically. Use unique idempotency keys and append-only execution history with actor, time, entity version, and provider result. Track draft, pending approval, approved, sending, succeeded, failed, uncertain, cancelled, and expired states. Reconcile uncertain timeouts before retrying; providers may lack idempotency, so exactly-once external delivery cannot be assumed.

Reply, quotation send, and supplier purchase approval are separate. Customer acceptance needs evidence; do not infer it from AI output or a client flag. Demo buttons remain simulations until these safeguards exist.

## Proposed target

Start with the user's proposed Next.js/TypeScript, Tailwind and selectively styled shadcn/ui, PostgreSQL/Supabase, and server-side OpenAI/integration adapters. Verify package versions and current vendor requirements during implementation. Hosting remains undecided: evaluate Vercel for the web app and a durable worker runtime suitable for synchronization and IMAP connections.

Use a modular monolith, not microservices:

```text
Czech React workspace
        | authenticated requests
Next.js server -> domain services -> tenant-scoped PostgreSQL / private storage
        |                 |
        |         approvals + transactional outbox
        |                 |
authorized AI tools   durable workers -> provider adapters
        |
OpenAI + isolated public web research
```

Modules: overview/pipeline, inbox, cases/quotes, inventory, purchasing, deliveries, assistant, settings. Pure calculations/transitions must be independent of React, transport, and database libraries. Server commands validate tenant, role, inputs, entity version, and workflow prerequisites. Workers carry explicit tenant context, with checks before enqueueing and execution.

Illustrative future layout, not created during this audit:

```text
src/app/                  routes and server entry points
src/components/ui/        styled shared primitives
src/features/             module screens and client state
src/domain/               money, quantities, transitions, pipeline rules
src/server/               auth, tenancy, repositories, approvals, adapters, AI
src/workers/              sync, reconciliation, approved-action execution
supabase/migrations/      versioned schema and RLS
tests/                    domain, database, browser, adapter coverage
```

### Data model direction

- Identity: tenants, users, memberships, roles/permissions. Users can join multiple tenants; switching workspace changes caches and subscriptions.
- Sales: customers, cases, threads/messages, versioned quotes/lines, orders/lines, workflow events. Stable internal and provider IDs; reply status separate from sales progress.
- Supply: products, units, suppliers, locations, stock movements/reservations, purchase orders/lines, receipts. Free-text quantity is not authoritative.
- Logistics: delivery plans, ordered stops, deliveries, distance and charge snapshots; estimates distinct from approved prices.
- Platform: connections, sync cursors, approvals, outbox jobs, idempotency records, audit events, documents, conversations/messages, safely redacted AI tool metadata.

Use exact decimals or a deliberately specified minor-unit representation for money; quantities need separate precision. Persist currency, unit, tax rate, cost/price snapshot, rounding policy, and revision IDs. Validate tax configuration before pilot. Use transactions and optimistic concurrency for approvals, order creation, reservations, receipts, and transitions.

### Adapters

Mockable boundaries cover mailbox reads/sends, inventory, purchasing, routing, and AI tools. Settings is the integration management area. Start read-only, reconcile, and define the source of truth per field before writes.

Gmail, Microsoft Graph, Seznam IMAP/SMTP, Mapy.com, Shoptet, and SB Complete remain planned. Verify access, scopes, commercial terms, rate limits, synchronization, and recovery during implementation. Do not assume SB Complete has an API. Use supported incremental sync plus periodic reconciliation, stable provider IDs, tenant-scoped cursors, deduplicated webhooks, retry backoff, and visible connection health.

## Visual and functional preservation

Keep `index.html` as the immutable v0.7 reference. Establish browser screenshots, interaction traces, fictional fixtures, and business-rule characterization before extracting modules. Copy tokens/styles first; Tailwind/shadcn defaults must not redefine the identity. Port one screen/workflow slice with mock repositories, then replace persistence behind those interfaces.

Preserve `--ink: #202333`, `--muted: #73798a`, `--line: #e5e7ee`, `--accent: #5548ce`, `--paper: #f6f7fb`, system typography, desktop 242px sidebar, card geometry, graphite/indigo treatments, focus styles, subtle hover/entry/chat motion, and reduced-motion behavior. Compare desktop/mobile, scrolling tables/board, and chat. Correct documented security/correctness defects deliberately rather than freezing them as requirements.
