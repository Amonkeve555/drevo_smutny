# Business Hub

Fictional-data workspace for Czech SMEs. First design partner: Dřevo Smutný.

## Current implementation

The first v0.8 slice runs on Next.js App Router, React, TypeScript, and Tailwind CSS. The application shell, Dnes dashboard, pipeline board/list, and global rule-based demo assistant are React components. The user-approved polish preserves the indigo/graphite identity and restrained motion, with stronger hierarchy, linked KPI cards, improved contrast and responsive assistant/navigation. Tailwind preflight is intentionally omitted. shadcn components can be introduced selectively in later slices, rather than changing the design during this port.

The inbox now runs in React at `/inbox`, with provider filters, persisted reply drafts, simulated approval and quotation handoff. Quotation-linked calculations and all six case-detail sections run in React at `/cases/[quoteId]`; see [case migration](docs/CASE_MIGRATION.md). Inventory runs in React at `/inventory`, with case links, shortage filters and fictional replenishment proposals; see [inventory migration](docs/INVENTORY_MIGRATION.md). The main purchasing overview runs in React at `/purchases`, with source links, possible-overlap warnings and simulated approval/receipt; see [purchasing migration](docs/PURCHASING_MIGRATION.md). Global delivery planning runs in React at `/deliveries`, with manual stop order/distance and simulated dispatch/completion; see [delivery migration](docs/DELIVERY_MIGRATION.md). General settings and the read-only supplier directory run in React at `/settings` and `/settings/suppliers`, including integration information/status and a confirmed fictional-data reset; see [settings migration](docs/SETTINGS_MIGRATION.md). Standalone-order management now runs in React at `/orders` and `/orders/[orderId]`, with guarded preparation and stable dashboard/pipeline/delivery links; see [order migration](docs/ORDERS_MIGRATION.md). The compatibility bridge remains for separately reviewed retirement. AI connection status lives at `/settings/ai`. This is a staged migration, not the completed v0.8 milestone. Optional Supabase login and tenant-isolated fictional-data persistence are implemented; no live mailbox exists. See [Supabase setup](docs/SUPABASE.md) for account creation, configuration and limitations. An optional server-side OpenRouter/compatible AI adapter is available only in explicitly enabled local development; it is unconfigured by default and hard-disabled in production.

`index.html` remains byte-for-byte unchanged and can still be opened independently. Its SHA-256 is `7954cda5b9f15c05c6c47e53f42c00f615018758407d14027509f265b671feb6`.

[Landing preview](docs/landing-preview.png)

## Entry and account navigation

On the hosted Supabase app, signed-out visitors see a Czech landing page at `/`; signed-in users keep the dashboard at `/`. `/welcome` always opens the landing page and `/login` opens password login. Use **Účet** (the person icon on mobile) in the workspace top bar to see the signed-in email and choose **Odhlásit se**. Legacy screens have a visible logout button. Logout waits for queued React saves; failed saves require an explicit discard choice. Successful logout returns to the landing page. Vercel's existing platform sign-in protection remains enabled, separate from application login.

The local demo keeps its existing dashboard at `/` for baseline compatibility. Open `/welcome` to review the landing page locally. No original screenshot references or `index.html` are changed by these routes.

## Run locally

Use Node.js 24 (`nvm use`) and npm. The lockfile pins installed dependencies.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:3000. No environment variables or credentials are required for the default demo. Optional AI configuration is documented in [AI connection setup](docs/AI_CONNECTION.md). The server binds to loopback. Use fictional data only; never paste real customer data or credentials into this demo.

```sh
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:e2e
npm run test:e2e:production
npm run test:cloud
npm run build
npm start
```

Browser tests launch installed Google Chrome and local servers on ports 3000/4174. Install Chrome, or adapt the Playwright channel to an installed Playwright Chromium and intentionally regenerate platform-specific screenshots. macOS/Chrome screenshots are platform-specific; keep CI screenshot capture on a matching runner or maintain a separately reviewed baseline. Unit/build checks do not need Chrome. Run builds and browser tests separately.

ESLint 9 is temporarily retained because the bundled Next.js React/import/accessibility plugins do not yet declare ESLint 10 peer compatibility. Revisit this development-tool pin when their supported range changes; do not force incompatible peers.

## Baseline and tests

- [Validation results](docs/VALIDATION.md): checks run and their limits.
- [Baseline and validation](docs/BASELINE.md): captured viewports/workflows, screenshot policy and known limitations.
- `npm run test:baseline` verifies the original reference without rewriting it.
- `npm run baseline:capture` explicitly regenerates the 48 original screenshots and completed-workflow fixture. Review diffs before accepting changes. Do not use migration screenshots to overwrite the original reference.
- `npm run test:visual:update` updates only the separate polished dashboard snapshots. Review images before accepting changes; original references remain independent.
- Browser failures produce screenshots/traces under ignored `test-results/`.
- Domain and adapter tests cover summary/pipeline projection, exact net calculation, filtering, storage validation, and demo AI rules. Browser tests cover original workflows and migrated behavior.

## Migration boundaries

All normal business navigation now targets React, and old business `/prototype` URLs redirect to migrated routes. Retained legacy serving/bootstrap code is awaiting separate cleanup. Its local sandbox key and React local demo key are `businessHubV08Demo`. In Supabase mode they share an authenticated versioned database snapshot and do not read/write browser business storage; no browser snapshot is imported. The retained bridge code previously adapted served responses with a separate storage key, React navigation, AI settings entry, calculation deep links and reply-approval invalidation on legacy edits; it never edited the original file. The original standalone v0.7 uses `businessHubV07`. No old browser data is imported automatically. React workflows share one v0.8 fictional snapshot, which the dashboard rereads on return/reload or a cross-tab storage event.

The prototype-compatible snapshot still contains positional relationships. These are isolated at the migration boundary, not a production schema. Zod validates snapshots consumed by React; corrupted data displays a warning and is not overwritten during reading. The legacy bridge retains prototype validation limitations, including weak storage recovery and float quotation calculations. Do not treat it as production-safe. React calculation and pipeline totals share exact decimal arithmetic and an explicit demo rounding policy; see the case migration document.

The public demo must stay disconnected from real email, purchases, inventory, routing, and AI. Consequential actions remain simulations; future real sends/orders need explicit human approval enforced server-side. The legacy HTML route requires a Node.js server and the original file; output tracing includes it for production packaging. Static export is not supported by this slice.

## Documentation and next steps

[Product](PRODUCT.md), [architecture](ARCHITECTURE.md), [roadmap](ROADMAP.md), [contributor instructions](AGENTS.md), and [design review](docs/DESIGN_REVIEW.md), [inbox migration](docs/INBOX_MIGRATION.md), [AI connection](docs/AI_CONNECTION.md), and [cloud deployment plan](docs/DEPLOYMENT.md).

All business screens are migrated. Next, complete workflow/visual acceptance and separately retire the prototype bridge and original HTML, updating test/reference packaging. The approved visual polish is applied to the React workspace: desktop assistant docking, smaller-screen modal, mobile “Další” navigation, improved hierarchy and contrast. Legacy modules remain unchanged. Git origin points to https://github.com/Amonkeve555/drevo_smutny. The fictional demo is hosted at https://business-hub-aib-iz.vercel.app with Vercel sign-in protection. Production Supabase mode adds application login; previews keep local fictional data until separately configured.
