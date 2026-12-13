# Prototype retirement — 2026-12-13

## Scope and evidence

The user explicitly authorized workflow verification followed by removal of the standalone HTML and `/prototype` bridge if React no longer depended on them. This supersedes earlier instructions to preserve the working-tree HTML. The original source was verified byte-for-byte against the already pushed commit before removal:

- Commit: `33ca7ec9cc4f8059621a1f528ce52c7a298edaaf`.
- Original source: [index.html in Git history](https://github.com/Amonkeve555/drevo_smutny/blob/33ca7ec9cc4f8059621a1f528ce52c7a298edaaf/index.html).
- SHA-256: `7954cda5b9f15c05c6c47e53f42c00f615018758407d14027509f265b671feb6`.

No Git history was rewritten. To inspect the standalone version without restoring it into the application:

```sh
git show 33ca7ec9cc4f8059621a1f528ce52c7a298edaaf:index.html > /tmp/business-hub-v07.html
```

The full former tree and original characterization tests remain available in that commit. Do not replace current React screenshots with screenshots of the archived version.

## Findings and removal

Before removal, the new React-only workflow passed on desktop with shortages and mobile with in-stock material. Each starts at a fictional email, approves a simulated reply, creates/reviews/confirms a quotation, follows explicit inventory links, handles purchases when needed, plans and completes delivery, verifies pipeline/dashboard/reload, downloads the fictional quotation and visits standalone orders/settings/assistant. A request observer verifies that no `/prototype`, `index.html` or `cloud-bridge.js` is requested.

The audit found a leftover case-list link and assistant category fallbacks pointing at the bridge, even though its business routes already redirected to React. These now target React directly. Numeric URL selection (`legacyIndex`) was removed from inbox/cases/orders; normal links use stable record IDs. The older fictional snapshot's positional catalog/mail/route fields remain adapter debt and were intentionally retained to preserve persisted fictional data.

Removed: root `index.html`, `src/app/prototype/route.ts`, `public/cloud-bridge.js`, original-only server/capture scripts and active original-HTML characterizations. Next.js no longer traces/packages the HTML. Playwright no longer starts the port 4174 server. `/prototype`, `/index.html` and `/cloud-bridge.js` return 404 in local mode and to signed-in cloud users; the general guest authentication gate remains unchanged. Old bookmarks are intentionally retired, not redirected through an HTML bridge.

The original screenshot sets, their manifests and completed-workflow fixture remain immutable archive evidence. `npm run test:baseline` verifies their hashes without launching or reading the HTML; the original recapture command was removed. Current React visual and business regressions remain active. See [baseline policy](BASELINE.md) and [validation](VALIDATION.md).

## Remaining boundaries

This retirement removes a UI/runtime dependency, not the snapshot compatibility model. `/api/workspace`, its authenticated revision checks, Supabase snapshot RPC and typed adapters remain necessary for current React inbox/assistant flows. They are not production command-level authorization or an immutable approval audit. Authentication, tenant memberships, server credentials, fictional snapshots and their storage key are unchanged; there is no import from `businessHubV07` and no database migration or reset.

All emails, quotations, purchase approvals and deliveries remain simulations. No real data, mailbox/provider connection, paid AI request or external commitment is introduced. Deployment and Git publication of this cleanup require a separate request. A hosted partner acceptance check remains separate from the local production/fake-provider evidence.
