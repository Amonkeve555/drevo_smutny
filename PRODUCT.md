# Untangle — Product specification

Untangle is the name of the public website and the signed-in application. The selected company name is independent of the product identity. Earlier release notes preserve the historical name. See [visual identity and motion](docs/UNTANGLE_LANDING.md).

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

Status: audit and migration proposal, 2026-12-11. Milestones are proposals, not delivery commitments. See [ARCHITECTURE.md](ARCHITECTURE.md), [ROADMAP.md](ROADMAP.md), and [AGENTS.md](AGENTS.md).

## Update — inbox, AI connection and deployment planning (2026-12-12)

The React inbox is implemented at `/inbox`, preserving provider filtering, local drafts, simulated reply approval and quote handoff. Stable demo mail IDs and validated commands replace direct component/index mutations; the remaining prototype bridge is unchanged on disk. Optional OpenRouter/Chat Completions-compatible AI is server-configured, fictional-context-only and restricted to explicitly enabled local development. It is not a production AI integration. No credentials were supplied and no real provider calls were made.

See [inbox migration](docs/INBOX_MIGRATION.md), [AI setup and limits](docs/AI_CONNECTION.md), and [cloud deployment plan](docs/DEPLOYMENT.md). Hosting remains a proposal; no push, deployment, paid resource or database was created.

## Implementation update — first v0.8 slice

The shell, today dashboard, pipeline board/list, and simulated global assistant now run in Next.js/React/TypeScript. Tailwind is configured without preflight to preserve the original CSS. Typed demo state, Zod validation, and decimal net aggregation are implemented; other workflows remain in the temporary `/prototype` bridge. Both use a separate fictional v0.8 sandbox, with no automatic v0.7 import. Original `index.html` is unchanged. The subsequently authorized dashboard polish adds a responsive assistant dock/modal, mobile navigation disclosure, clearer action hierarchy, linked metrics, pipeline scrolling controls and improved text contrast. Original references are preserved alongside separate polished snapshots.

The source audit below describes the original v0.7, not the current scaffold. See [README.md](README.md), [baseline evidence](docs/BASELINE.md), and [design review](docs/DESIGN_REVIEW.md) for implemented scope, commands, limitations and the next polish backlog. This is the first slice, not completion of the full v0.8 milestone.

## Purpose

Business Hub is a unified operational workspace for Czech small and medium-sized businesses. Dřevo Smutný, a timber retailer, is the first design partner. Connect existing systems and help staff move from customer inquiry through quotation, purchasing, and delivery without replacing every source system.

Use Czech for the application and English for technical documentation. Preserve graphite/indigo styling, restrained motion, simple navigation, and progressive disclosure. Operational context belongs in the order detail; integrations belong under Nastavení. The global assistant remains available across modules.

## Audited baseline: v0.7

The directory contains only `index.html`, a 54,600-byte standalone Czech HTML prototype. It is not a Git repository. All styling, fixtures, rendering, and behavior are inline. There is no package manifest, server, database, authentication, build process, or test suite.

All records are demonstration data. No email, purchase order, API request, live AI inference, or map request is sent. A locally generated quotation HTML download works. State persists in this browser under localStorage key `businessHubV07`.

| Area           | Implemented behavior                                                                                                                      | Boundary                                                                    |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Přehled        | Pending email, active case, low-stock, route-stop counts; attention list; links to seven pipeline phases                                  | Derived from local state; no reporting backend                              |
| E-maily        | Three example messages labeled Gmail, Outlook, Seznam; provider filter; editable suggested replies; simulated approval; create/open quote | No mailbox, threads, attachments, synchronization, or AI generation         |
| Zakázky        | Order list, manual creation, five-state selector; linked orders open case detail                                                          | Standalone orders lack full case detail; arbitrary state changes allowed    |
| Kalkulace      | Six-entry fictional catalog; quantities, costs/prices, line totals, shortages, gross difference, 21% VAT, gross total; add/remove lines   | Fixed catalog/rate; floating-point arithmetic; no reservations or revisions |
| Detail zakázky | Overview, communication, calculation, purchasing, delivery, documents; notes, events, margin sidebar                                      | Available for quotation-linked cases; editable local history                |
| Průběh zakázek | Board/list, search, phase filter, counts, net values, detail links; dashboard integration                                                 | Derived phases, no dragging; unpriced records excluded from values          |
| Sklad          | Four stock fixtures, minimum thresholds, replenish shortcut                                                                               | No movements, reservations, editing, or reconciliation                      |
| Nákup          | Manual, low-stock, and quote-shortage proposals; simulated approval and case receipt                                                      | Receipt does not increase inventory; no external purchase order             |
| Rozvozy        | Stop selection, manual distance and delivery charge, local save; case dispatch/delivery                                                   | Static SVG; no geocoding, routing, optimization, or capacity scheduling     |
| AI asistent    | Global panel, shortcuts, keyword-based summaries, module links, saved conversation                                                        | No model or web access; legacy assistant view remains in source             |
| Nastavení      | Seven integration information cards, supplier directory, demo reset                                                                       | No connected accounts or operational integration settings                   |
| Dokumenty      | Attachment-name registry; downloadable demo HTML quote without purchase costs                                                             | No files, uploads, storage, PDF, or invoices                                |

Settings lists Gmail, Outlook, Seznam Email, Mapy.com, Shoptet, SB Complete, and OpenAI. These labels describe intended connections, not implemented or verified capabilities.

## Existing workflows

### Inquiry → quotation → order → delivery

1. Open a sample email, edit the suggested reply, and approve a simulated response. Reply approval and quotation approval are separate.
2. Create/open a quotation. The same email reuses its quotation. Defaults depend on fixture index; they are not extracted by AI.
3. Review delivery location, quantities, costs, and sale prices. Shortage calculation allocates stock sequentially across repeated product lines within the quote. Services need no stock; products without a stock mapping are unavailable.
4. Approve quotation: `Koncept` → `Nabídka odeslána`. Inputs lock; sending is simulated.
5. Simulate customer acceptance: `Nabídka odeslána` → `Zakázka potvrzena`. Create one linked order, initially `Čeká na sklad` if any line is short, otherwise `Připraveno`.
6. Prepare shortage purchases, then approve each separately. A per-quotation flag prevents creating proposals twice. Receipt records a flag only; stock is unchanged.
7. Manually verify material and mark ready. Add a delivery stop, dispatch, and confirm delivery. Completion removes the order from the route.
8. Review history, notes, communication, documents, and totals in case detail.

Order statuses: `Přijato`, `Čeká na sklad`, `Připraveno`, `V rozvozu`, `Dokončeno`. The general selector bypasses the case sequence. Production must authorize and validate transitions server-side.

Pipeline phases: `Poptávky`, `Kalkulace`, `Nabídky`, `Čeká na sklad`, `Připraveno`, `V rozvozu`, `Dokončeno`. Unlinked emails, quotation-linked cases, and standalone orders appear separately; customer-name matching is not inferred. A replied-to email can remain an inquiry: communication and sales progress are distinct.

### Replenishment and logistics

Low-stock replenishment proposes minimum minus current quantity. This is separate from case shortages and can overlap them. Manual purchases record product text, quantity, and one of two fictional suppliers. Production needs demand aggregation and allocation rules.

The route conceptually starts at Sivice; stops reference order indexes. Distance is manually entered. The demo charges 20 Kč/km plus assumed 21% VAT. The SVG does not reflect stops. Route distance does not update quotation transport lines.

## Pilot acceptance

The first commercial pilot should support authenticated company members, authorized inbox access, reviewed quotations, durable orders, material availability, explicitly approved purchasing, delivery planning, and contextual AI. Start with one validated mailbox provider while preserving the unified interface for subsequent adapters.

- Every business record and assistant retrieval is company-scoped; cross-company access fails.
- Cases retain explicit inquiry, quote-version, order, purchase, document, and delivery links.
- Staff review calculations, margin, VAT, transport, and stock before approval.
- Consequential external actions require explicit human approval of the concrete payload. AI can prepare drafts and proposals, but cannot approve or execute them autonomously.
- Approved quotations are immutable; edits create a revision requiring fresh approval.
- Retries and repeated clicks cannot duplicate orders, purchases, or external actions.
- Dashboard and pipeline reflect committed changes consistently.
- Existing Czech screens, visual identity, responsive behavior, and reduced motion pass baseline review.

Until authentication, tenant isolation, and security are implemented and verified, use fictional data only. Keep the public demo isolated from pilot records and credentials.

## Open decisions

Confirm pricing and VAT rounding with the partner and an appropriate accounting reviewer. The fixed 21% is a prototype assumption, not validated tax guidance. Decide quote expiry, revisions/rejection/cancellation, units and conversions, discounts, negative-margin approval, partial receipts/deliveries, returns, and transport pricing.

Identify the system of record for inventory, customers, prices, orders, and accounting before enabling writes. SB Complete connectivity is unknown; validate supported interfaces with its vendor. Determine roles, mailbox ownership, retention, and audit requirements. Advanced accounting, route optimization, and a general integration marketplace are not initial-pilot prerequisites.
