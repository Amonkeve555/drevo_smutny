# React inbox migration

Mail persistence update (2026-12-13): cloud code now uses `MailRepository`, extending the earlier repositories with messages, drafts, multiple optional accounts and explicit source-message FKs. The inbox filters by recipient address; providers are unrestricted labels. The delivery/mail migrations remain local until separately installed. See [current scope, rollout and limits](MAIL_RECORDS.md); earlier runtime descriptions below record preceding slices.

Retirement update (2026-12-13): the HTML and `/prototype` runtime are removed after React-only workflow verification. Any earlier bridge/original capture instructions below describe historical migration behavior. See [current retirement scope and recovery](PROTOTYPE_RETIREMENT.md) and [active regression policy](BASELINE.md).

Implemented 2026-12-12 after verifying the original four-viewport workflow/screenshot baseline. `index.html`, all 48 original screenshots and their manifest remain unchanged.

## Scope

`/inbox` now renders a React inbox in the modern shared shell: provider filters/counts, selected message, plain-text body, editable reply draft, local persistence, explicit simulated approval and create/open quotation. Desktop uses a split view; mobile uses a message list with a focused detail view and back control. The global assistant retains its dock/modal behavior.

Dashboard, pipeline and assistant email links now target React. Existing `/prototype?view=inbox&index=N` URLs and legacy email actions pass through a compatibility redirect. Quotations, order detail, supply and logistics still use the prototype bridge. The inbox's quotation button enters the linked case's calculation section, preserving the original default items and quote reuse behavior.

## State and deliberate corrections

- Mails have stable demo IDs. Older v0.8 snapshots missing IDs are assigned deterministic IDs once at the read boundary; IDs then persist on the next explicit mutation. No v0.7 storage is imported. This compatibility step is for existing fictional snapshots, not the production ID scheme.
- React targets IDs, while positional quote.mail and bridge indexes remain isolated adapter debt. Stable IDs preserve selection even when records are reordered after IDs exist.
- Commands reread and validate the latest v0.8 snapshot before mutation to avoid overwriting unrelated edits. Unknown or invalid storage blocks writes instead of silently replacing it with defaults.
- Blank replies cannot be approved. Editing a previously approved reply makes it unapproved again, including edits in the served legacy communication view. This corrects the prototype's approval/payload mismatch; approval is still simulation only.
- Failed saves retain the typed draft in the mounted inbox, display an error, and prevent quotation navigation/approval from reporting success. Unsaved drafts are not durable across a full reload or leaving the page.
- Quote IDs are allocated without collisions across existing IDs, and repeat actions reuse the explicit mail/quote relation. Approved quote content remains owned by the legacy workflow until its migration.
- Empty inbox and invalid-selection states are supported. Mail and model text are rendered as text, not HTML.

## AI and hosting

Optional server-side AI can prepare a suggestion from the original fictional fixture associated with an allowlisted mail ID. Suggestions are reviewed and applied explicitly; no approval/send is automatic. See [AI connection](AI_CONNECTION.md) and [cloud plan](DEPLOYMENT.md). No credentials or real mailbox integration are included.

## Verification

New inbox snapshots live under `tests/baseline/inbox/`; dashboard/assistant snapshots remain separate under `tests/baseline/polished/`. Original references are unchanged. Tests cover provider/history selection, drafts/reload, approval invalidation, dashboard counts, quote handoff/reuse/return, failed storage, empty/unknown records, text escaping, mobile/desktop accessibility and mocked AI suggestions. Provider contract/security checks use fakes; a live configured-provider test remains for the developer after setup.
