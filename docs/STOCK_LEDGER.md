# Stock ledger, reservations and receipts

Implemented 2026-12-15. The owner decided that **Business Hub is the source of truth for stock**, rather than Shoptet or SB Complete. This replaces the earlier rule that a received purchase leaves stock unchanged.

## Rules

| Event                                                                                                              | Effect on stock                                                                | Ledger entry                                 |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | -------------------------------------------- |
| Purchase marked received (case or purchasing screen) whose item links a stocked catalog product with the same unit | balance + quantity                                                             | `receipt-<purchaseId>`                       |
| Order goes to dispatch (`V rozvozu`; or straight to `Dokončeno`)                                                   | balance − its quote's stocked material; **blocked** if stock would go negative | `issue-<orderId>-<productId>`                |
| Manual count on `/inventory` ("Opravit stav (inventura)") with a required reason                                   | balance set to the counted value                                               | `adjust-<requestId>`                         |
| Any other balance change (for example editing the quantity in "Upravit položku")                                   | as edited                                                                      | `adjust-<uuid>`, note "Úprava stavu u zboží" |
| New goods with an opening balance                                                                                  | opening balance                                                                | none                                         |
| Fictional reset (Settings)                                                                                         | back to fixtures                                                               | ledger cleared                               |

Free-text purchases, items without stock evidence and services never create movements. Movement IDs are deterministic for receipts and issues, so replays and retries cannot double-count.

**Reservations** are derived, not stored: every order not yet dispatched reserves the stocked material of its quote. The inventory shows _Skladem_, _Rezervováno_ and _Dostupné_ (stock − reserved, can be negative). Case shortages and new purchase proposals count only stock that other orders do not reserve; an order's own case ignores its own reservation, and a dispatched order shows no shortage.

## Implementation

- `src/domain/stock.ts`: `applyStockEffects(before, after)` derives entries from the state difference after each command. It runs in `handleDemoCommand` (all cloud command APIs except the settings reset) and in the local demo store, so every screen path is covered. `adjustStock` implements the manual count.
- `DemoState.stockMovements`: the 200 most recent movements (the database keeps all), mapped to `bh_stock_movements` in `supply-records.ts`.
- Migration `20261215082901_stock_movements.sql`: table with tenant RLS (members read, no direct writes), kind/sign checks, reader returns the latest 200, and the supply writer
  - keeps recorded movements immutable,
  - rejects any balance change of an existing stocked product that does not equal the sum of the new movements in the same save (old clients and forged full saves fail),
  - stamps movements with database time and the acting user,
  - refuses to drop goods that have receipts or issues (goods with only manual adjustments can be deleted, together with that history).

## Limits

- One warehouse, no locations, lots or serial numbers. No partial receipts: a purchase is received in full.
- Reservations follow quote lines; standalone orders without lines reserve nothing.
- Purchase receipt still comes from the existing simulated purchasing flow; nothing is sent to suppliers.
- The history shows the latest 200 movements of the company; older entries stay in the database without a screen yet.
- No reconciliation with Shoptet/SB Complete.

## Rollout

The migration is installed in the hosted project (version 20261215082901, 2026-12-15, with the owner's OK) before deploying the application. Existing balances remain as they are (no opening movements are created). Visual baselines of inventory/purchasing screens change because of the new columns and texts and need regeneration on the reference machine.
