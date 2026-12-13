# React inventory migration — 2026-12-13

Retirement update (2026-12-13): the HTML and `/prototype` runtime are removed after React-only workflow verification. Any earlier bridge/original capture instructions below describe historical migration behavior. See [current retirement scope and recovery](PROTOTYPE_RETIREMENT.md) and [active regression policy](BASELINE.md).

## Implemented

`/inventory` replaces the served stock screen. Main/mobile navigation, dashboard stock links, the assistant's stock destination and legacy `tab:3` links all lead to React. `/prototype?view=stock` redirects to it. The standalone `index.html` remains unchanged.

The graphite/indigo workspace includes an overview, minimum-stock warnings, search by material/supplier/quote/customer, four filters, and a material detail selected by stable catalog ID (`?product=larch-decking`). On narrow screens the table scrolls internally and selecting a material moves keyboard focus and the viewport to its detail. The shared assistant, mobile navigation and reduced-motion behavior remain available.

Four fixture products have recorded stock. Screw packs are purchasable catalog material without stock records and are explicitly marked **Bez evidence**, rather than silently inventing stock. The delivery service is excluded. Metrics count records/cases; quantities with different units are never added together.

## Case relationships and shortage meaning

`src/domain/inventory.ts` projects each quote's material lines through the same `caseShortages` function used by calculation. Repeated product lines aggregate per quote with exact decimals, preserving sequential availability allocation. Case links are explicit quote/product IDs; standalone orders without item links never acquire inferred material requirements from customer/product names. Calculations and case material lists link back to the corresponding inventory detail.

Completed orders leave the active material projection. Ready/in-transit cases remain linked with **Materiál ručně ověřen**, and do not count as unresolved shortages. Draft and sent quotations remain visible as potential demand, with their actual state shown. Each case is estimated independently: multiple cases may refer to the same stock. This is not a shared reservation or a global purchasing allocation. Receipt still leaves fixture stock unchanged, and there is no stock consumption on delivery.

## Replenishment and persistence

**Připravit doplnění (demo)** creates an unapproved proposal for `minimum - stock`, with product ID, exact quantity, unit, catalog supplier and deterministic `stock-minimum-[productId]` ID. It does not send an order, approve a purchase or change stock. Proposal IDs prevent repeat clicks/reloads from duplicating the same stock-minimum proposal, even after it is marked received. A new replenishment cycle will need real inventory movements and reconciliation; it is deliberately not simulated by inventing increased stock.

Unlike the original shortcut, the catalog determines the supplier instead of always choosing supplier A. The UI shows saved feedback and an explicit link to the remaining legacy purchase list. Failed saves show a visible error and never claim success. Corrupt local snapshots block mutation and remain untouched.

This proposal is separate from case procurement and older free-text manual purchases. It can overlap them; the UI asks staff to compare proposals before any approval. No relationship is inferred from free-text purchase names. Production will need demand allocation and consolidation.

Local mode applies a validated command against the latest snapshot. Cloud mode uses `POST /api/inventory` with the expected revision. A shared server command handler (also used by cases) enforces origin, verified session, bounded JSON, strict command input and current revision; the existing database save RPC rechecks membership and atomically compares the revision. The server computes amount, supplier and approval status, so clients cannot supply them. Cloud failures/conflicts pause writes without localStorage fallback.

The existing full-snapshot endpoint/RPC is still temporary fictional-demo compatibility. It is not authoritative production approval enforcement. No database migration, real business data import, external integration or hosted AI activation belongs to this slice.

## Baseline and tests

Before implementation, the original four-viewport workflow and its 48 screenshot references were verified, including stock. A supplemental interaction assertion characterizes original low-stock replenishment: 48 m² draft, unchanged 12 m² stock. Original references are never replaced.

Four new React inventory references live under `tests/baseline/inventory/`, separate from original/dashboard/case snapshots. Normal tests only compare them. Intentional capture:

```sh
INVENTORY_VISUAL_CAPTURE=1 npx playwright test tests/e2e/inventory.spec.ts
```

Inspect all changed images before accepting a capture. Unit coverage includes repeated fractional quantities, explicit links, service exclusion, unknown stock, completed/manual-ready cases, proposal idempotency, invalid payloads, anonymous/foreign-origin denial and stale saves at both command and database boundaries. Browser checks cover filtering, keyboard/detail focus, assistant access, overflow, Axe contrast, case/legacy handoffs, failed storage, corrupt snapshots and persistence. Cloud checks use a local fake Supabase provider; they do not prove a new hosted user workflow. See [validation](VALIDATION.md).

## Next slice

Migrate the global purchasing list and reconcile minimum-stock proposals with case proposals. Then migrate logistics/settings. Transactional stock movements/reservations, normalized tables, granular roles, durable audit and payload-bound human approvals remain prerequisites for real inventory and supplier writes.
