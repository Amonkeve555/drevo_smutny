# Normalized delivery plans and stops — 2026-12-13

Hosted schema update — 2026-12-14: the delivery, mail and assistant migrations are installed in the existing authorized Supabase project, with versions aligned to hosted history. Metadata checks confirmed all seven new tables have RLS; public workspace RPCs are security invokers with anonymous execution denied. At installation verification all three conversion counts were zero; no account was bulk converted/reset. Earlier local-only status below records the implementation stage. Application rollout and human signed-in acceptance are tracked separately.

Assistant persistence update (2026-12-13): cloud code now uses `AssistantRepository` over the preceding repositories, with stable conversation turns and authenticated rule-based question/clear commands. Delivery/mail/assistant migrations remain local. See [current scope, rollout and limits](ASSISTANT_RECORDS.md); earlier runtime descriptions below record preceding slices.

Mail persistence update (2026-12-13): cloud code now uses `MailRepository`, extending the earlier repositories with messages, drafts, multiple optional accounts and explicit source-message FKs. The inbox filters by recipient address; providers are unrestricted labels. The delivery/mail migrations remain local until separately installed. See [current scope, rollout and limits](MAIL_RECORDS.md); earlier runtime descriptions below record preceding slices.

## Implemented scope

Cloud persistence uses `DeliveryRepository` and the `get/migrate/save/reset_delivery_workspace` RPCs. The repository extends the existing quotation/order and supply records; React screens, domain commands and fictional workflow stay the same. Local/preview mode retains the isolated demo repository.

| Table | Authoritative content after conversion |
| --- | --- |
| `bh_delivery_plans` | One `default` plan per tenant, exact manual distance as a decimal string |
| `bh_delivery_stops` | Ordered unique order IDs with tenant-scoped plan/order foreign keys |

There is one existing workspace route, without dates, vehicles or scheduling. Stop identity is the explicit plan/order pair; no customer-name matching is used. Delivery address, current status and existing demo delivery history remain on the linked order/case records. This slice does not introduce an immutable dispatch/address history, mapping provider, geocoding, optimization or real delivery action. Manual distance and its demonstration estimate remain independent of approved quotation transport lines. Stock remains unchanged.

## Conversion and concurrency

Migration `supabase/migrations/20261213204118_delivery_records.sql` adds the tables/RLS, scoped RPCs and `bh_record_workspaces.delivery_version`. **It is prepared locally, not installed on hosted Supabase in this task.** Install it before deploying the new application. Schema installation alone does not convert or reset existing workspaces.

On first authenticated load, conversion accepts all three previous formats: original fictional snapshots, quotation/order records and supply records. It preserves current manual distance and canonical stop order; older numeric routes are normalized to stable order IDs by the existing adapter. Existing ineligible legacy stops are retained for review rather than silently removed or dispatched. Unsupported distances (outside 0–1,000,000 km or over four decimal places) fail conversion without changing source records.

Conversion writes supply/core/logistics together in one transaction, removes `route`, `routeOrderIds` and `km` from residual JSON and advances the shared revision once. The assembled API response reconstructs those fields for the existing screens; numeric route indexes are only an adapter projection. Email/drafts and assistant conversation remain residual JSON. Repeated conversion is idempotent; stale conversion rereads current state with bounded retries.

All saves/reset use authenticated membership and the same workspace revision lock/CAS. Missing order references, duplicate orders/positions, gaps, negative/invalid distance and conflicting writes cannot partially update a route or core records. Tenant is derived from database authentication, never supplied by the caller. Tables permit member SELECT under RLS; direct writes, anonymous calls and arbitrary-tenant private helpers are denied. Viewer writes and revoked membership remain blocked by existing authorization.

Older snapshot/business/supply writers fail closed after conversion, including old supply migrate/reset RPCs. Do not roll back to an older writer for a converted workspace or restore route JSON. Recovery requires a compatible forward fix. Old open tabs may need to preserve unsaved text and refresh. Provider failures produce no success; the existing UI keeps failed drafts and pauses conflicting writes without browser-storage fallback.

Fictional reset deletes dependent stops before resetting orders and restores the default route in the same transaction. Account, tenant and conversion markers remain. Existing reviewed-hash/origin/revision checks at the reset endpoint remain intact.

## Security limits and rollout

This is fictional persistence, not completion of v0.10/v0.11. Domain command endpoints still validate planning/dispatch/completion prerequisites, signatures and expected lists. Whole-workspace compatibility writes remain demo debt and can bypass command-level workflow rules; these RPCs are not production approval authority or an audited execution system. Durable approvals/outbox, comprehensive roles/audit, stock movements/reservations and real integrations remain separate roadmap work.

Before rollout, install the additive schema, then publish the application. Do not bulk convert hosted accounts as a test. Human hosted acceptance must verify login, first load/conversion, stop order/manual distance, save/reload and reset on fictional records. This task does not install hosted schema, publish, send messages, dispatch a real delivery or access real business records.

## Validation

The new database tests execute all four actual migrations in embedded PostgreSQL. They cover all three conversion formats, stable IDs after order-array reordering, exact distance, stale/racing cutover, idempotency, concurrent/null revisions, old-writer denial, two-tenant read/reference denial, direct/private/anonymous/viewer denial, atomic malformed-payload rollback, simulated dispatch/completion and dependent-FK reset. Adapter tests cover provider failure, unexpected revisions and bounded retries. Existing cloud browser tests run against fake Auth/Data APIs backed by the same SQL; they do not prove hosted-user acceptance. See [validation evidence](VALIDATION.md).
