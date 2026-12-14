# Normalized quotation and order persistence — 2026-12-13

Assistant persistence update (2026-12-13): cloud code now uses `AssistantRepository` over the preceding repositories, with stable conversation turns and authenticated rule-based question/clear commands. Delivery/mail/assistant migrations remain local. See [current scope, rollout and limits](ASSISTANT_RECORDS.md); earlier runtime descriptions below record preceding slices.

Mail persistence update (2026-12-13): cloud code now uses `MailRepository`, extending the earlier repositories with messages, drafts, multiple optional accounts and explicit source-message FKs. The inbox filters by recipient address; providers are unrestricted labels. The delivery/mail migrations remain local until separately installed. See [current scope, rollout and limits](MAIL_RECORDS.md); earlier runtime descriptions below record preceding slices.

Current extensions: [supply records](SUPPLY_RECORDS.md) and [delivery records](DELIVERY_RECORDS.md). Cloud code now uses DeliveryRepository over supply/core records; the delivery migration is local and must be installed before application rollout. Earlier snapshot and repository descriptions below document the preceding slices.

## Scope and rollout status

This slice moves quotations, current quotation lines, sealed commercial revisions/lines and orders into tenant-scoped PostgreSQL tables. The React interface, fictional fixtures, business transitions and financial rounding policy remain unchanged. Other modules continue using a residual fictional JSON document; this is an incremental repository migration, not a complete production data-model rewrite.

The migration is `supabase/migrations/20261213125814_business_records.sql`, created with Supabase CLI 3.6.0 and aligned to the hosted migration version returned by Supabase MCP. The unchanged first migration was also renamed to match its existing hosted version `20261212195436`; no SQL content/history was rewritten. Code uses the new repository in cloud mode; local/preview mode retains the isolated fictional browser repository. The schema was installed in the existing authorized project and metadata/RLS/ACL/advisor checks completed. At schema-install verification, `converted_workspaces = 0`: no hosted workspace was bulk converted or reset. Conversion follows each authorized load after application rollout. Schema installation and code deployment are separate: applying the migration alone leaves the prior client working for tenants not yet converted. The first successful load through the new application converts that tenant's existing fictional data atomically. Do not deploy the code before installing the migration. The user also authorized application publication/deployment after verification. See [validation](VALIDATION.md) for completed local/hosted checks.

## Tables

| Table | Contents |
| --- | --- |
| `bh_record_workspaces` | Tenant conversion marker, schema version and migration timestamp |
| `bh_quotes` | Stable quotation/mail IDs, customer/subject/address, status, current commercial version, line sequence, notes and document/history metadata |
| `bh_quote_lines` | Stable line IDs, explicit product IDs/units, exact numeric quantity/cost/price and display position |
| `bh_quote_revisions` | Sealed address, commercial version, approval timestamp, CZK/tax/rounding snapshot and explicit simulation flag |
| `bh_quote_revision_lines` | Separate immutable commercial line snapshots for each sealed version |
| `bh_orders` | Stable order IDs/numbers, customer/address/status, creation-request metadata/history and optional FK to the specific confirmed quotation version |

Every key/relationship includes `tenant_id`. Order links reference `(tenant_id, quote_id, quote_version)`; no relationship is inferred from customer or material names. Units and decimals are stored explicitly. Current catalog identifiers/units remain the controlled fictional catalog; a live product/customer catalog and customer master records are separate work. Customers are commercial text snapshots in this slice.

`bh_demo_snapshots.state` retains mails, stock, purchases, route IDs/projection, kilometers and assistant conversation. Once conversion commits, its `quotes` and `orders` arrays are removed; the tables are authoritative for those entities. `events`, filenames and compatibility extras remain JSON metadata; no file upload/storage or immutable event audit is implied. `recorded_by` identifies the authenticated writer who persisted a simulated revision, including the actor performing an initial conversion. It is not evidence of the original human approver.

## Repository and compatibility boundary

`src/server/business/records.ts` validates and maps the existing typed domain state to/from records. Legacy mail/catalog/route positions are resolved at this boundary to stable IDs. SQL uses exact `numeric`; the adapter transports decimals as strings and restores the current number-based demo contract for existing domain code. It does not silently round amounts. Existing Decimal calculations remain the financial authority for the demo. CZK, 21% VAT and line-half-up-2 remain explicit fictional policy assumptions, not validated accounting/tax configuration.

`BusinessRepository` exposes load/save through an injectable RPC transport. All cloud domain command endpoints and the general workspace endpoint use this persistence boundary. Save responses carry canonical persisted state so assigned IDs/defaults do not diverge between client and database. Reset review hashes sort JSON object keys recursively; JSONB key reordering cannot invalidate an otherwise identical review, while content/array changes still do.

Public RPCs are `get_business_workspace`, `migrate_business_workspace`, `save_business_workspace` and `reset_business_workspace`. Public entry points are security invokers; privileged implementations are in the unexposed `business_hub_private` schema. Internal arbitrary-tenant read/write helpers have no authenticated execute grant. Authentication/anonymous checks, membership locks and current owner/operator permission checks run inside the write transaction. Clients cannot choose the tenant or an internal write mode.

The getter returns an assembled record envelope or the existing unmigrated snapshot. The server validates/normalizes that snapshot and submits conversion with its expected revision. The transaction locks the snapshot row, checks the revision, writes tables and removes the migrated arrays together, increments the workspace revision once, and records the marker. Failed conversion leaves the old document intact. Conflicting conversion is reconciled with bounded fresh reads; another successful conversion is idempotent and never replaces current records with an old candidate.

The original RPC names remain compatibility wrappers. Their privileged implementations also move to the private schema. Old writes continue for unmigrated tenants; after conversion they fail closed, preventing an older deployment from reintroducing stale arrays. An open older client may need to copy its unsaved text and refresh. There is no browser-to-cloud import and no automatic fallback to writable localStorage in cloud mode.

## Integrity, security and reset

RLS is enabled for every new table, including the marker. Authenticated non-anonymous members can read their tenant's rows; direct insert/update/delete grants are revoked. Writes serialize on the workspace revision with a final compare-and-swap, including stale/null rejection. Composite FKs prevent cross-tenant order/quotation revision relationships. Validation failures roll back the entire write, including residual JSON, current lines and order changes.

Ordinary saves cannot remove or change sealed revision headers/lines or change an already sealed quotation's source identity. The current sealed version cannot become a draft or change its address/lines; a new commercial revision is required. Orders must link to the current confirmed revision. Revision duplicates, invalid material units, missing source mails/stops, invalid numeric values and broken relationships are rejected by constraints/transaction checks.

The explicit fictional reset is a separate RPC. The Settings command still requires human confirmation of the reviewed canonical snapshot and the latest revision. This authorized simulation reset clears fictional quotation/revision records and restores fixtures while retaining tenant/login/configuration. It is deliberately an exception to retaining fictional sealed revisions; it is not an immutable production audit or permission to delete real approved documents. The reset RPC is permission-scoped but remains callable by an authorized member for their fictional workspace.

The compatibility write API still accepts a complete fictional business projection and can construct new simulated revisions. This slice does not implement production command-level authorization, durable external approval/outbox execution, per-record concurrency versions or complete role/company collaboration. Anonymous access, foreign tenants, viewers and revoked memberships are tested, but real data and integrations remain gated by the later security roadmap. A viewer cannot initialize an unconverted workspace; an authorized writer must convert it first.

## Deployment and recovery

1. Run static/domain/database checks and cloud tests against the isolated provider using the actual migrations; run the production React visual/workflow suite.
2. Install the schema migration in the existing authorized project. Verify tables, RLS/grants/functions and advisors without importing customer records or invoking real external actions.
3. Publish/deploy the reviewed application separately. Verify a human account's login/load/save/reload and first conversion in the hosted app. Other users' workspaces are not preemptively reset or bulk converted.
4. Conversion/write failures are atomic. Fix the forward application/migration path; preserve all committed rows/revisions. Do not drop tables, remove markers, restore an outdated pre-conversion snapshot or roll back to the old client after conversion. A deliberately reviewed reverse conversion would need to reconstruct the latest complete state from the tables before re-enabling legacy writes; that operation is not implemented here.

No new paid resource, service-role key, live AI, mailbox, purchase send or routing provider is required. The SQL architecture follows [Supabase RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security) and [function security guidance](https://supabase.com/docs/guides/database/functions).

## Related access update

The user separately authorized removing Vercel Authentication from production after creating Supabase accounts. Project protection is now `preview`; production landing/login return 200 without Vercel cookies, the inbox redirects to `/login`, and anonymous workspace API requests return 401. Application authentication/RLS are unchanged. Existing accounts still provision independent fictional companies; invitation email flows and shared-company membership UI remain separate work.
