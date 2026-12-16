# Partial workspace saves (2026-12-16)

Owner request: a small action must not re-save the whole company.

## How it works

- **Server → database.** `handleDemoCommand` passes the stored state it just read (`base`) to persistence. `TeamRepository.save` converts both states to record payloads and sends only the top-level sections that differ (`topLevelChanges`, stable JSON comparison) to `save_team_workspace_changes`. Inside one transaction the function checks scope and revision, locks the snapshot row, fills the omitted sections from `read_assistant_records()` and runs the unchanged `write_team_workspace(..., 'save')`. Every existing rule (stock ledger, approvals, catalog, quote sources, audit trigger) still validates the whole state.
- **Fallback.** If the RPC is not installed (PostgREST `PGRST202`), the full `save_team_workspace` is used, so the application can be deployed before the migration.
- **Server → browser.** `CloudStore.update` sends `x-business-hub-changes: 1` with commands. The handler then answers `{ changes, removed, checksum, revision }` with only changed top-level state keys. The browser merges them, re-parses and compares the SHA-256 of the stable JSON with `checksum`; on mismatch it reloads `/api/workspace`. Requests without the header (mail commands, older tabs) still get the full state.
- Resets and the legacy `PUT /api/workspace` keep full saves.

## Limits

- The unit is a top-level section (e.g. all `messages`), not a single row. Writers still rewrite the rows of every section they receive; omitted sections are re-applied from the stored rows.
- Commands still read the whole workspace once to apply domain rules.
- `stockMovements[].at` is assigned by the database, as with full saves.

Tests: `tests/unit/workspace-changes.test.ts` (real migrations in PGlite, fallback, stale revision, ledger rule, browser merge and checksum recovery).

## Row-level saves (2026-12-16, second step)

Measurements after the first step showed every inbox click still moved ~350 KB (the whole `messages` section) browser → server → database and back, because a whole section was the smallest unit.

- **Patch format** (`src/demo/state-changes.ts`, `diffState`/`applyPatch`): arrays of records with a unique `id` (or `mail_id`) send only changed rows plus the full key order (`rows`); everything else that changed is sent whole (`set`). Rows are used only when smaller than the whole value.
- **Browser → server.** Edits without a command (`CloudStore.update`, e.g. read/unread, flags, drafts) send `PUT /api/workspace` with `{ revision, patch, checksum }`. The server reads the stored state, checks the revision, applies the patch and saves with the stored state as base. If the result differs from the browser's checksum (same revision, differently normalized copy) it still saves but answers with the full state.
- **Server → database.** `TeamRepository.save` sends `save_team_workspace_rows(changes, rows)` (migration `20261216214500_workspace_rows`), which merges the changed rows into the stored sections inside the locked transaction and runs the unchanged writer. Fallbacks: rows RPC missing → section RPC → full save.
- **Server → browser.** Requests with `x-business-hub-changes: 2` (commands, workspace saves and mail commands) get `{ patch, checksum, revision }`; `1` keeps the section format for tabs opened before the update. The browser merges, verifies the checksum and reloads on mismatch.
- The database writer still rewrites every row of the sections it receives; the saving is in transfer size and JSON work in the app, not in SQL row writes.
