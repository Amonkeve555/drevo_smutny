# Business Hub — Baselines and regression policy

## Current React application

All business screens run in React. The original HTML and `/prototype` runtime were retired after React-only workflow verification on 2026-12-13. See [retirement evidence and Git recovery](PROTOTYPE_RETIREMENT.md). Browser tests run on port 3000; cloud tests additionally use an isolated fake Supabase server on port 54329. Original HTML is not needed to build, test or run the application.

Current visual references are separate sets in `tests/baseline/polished/`, `inbox/`, `cases/`, `inventory/`, `purchasing/`, `deliveries/`, `settings/` and `orders/`. They cover 1440×900, 1024×768, 768×1024 and 390×844, with additional assistant/navigation breakpoints. Normal Playwright runs compare references without replacing them. Run `npm run test:e2e:production` for a production build followed by the complete active React browser suite; run `PLAYWRIGHT_PRODUCTION=1 npm run test:cloud` separately against the fake provider after the build.

`npm run test:visual:update` intentionally updates only polished dashboard references. Inbox references use an explicitly scoped Playwright `--update-snapshots` run. Feature capture flags (`CASE_VISUAL_CAPTURE`, `INVENTORY_VISUAL_CAPTURE`, `PURCHASE_VISUAL_CAPTURE`, `DELIVERY_VISUAL_CAPTURE`, `SETTINGS_VISUAL_CAPTURE`, `ORDERS_VISUAL_CAPTURE`) are explicit recapture operations for their respective React sets. Inspect every changed image. Never use React captures to replace original references. See each migration document for its historical capture details and deliberate behavioral corrections.

Accessibility checks include contrast, keyboard focus, responsive overflow and reduced motion. The assistant is modal below 1200px and docked without covering content from 1200px. Business regression tests cover durable state, stale edits, visible failed saves, financial arithmetic, approval simulations, workflow transitions and cross-module record links. `workflow.spec.ts` additionally verifies desktop shortages and mobile in-stock inquiry-to-delivery flows without any legacy requests, visits every application entry point and checks retired assets return 404.

## Immutable original evidence

The archived original version lives in Git commit `33ca7ec9cc4f8059621a1f528ce52c7a298edaaf`, with original source SHA-256 `7954cda5b9f15c05c6c47e53f42c00f615018758407d14027509f265b671feb6`.

Retained evidence:

- `tests/baseline/reference/`: 48 original overview/chat/pipeline/inbox/quotation/purchasing/delivery/document/stock/settings screenshots at four viewports.
- `tests/baseline/case-reference/`: 12 original case-section screenshots at desktop/mobile.
- `tests/baseline/original-orders/`: four original order-list screenshots.
- `tests/baseline/completed-workflow.json`: the original completed fictional inquiry-to-delivery snapshot, still used to characterize compatible projections.
- Original manifests retain their original contents, including the historical source hash. The root HTML entry is archival metadata rather than a required working-tree file.

`npm run test:baseline` now verifies the 65 retained screenshot/fixture files against these manifests. It does not execute the old application. Original-only browser tests, the reference server and `baseline:capture` command were retired; their previous implementation remains in Git history. Do not silently regenerate archive images or manifests. Review any future archival change explicitly.

## Limits

macOS/Google Chrome references are platform-specific. Use a matching runner or maintain separately reviewed platform references; do not casually overwrite images on another platform. Screenshots and fake-provider tests do not establish hosted provider contracts, real delivery/send behavior or production security approval. Real customer records and external actions remain blocked pending the later security/integration roadmap.
