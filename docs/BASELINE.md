# v0.7 baseline and first v0.8 slice

Captured 2026-12-11 from unchanged `index.html` in local Google Chrome on macOS, with clean fictional browser storage, Czech locale, Europe/Prague timezone, fixed clock `2026-12-11T12:00:00Z`, reduced motion, disabled screenshot animations, and device scale 1.

## Recorded artifacts

`tests/baseline/reference/` contains 48 full-page PNGs: overview, open assistant, pipeline board/list, inbox, quotation, purchase proposals, case delivery, documents, stock, deliveries, and settings at 1440×900, 1024×768, 768×1024, and 390×844. `tests/baseline/completed-workflow.json` captures the state after the first inquiry reaches delivery. `tests/baseline/manifest.json` records reference hashes.

The maintained browser baseline runs: review reply → simulated reply approval → quote → simulated quote send → acceptance/order → shortage purchases → separate purchase approvals → receipt → manual readiness → route → dispatch → delivered → HTML download → reload. It asserts initial counts 3/6/2/2 and final counts 2/5/2/2, two approved/received proposals, delivery completion, and unchanged stock of 12 m².

Original screenshots are regression references, not proof that every original design choice is ideal. Normal tests compare references and do not rewrite them. Only `npm run baseline:capture` intentionally replaces reference artifacts. Review any recapture and update the manifest after approval. Keep the original SHA-256 fixed.

## React workspace and polished references

The first migration established parity against 16 original screenshots. The user then authorized Amonkeve's design recommendations. React now uses a separate `tests/baseline/polished/` set: overview, assistant, pipeline board/list at the four viewport sizes, plus the 390px mobile navigation disclosure. Original v0.7 images and their manifest remain untouched. Modal assistant captures use the viewport; other screenshots retain full-page coverage.

Normal tests compare both sets without rewriting them. `npm run test:visual:update` updates only the React dashboard test's polished references; inspect every changed image. `npm run baseline:capture` remains a separate operation for the original prototype. Never replace original references with polished images.

The polished workspace docks a non-modal assistant at widths of 1200px and above. Below that, a native modal dialog provides an inert background, focus containment, scroll locking, Escape/backdrop dismissal, and focus restoration. Switching modes retains the draft. Dashboard content uses container queries to reflow into the available space. Mobile navigation shows three primary destinations and a keyboard-operable “Další” disclosure for the remaining modules. Pipeline overflow has working previous/next controls.

Tests retain the workflow round-trip through `/prototype`, persisted counters, independent storage, search/stage/list/case deep links, simulated assistant persistence/escaping, malformed storage and failed saves, keyboard skip navigation, reduced motion, and local-only dashboard requests. Additional checks cover docking at 1200/1440/1450px, modal behavior at 390/760/761/1199px, resize continuity, mobile navigation, pipeline scrolling, and automated accessibility including contrast on dashboard, board, list, and assistant at mobile/desktop sizes.

## Inbox and local API adapter (2026-12-12)

The next migration adds eight inbox snapshots under `tests/baseline/inbox/` (list and selected message at the four viewport sizes). The modern dashboard/assistant references remain separate; the assistant footer now links to AI connection settings. The original source and original reference set remain unchanged.

The inbox preserves provider filtering, reply drafting and simulated approval, with a durable quote handoff to the legacy case calculation. Tests add stable-ID selection, browser history, failed-write behavior, approval invalidation, empty/unknown messages, escaped content, legacy communication return, and explicit application of mocked AI suggestions. The optional AI adapter is tested with fake providers and disabled in production; no real API account was used. See [inbox migration](INBOX_MIGRATION.md) and [AI connection](AI_CONNECTION.md).

## Remaining limits

- Legacy modules keep their original accessibility, validation, stock/rounding and arbitrary-status limitations. Their styling is intentionally unchanged.
- Error/storage and empty-search states are exercised, but a full visual inventory of future loading/failure states is not complete.
- Automated Chrome accessibility checks are not a full WCAG assessment or manual screen-reader audit. Native dialog behavior should also be checked in Safari and Firefox before wider release.
- Screenshots require matching browser/platform fonts. Live connectors, multi-user behavior, and security are outside this slice.

## Case/calculation slice (2026-12-13)

Before the React port, twelve supplemental original screenshots captured all six case tabs at desktop/mobile sizes. These live in `tests/baseline/case-reference/` with their own `case-reference-manifest.json`; the original manifest and 48 references remain unchanged. Eight independently reviewed React overview/calculation screenshots live in `tests/baseline/cases/`, at 1440/1024/768/390px. Ordinary browser tests compare both sets. Capture flags and the domain/workflow corrections are documented in [CASE_MIGRATION.md](CASE_MIGRATION.md).

## Inventory slice (2026-12-13)

The original stock views and complete workflow were checked at four widths before implementation. A supplemental original interaction test asserts the 48 m² low-stock replenishment proposal and unchanged inventory. Four separate React stock references are in `tests/baseline/inventory/`. Capture policy and the corrected supplier/idempotency behavior are recorded in [INVENTORY_MIGRATION.md](INVENTORY_MIGRATION.md); original references remain unchanged.

## Purchasing slice (2026-12-13)

Original purchase views and the complete workflow passed at four widths before implementation. A supplemental original interaction test characterizes manual draft creation and simulated approval. Four React purchasing screenshots are stored separately under `tests/baseline/purchasing/`; existing original/dashboard/inbox/case/inventory references are unchanged. Capture policy, links and possible-overlap semantics are documented in [PURCHASING_MIGRATION.md](PURCHASING_MIGRATION.md).

## Delivery planning slice (2026-12-13)

Original delivery views and complete workflow passed at four widths before implementation. A supplemental original interaction test characterizes stop selection and saved manual distance. Four new React references are separate under `tests/baseline/deliveries/`. Capture policy and deliberate readiness/address/stable-ID corrections are in [DELIVERY_MIGRATION.md](DELIVERY_MIGRATION.md); previous original and React references are unchanged.

## Settings and supplier slice (2026-12-13)

Original settings and complete workflow passed at four widths before implementation. A supplemental original test characterizes seven integration cards, both suppliers and explicit reset cancellation/acceptance. Eight separate React references are in `tests/baseline/settings/`, with settings and a selected supplier at four widths. Dialog/mobile focus and accessibility checks are included; capture policy is in [SETTINGS_MIGRATION.md](SETTINGS_MIGRATION.md). Earlier original and React references are unchanged.

## Standalone-order references (2026-12-13)

Four additional original standalone-order references live in `tests/baseline/original-orders/`, with a separate SHA-256 manifest. The original 48 references and their manifest are unchanged. `ORIGINAL_ORDERS_CAPTURE=1` is an explicit recapture operation for these supplemental originals; normal tests only compare them. Eight migrated list/detail images live separately in `tests/baseline/orders/`; `ORDERS_VISUAL_CAPTURE=1` explicitly captures those React references. Inspect every changed image. Both suites use fictional data and the shared four viewport sizes.
