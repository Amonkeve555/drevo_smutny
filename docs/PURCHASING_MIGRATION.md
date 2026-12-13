# React purchasing migration — 2026-12-13

Retirement update (2026-12-13): the HTML and `/prototype` runtime are removed after React-only workflow verification. Any earlier bridge/original capture instructions below describe historical migration behavior. See [current retirement scope and recovery](PROTOTYPE_RETIREMENT.md) and [active regression policy](BASELINE.md).

## Implemented scope

The main purchasing overview runs at `/purchases`. Main/mobile navigation, the assistant destination and legacy `tab:4` links lead to it; `/prototype?view=purchases` redirects to React. Inventory replenishment opens its concrete proposal, and case purchase names link to the same record. `index.html` remains byte-for-byte unchanged.

The overview uses the shared graphite/indigo design, amber review hierarchy, status metrics, search, source/status filters, a horizontally scrolling table and an inspectable detail. Details link to the explicit source case or inventory product. Keyboard selection moves focus to the detail; narrow layouts also scroll it into view. The existing assistant, mobile navigation, focus styles and reduced motion remain shared.

A progressively disclosed manual form supports catalog material or a custom name, positive decimal quantity, explicit unit and one of the fictional suppliers. New catalog proposals have an explicit product ID; custom names are not automatically linked by text. Catalog units and names are validated/owned by the server, with Czech decimal display for typed quantities. The form retains failed drafts and collapses without clearing them. It warns before unloading a dirty draft; unsaved drafts are not stored in cloud/browser persistence.

## Overlap warnings

An unresolved proposal can overlap another unreceived proposal when both have the same explicit product ID and the same catalog unit. This includes different origins, different suppliers and repeated lines within one case. The UI calls this **Možný překryv**, shows related quantities/suppliers/source links and asks the human to compare their purpose before approval. It is not a confirmed duplicate. Received proposals no longer count as unresolved overlaps.

No proposal is silently merged, summed, cancelled or deleted. Minimum-stock replenishment and per-case demand are still independent estimates, not inventory reservations or a consolidated procurement requirement. Quantities with different units are not compared. Old/free-text purchases without a precise material/unit link receive a separate manual-review warning; names do not create authoritative relationships. Actual duplicate prevention across suppliers and source systems remains future work.

## Commands and persistence

`src/domain/purchasing.ts` projects source/status/overlap information and defines three strict commands: create manual proposal, approve simulation, receive simulation. Creation uses a UUID request ID and a canonical content key, preventing a repeated request from duplicating a proposal while rejecting reuse with changed content. Server-side validation enforces known catalog material, supplier, units and the existing four-decimal/bounded quantity policy. Free-text custom names are rendered as text.

Existing proposals receive stable IDs through the compatibility adapter and retain their original explicit source IDs. Global approval/receipt commands include the inspected commercial payload signature; a changed payload rejects the action even in local mode. The signature is a comparison value, not a cryptographic authorization token. Repeated approval/receipt of unchanged content is idempotent. Case purchases delegate to the existing case domain rules, preserving confirmed-case prerequisites, history and readiness checks. Other proposals require separate simulated approval before receipt. Receipt does not increase stock, reserve inventory or make a case ready automatically.

Local mode applies commands to the latest validated snapshot. In Supabase mode `POST /api/purchases` uses the common origin/session/bounded-JSON/strict-input checks and optimistic revision validation. The save RPC rechecks membership and atomically compares the revision. The server owns creation, approval flags and receipt changes; clients cannot provide a full snapshot through this endpoint. Failed writes never claim success or navigate to a new proposal, and cloud conflicts pause further writes without localStorage fallback.

The full-snapshot endpoint/RPC is still fictional-demo compatibility debt and can bypass command-level rules within the user's own demo snapshot. These simulated approvals are not production supplier authorization. Real ordering requires normalized records, granular roles, durable audit, payload/version-bound human approval and transactional outbox/idempotency/reconciliation. No real supplier email/order or hosted AI call is enabled here.

## Baselines and validation

Before implementation, the original workflow and 48 screenshot references were verified at four widths, including purchase proposals. The original source was inspected for manual creation/approval; a supplemental browser assertion verifies an unapproved manual proposal followed by simulated approval without stock movement. Original references are unchanged.

Four independent React purchasing screenshots live under `tests/baseline/purchasing/`, at 1440/1024/768/390px. Normal tests only compare them. Intentional capture:

```sh
PURCHASE_VISUAL_CAPTURE=1 npx playwright test tests/e2e/purchasing.spec.ts
```

Inspect every changed image before accepting a capture. Unit tests cover explicit source links, cross-origin/supplier overlap warnings, received/unknown/unit-mismatch cases, fractional inputs, request reuse, payload changes, repeated execution, case history and server authorization/revision denial. Browser scenarios cover accessible/responsive layouts, keyboard/detail/form focus, assistant access, search/source/status filters, overlap navigation, shared case/stock state, manual catalog/free-text drafts, escaping, reload, empty/unknown records and failed saves. Cloud scenarios use a fake Supabase provider; they do not prove a new hosted user workflow. See [validation](VALIDATION.md).

## Next slice

Migrate the global delivery planner, then remaining general settings/supplier and standalone-order screens. Transactional stock movements/reservations, procurement reconciliation and normalized business records remain security/business release gates before real records or integrations.
