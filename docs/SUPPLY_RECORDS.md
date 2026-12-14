# Normalized products, suppliers and purchases — 2026-12-13

Assistant persistence update (2026-12-13): cloud code now uses `AssistantRepository` over the preceding repositories, with stable conversation turns and authenticated rule-based question/clear commands. Delivery/mail/assistant migrations remain local. See [current scope, rollout and limits](ASSISTANT_RECORDS.md); earlier runtime descriptions below record preceding slices.

Mail persistence update (2026-12-13): cloud code now uses `MailRepository`, extending the earlier repositories with messages, drafts, multiple optional accounts and explicit source-message FKs. The inbox filters by recipient address; providers are unrestricted labels. The delivery/mail migrations remain local until separately installed. See [current scope, rollout and limits](MAIL_RECORDS.md); earlier runtime descriptions below record preceding slices.

Delivery persistence update (2026-12-13): cloud code now uses `DeliveryRepository`, extending supply/core records with tenant-scoped plans/stops and exact manual distance. The new migration is local and must be installed before application rollout. Earlier route-in-JSON / `SupplyRepository` runtime descriptions below describe the preceding slice. See [delivery records and limits](DELIVERY_RECORDS.md).

## Scope

Cloud persistence now uses `SupplyRepository` and the `get/migrate/save/reset_supply_workspace` RPCs. The existing React screens, graphite/indigo design, fictional records and business transitions remain. Local/preview mode retains its isolated fictional repository. This extends [quotation/order persistence](BUSINESS_RECORDS.md), rather than replacing the application or its domain commands.

| Table | Authoritative content after tenant conversion |
| --- | --- |
| `bh_suppliers` | Two fictional supplier IDs, names, descriptions and directory categories |
| `bh_products` | Six catalog IDs, names, units, decimal price/cost, supplier FK, service flag and optional stock-balance snapshot |
| `bh_purchases` | Proposal ID, supplier, explicit source, case/revision/order links, simulated approval/receipt and request metadata |
| `bh_purchase_items` | One item per existing proposal: name/quantity snapshot, optional exact quantity/unit, explicit product and sealed quotation-line links |

Every primary/foreign key includes the tenant. Both current quotation lines and sealed revision lines also reference the tenant's product catalog. Decimal database values travel as strings; the compatibility adapter restores the existing number-based demo contract without changing the financial rounding rules. Current catalog metadata and supplier directory remain read-only; product/supplier CRUD is not included.

Stock quantities/minimums now live on product rows as imported balance snapshots. They are **not** a stock ledger, reservation or shared allocation. Purchase receipt remains a simulation and does not change stock. No purchase is sent externally.

## Explicit relationships and compatibility

`src/server/business/supply-records.ts` maps stable product/supplier/purchase IDs to typed records. Inventory, case calculations, manual purchase selection and the supplier directory consume the catalog assembled from database records. Positional product IDs/stock slots remain confined to the compatibility adapter; product lookup uses canonical IDs even if catalog rows are reordered.

A case purchase can reference its explicit quotation, confirmed order, commercial revision and archived line. Resolved links must agree with the original IDs, product unit and order/revision. No relationship is inferred from a customer or material name. Only the two exact controlled fixture supplier labels map to directory IDs when importing older data. Unknown/free-text supplier/material/quantity/source IDs are preserved as snapshots, with unresolved FKs left null. They are never automatically merged. An imported unresolved source that later becomes resolvable can require deliberate reconciliation if its purchase has already been approved; immutable commercial content must not change silently.

Existing proposals remain separate headers with one item each. Multiple-line supplier purchase documents, pricing of purchases, real supplier contacts and accounting integration are future work.

## Transaction and cutover

Migration: `supabase/migrations/20261213193731_supply_records.sql`, created with Supabase CLI 3.6.0 and aligned to the hosted MCP migration version. It is installed in the existing authorized project `iqhuazzpyooqiyoqecbo`; metadata checks confirmed all four tables/RLS, scoped FKs and restricted grants. At installation verification `converted_supply_workspaces = 0`. The user authorized committing, pushing and deploying this slice after verification. It adds tables/RLS/FKs/functions and `bh_record_workspaces.supply_version`. A private tenant-creation trigger seeds only the fixed fictional catalog. Existing tenants also receive this catalog so product FKs are compatible with the previous deployed repository. Installing the schema does not convert or reset user workspaces.

On an authenticated load through the new application, the repository accepts either the original snapshot or the quotation/order record format. It reads current state, submits conversion with the expected revision, writes supply and core records together, removes `stock`, `purchases`, `products`, `suppliers`, `quotes` and `orders` from residual JSON, and advances the revision once. Actual existing balance values replace provisional fixture balances during conversion. Repeated conversion is idempotent. Racing writes cause bounded fresh reads, rather than overwriting newer state.

Residual JSON retains email/drafts, route IDs and their legacy projection, manual distance and assistant conversation. The assembled `/api/workspace` response remains a compatibility DTO. All existing cloud command endpoints share the new repository; canonical save responses keep IDs/defaults consistent.

Old snapshot and quotation/order writers lock the same revision row and fail closed after the corresponding conversion. Older open browser tabs may need to copy unsaved text and refresh. Do not remove conversion markers, restore stale JSON, fall back to writable browser storage or deploy an older writer for a converted tenant. Recovery proceeds through a compatible forward fix; reverse conversion is not implemented.

## Security and approval limits

RLS permits authenticated, non-anonymous members to read only their tenant. Direct table writes and internal arbitrary-tenant helper execution are revoked. Public RPCs use security-invoker wrappers; private privileged entry points derive actor/tenant from verified database authentication and membership, lock membership, require owner/operator for writes, and fix the operation. No service-role key or browser credential is added.

Saves use transactional workspace revision CAS. Invalid quantities, duplicate IDs, broken/mismatched tenant relationships and stale/null revisions cannot partially save. Approved purchase commercial payloads/items cannot change or disappear in an ordinary save; approval/receipt cannot move backwards. `recorded_by` identifies the authenticated writer who first persisted an approval, including imported demo approvals; it does not prove a historical human approver. Existing sealed quotation rules still apply.

The separately reviewed fictional reset remains an explicit exception: it clears dependent purchase references before resetting case records, restores fixtures, and retains account/tenant/conversion state. The API requires review hash, confirmation and current revision; the scoped reset RPC is still callable by an authorized member for their fictional workspace.

This remains a demo persistence boundary. Full-state compatibility writes can construct simulated approvals; durable action-specific authorization/audit/outbox, comprehensive role management, company collaboration, stock movements and real integrations remain roadmap gates. AI cannot authorize actions. No real business records, emails, paid AI calls or supplier orders were used in verification.

## Rollout and validation

Install the additive migration before publishing the new application. Keep existing application users on the old compatible writer until rollout; do not bulk convert hosted accounts as a test. Publishing/deployment is a separate step. After rollout, a human must verify real-account login, first load/conversion, fictional save and reload in the hosted app.

Automated validation uses actual migrations under embedded PostgreSQL and a fake Supabase Auth/Data API. It covers both old and new repositories, two-tenant denial, direct/private/anonymous/viewer denial, exact values, unresolved legacy text, explicit FKs, stale/racing cutover, approved-payload immutability, atomic failure, reset, and receipt without stock changes. Browser workflows include catalog/supplier links through a completed quotation/purchase/delivery flow. See [validation evidence](VALIDATION.md) for completed runs and hosted installation status.
