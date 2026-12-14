# React delivery planning migration — 2026-12-13

Delivery persistence update (2026-12-13): cloud code now uses `DeliveryRepository`, extending supply/core records with tenant-scoped plans/stops and exact manual distance. The new migration is local and must be installed before application rollout. Earlier route-in-JSON / `SupplyRepository` runtime descriptions below describe the preceding slice. See [delivery records and limits](DELIVERY_RECORDS.md).

Retirement update (2026-12-13): the HTML and `/prototype` runtime are removed after React-only workflow verification. Any earlier bridge/original capture instructions below describe historical migration behavior. See [current retirement scope and recovery](PROTOTYPE_RETIREMENT.md) and [active regression policy](BASELINE.md).

## Implemented scope

The main delivery planner now runs at `/deliveries`. Main/mobile navigation, dashboard route links, the assistant destination and legacy `tab:5` links lead to React; `/prototype?view=deliveries` redirects there. Case delivery links include the stable order ID so the related record is highlighted. The standalone `index.html` remains unchanged.

The graphite/indigo workspace has an ordered stop list, manual up/down controls, per-order simulated dispatch/completion, an order search/status filter and explicit add/remove actions. A separate form saves manual kilometers and previews the demonstration transport price. The fixed departure point remains Sivice. No map, geocoding, routing, optimization, date/vehicle assignment or capacity scheduling is implemented. No Mapy.com API or other mapping service is called.

The planner shows standalone orders as well as quotation-linked cases, preserving their actual explicit relationships. A standalone order opens its remaining legacy detail/list through an adapter link; no case is inferred from customer names. Ineligible legacy stops remain visible for review/removal rather than being silently dispatched or discarded.

## Stable route references and compatibility

`routeOrderIds` is an optional canonical ordered list of stable order IDs in the fictional snapshot. Existing snapshots without it normalize from the old `route` order-index array, preserving order and deduplicating repeated positions. Order IDs are assigned by the existing compatibility adapter and persisted on the next successful command. Once present, canonical IDs are authoritative; numeric `route` remains a projection maintained at the adapter boundary. Reordering the orders array no longer changes the selected stops.

Both case commands and global delivery commands update these references consistently. Dashboard counts use the canonical list when available. Schema validation rejects duplicate/missing stable route references. The authenticated full-snapshot endpoint/RPC is still temporary demo debt, not a normalized tenant-safe delivery schema or authoritative audit ledger. Earlier writable application versions do not maintain the canonical field: rollback must disable incompatible writes or explicitly reconcile the route representation. The unchanged standalone prototype uses its own separate v0.7 storage.

## Commands and deliberate corrections

`src/domain/deliveries.ts` supplies pure projection/calculation rules and strict commands for distance, add/remove, absolute route reorder, dispatch and completion. Actions use stable order IDs plus the inspected order/address payload signature. Reordering requires the same stops exactly once and the expected existing order; repeating an already-applied reorder is a no-op. The signature is a comparison value, not an external approval token.

Only ready orders with a delivery address can be newly planned/dispatched. Quotation-linked orders must have an explicitly linked confirmed case. A mismatched order/approved-quote address is blocked for planning/dispatch, including the case command path; no approved commercial address is silently changed. Waiting orders require material verification in their source workflow. Dispatch additionally requires a planned stop; completion requires transit. Ready/in-transit/completed states feed the same dashboard and pipeline projections.

Case add/dispatch/completion delegates to the existing case commands and history. Standalone orders record a small demo delivery history. Repeated add/dispatch/completion does not duplicate stops/events. Completion removes the order from both canonical and numeric route projections. Transit stops cannot be removed, and an active delivery prevents route reordering. Individual unsent stops can still be added/removed. Add/remove/reorder snapshots are not an append-only route audit trail.

Local mode applies commands against the latest validated snapshot. Cloud mode uses `POST /api/deliveries`, the shared origin/session/bounded-JSON/strict-input checks and expected snapshot revision. The save RPC rechecks membership and atomically compares the revision at execution. Failed writes never claim success; unsaved/invalid distance stays visible and blocks dependent stop actions until saved or discarded. Cloud conflicts pause writes without localStorage fallback. No real notification, delivery commitment, inventory movement or external request is executed.

## Manual distance and transport estimate

Distance accepts zero, Czech decimal commas, up to four decimal places and a bounded nonnegative value. It is not recalculated when stops change. The demo charges 20 Kč/km, rounds net to two decimal places half up, then applies demonstration 21% VAT rounded half up. At 42 km this remains 840 Kč net, 176.40 Kč VAT and 1,016.40 Kč gross. This is a demo assumption, not validated accounting/tax policy.

This route-level estimate stays independent of quotation transport lines and approved prices. Saving kilometers does not reprice a quotation, reserve stock or confirm material availability. Before real operation, define the source of truth for delivery addresses, pricing, reservations and customer acceptance, and implement normalized records, durable approvals/audit and appropriate permission checks.

## Baselines and validation

Before implementation, the original workflow and 48 screenshot references were verified at four widths, including delivery planning. A supplemental original interaction test checks manual stop selection and saved distance without stock changes. Original HTML/references remain independent.

Four separate React planner references live under `tests/baseline/deliveries/`, at 1440/1024/768/390px. Normal tests only compare them. Intentional capture:

```sh
DELIVERY_VISUAL_CAPTURE=1 npx playwright test tests/e2e/deliveries.spec.ts
```

Inspect all changed images before accepting a capture. Unit coverage includes legacy normalization, stable references after order-array changes, exact estimates, invalid input, idempotency, stale/duplicate/missing stop rejection, readiness/address rules, case/standalone transitions and API authorization/revision denial. Browser scenarios cover Axe contrast, keyboard, reduced motion, overflow, assistant access, add/reorder/remove, dispatch/delivery, reload, case/dashboard/pipeline consistency, empty/unknown records, manual filters and retained failed distance edits. Cloud checks use a local fake Supabase provider; they do not prove a new hosted user workflow. See [validation](VALIDATION.md).

## Remaining migration

General settings/supplier and standalone-order management screens remain in the prototype bridge. Mapy.com integration is a separate future adapter task after security, provider and pricing requirements are verified; no credential setup is included here.
