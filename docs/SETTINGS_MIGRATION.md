# React settings and supplier migration — 2026-12-13

Retirement update (2026-12-13): the HTML and `/prototype` runtime are removed after React-only workflow verification. Any earlier bridge/original capture instructions below describe historical migration behavior. See [current retirement scope and recovery](PROTOTYPE_RETIREMENT.md) and [active regression policy](BASELINE.md).

## Implemented scope

General settings runs at `/settings` and the read-only supplier directory at `/settings/suppliers`. Main/mobile navigation, assistant settings destinations and legacy `tab:6`/`tab:8` links route to React. `/prototype?view=settings` and `/prototype?view=suppliers` redirect there. The existing AI status page stays at `/settings/ai` and links back to `/settings`. The original `index.html` remains unchanged.

The graphite/indigo design includes workspace information, seven integration cards with progressively disclosed details, a supplier shortcut and a distinct demo reset area. The shell's existing headings are now a typed copy map, retaining previous text/layout while adding settings/supplier titles and the active settings navigation state. The global assistant, responsive navigation, keyboard focus, contrast and reduced motion remain shared.

Gmail, Outlook, Seznam, Mapy.com, Shoptet and SB Complete remain disconnected information cards. Their details describe actual limitations and link to the corresponding fictional/manual workflow. SB Complete connectivity is explicitly unverified. The AI card reads the existing safe status endpoint and links to the existing AI page; it does not call a model. Local AI readiness is distinguished from the hosted-production disabled state. No OAuth, connector setup, credentials entry, company/profile editing or real contacts are introduced.

## Supplier directory

Two original fictional entries are preserved: supplier A (larch/KVH/panelling) and supplier B (OSB/accessories). Stable directory IDs select a detail; search matches the fixture name, description and catalog material names. Detail links open explicit catalog material IDs and purchase IDs. Quantities with typed units display using Czech decimal formatting. Counts are records, not summed quantities across units.

The existing catalog/purchase data stores controlled supplier labels. Exact matching of those fixture labels is confined to `src/domain/suppliers.ts`; unknown names are not guessed or attached to a known supplier. This is compatibility mapping, not a normalized company/vendor schema. No actual email, phone, company identification number or contact action is invented. Supplier/customer CRUD and a future normalized supplier foreign key require a separate slice.

## Explicit demo reset

The existing reset is preserved with a native modal dialog, impact counts and explicit confirmation. Cancel/Escape does not mutate data, focus stays within the dialog, and closing returns focus to the opener. The dialog specifies that fictional messages, quotes/orders, stock/purchases, notes/history/document names, the delivery plan and assistant conversation return to default fixtures. Authentication, membership, server configuration and integration credentials are outside the business snapshot and are not changed.

`settingsSnapshotHash` computes SHA-256 over the validated reviewed snapshot using Web Crypto. The strict `demo-reset` command requires acknowledgement and that exact hash. A changed snapshot rejects reset and asks for fresh review. This hash is an optimistic comparison, not an authorization token for external business actions. Resetting another tenant or supplying arbitrary replacement state is not supported by this endpoint.

Local mode reads the latest validated snapshot, compares the reviewed hash, then rechecks raw storage after asynchronous hashing before writing. LocalStorage is not transactional across browser processes; this remains a fictional demo. Corrupted snapshots/read failures block reset rather than silently overwrite unreadable records. Failed writes leave the data and dialog visible and never claim success.

Cloud mode uses `POST /api/settings` and the shared origin/session/bounded-JSON/strict-command handler. The handler now awaits pure or async commands, allowing Web Crypto validation; existing commands retain their behavior. The save RPC rechecks membership and atomically compares the expected revision. Conflicts/failures pause writes and do not fall back to localStorage. The UI closes the confirmation only after successful persistence. Existing full-snapshot RPC compatibility remains demo debt, not production permissions or audited approval enforcement.

## Baselines and validation

Before implementation, the original workflow and 48 screenshot references were verified at four widths, including settings. A supplemental original interaction test checks all seven cards, both supplier descriptions and cancelled/confirmed reset behavior. Original source/references remain independent.

Eight new React screenshots live under `tests/baseline/settings/`: settings and selected supplier at 1440/1024/768/390px. Normal tests only compare them. Intentional capture:

```sh
SETTINGS_VISUAL_CAPTURE=1 npx playwright test tests/e2e/settings.spec.ts
```

Inspect changed images before accepting a capture. Unit/API coverage includes default restoration, nonmutation of source, SHA stability across serialization, stale review rejection, strict acknowledgement/payload validation, explicit fixture supplier mappings, authentication/origin denial and revision conflicts before/final save. Browser tests cover Axe contrast, keyboard focus/containment, responsive overflow, integration disclosure/navigation, supplier search/material/purchase links, unknown states, cancellation, successful reload and failed/stale reset. Cloud checks use a local fake Supabase provider; they do not prove a new hosted account/reset workflow. See [validation](VALIDATION.md).

## Remaining migration

Standalone-order management is the remaining business screen in the `/prototype` bridge. Retiring the bridge and removing the original HTML is a later explicit cleanup step after order migration, workflow/visual acceptance and updated test-reference packaging. This slice does not delete the original, deploy changes, connect providers or import real records.
