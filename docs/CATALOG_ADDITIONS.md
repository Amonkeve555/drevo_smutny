# Adding suppliers and stocked goods — 2026-12-14

Requested by the user: "add suppliers" and "add goods to stock". This slice lets owners and operators append entries; it does not make the directory or catalog freely editable.

## Behaviour

- `/settings/suppliers` → **Přidat dodavatele**: name (required, unique case-insensitively), focus, description. No contacts are stored and nothing is sent.
- `/inventory` → **Přidat zboží**: name, unit (`ks`, `m`, `m²`, `m³`, `bal`, `kg`), optional supplier, opening quantity, minimum, purchase price, optional selling price. The item appears in inventory, the supplier detail, minimum replenishment and the manual purchase form.
- Manual purchase proposals can now pick any supplier in the company directory and the same unit list.
- Viewers do not see the buttons; the server and database reject their writes as before.

## Rules and limits

- Commands `catalog-add-supplier` / `catalog-add-product` go through `/api/catalog` (cloud) or the local demo snapshot. IDs are `supplier-<requestId>` / `product-<requestId>`; an exact retry is a no-op, a reused request ID with other content fails.
- Migration `20261214164940_catalog_additions.sql` patches `write_supply_records`: payload rows with existing IDs must equal stored rows, missing rows still fail, and only new IDs are inserted. It validates new names/units, rejects services and duplicate supplier names, widens `stock_slot` to 0–999, and on fictional reset removes added entries after clearing purchases.
- The opening balance is a snapshot (like existing balances), not a receipt, stock movement or reservation.
- Quote lines still reference the six fixture products by legacy position, so added goods cannot be used in calculations yet (UI hides them, the domain rejects them).
- Editing or deleting suppliers/goods, supplier contacts and real data remain future work.

## Validation

`tests/unit/catalog.test.ts` (domain, actual migration under PGlite: persistence, immutability of existing rows, DB-side unit/duplicate validation, tenant isolation, reset, empty company) and `tests/e2e/catalog.spec.ts` (local mode, desktop/mobile, axe, keyboard focus, failed draft retention). Existing inventory/settings screenshot references will differ because of the new buttons and must be regenerated on the reference machine.
