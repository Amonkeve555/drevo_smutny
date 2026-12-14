> Current cloud code uses scoped `list_team_audit` and `TeamRepository`; the original unscoped audit RPC fails after actor enrollment. Shared viewers may read their selected firm history. See [team access](TEAM_ACCESS.md). The description below records the original audit slice.

# Workspace save audit — v0.11 foundation, 2026-12-14

Hosted schema status (2026-12-14): installed in the existing authorized project `iqhuazzpyooqiyoqecbo`. Hosted metadata confirms RLS, SELECT-only authenticated grants, no anonymous RPC execution, no application execution of the trigger implementation and an enabled revision trigger. The local filename is aligned with the hosted migration version; the tested SQL body is unchanged. No account was bulk converted/reset or historical event backfilled.

## Scope

`bh_workspace_audit_events` records one metadata event for each committed workspace revision advance after this feature is installed. It records tenant, previous/new revision, database time and database-authenticated actor ID. It stores no business snapshot, message, question, credential or document content. Existing history is not backfilled or attributed to a guessed actor.

This is the first bounded v0.11 audit slice, not completion of the security milestone. Events represent a workspace save, including conversion, simulated commands and fictional reset; they do not identify a reviewed quotation send, purchase commitment or immutable action payload. Existing full-state compatibility remains fictional demo debt. Multi-company permissions, private storage, action-specific audit/approval/outbox, retention/restore review and live integrations remain separate gates.

## Database enforcement

Migration `supabase/migrations/20261214082149_workspace_audit.sql` is additive and compatible with the preceding application. An `AFTER UPDATE OF revision` trigger on `bh_demo_snapshots` records every actual revision advance, including earlier compatible writers. The trigger checks monotonic increments and derives `actor_id` from `auth.uid()`, never from request business data or mutable `updated_by`. A null actor denotes privileged system maintenance, not an invented human identity. Actor UUIDs have no auth-user FK so deleting an account does not rewrite historical attribution.

The event and business write share a transaction. A later constraint failure rolls both back; a stale save adds no event. Intermediate state cleanup without a revision change adds no duplicate event. Fictional reset advances the revision and retains prior events. Application roles have SELECT-only grants under tenant membership RLS; anonymous reads and direct inserts/updates/deletes are denied. Trigger implementation is private with no application execute grants. Database administrators remain privileged, and an administrator deleting a tenant also removes its tenant-scoped history; this is not a tamper-proof external audit service.

`list_workspace_audit` is a public security-invoker wrapper around a private scoped implementation. Tenant derives from verified database membership. Cursor paging is bounded to 1–100 rows and ordered by descending revision, so newer writes do not shift older pages. No caller-supplied tenant or arbitrary filter is accepted. Current per-account workspace selection remains; collaboration/workspace switching are not implemented by this slice.

## API and UI

Authenticated `GET /api/audit` validates cursor/limit, verifies Supabase identity and returns metadata with `private, no-store`. It does not read or provision a business snapshot. `/settings/history` appears under Settings for cloud users. It shows Czech timestamps, safe actor labels and save numbers, with refresh and older/newer paging. Local mode explains availability without inventing log entries. Read failures retain the last loaded page with an explicit error and do not claim that history is empty or current.

The table is keyboard-focusable and scrolls inside its container on mobile. Two separate visual references use deterministic fake audit metadata at 1440/390px. Normal tests only compare them; intentional capture:

```sh
AUDIT_VISUAL_CAPTURE=1 PLAYWRIGHT_PRODUCTION=1 npx playwright test --config playwright.cloud.config.ts --grep 'audit history visual'
```

Inspect both resulting files in `tests/baseline/history/`. Original archived references and earlier React references remain independent.

## Rollout and validation

Install the additive audit migration before the new application. Schema installation alone adds no historical events, converts no workspace and resets no account. Existing and newer application writers continue through the same revision row. App rollback can leave the audit schema/trigger in place; do not remove logs to roll back UI.

The actual seven migrations run in embedded PostgreSQL tests covering transactional event insertion/rollback, old snapshot writes, authenticated attribution, reset retention, stable pagination during newer writes, two-tenant denial, direct/private/anonymous/viewer/revoked access and input validation. Browser checks use fake Supabase Auth/Data APIs with actual SQL, including real metadata/reset checks and deterministic desktop/mobile accessibility/failure/visual checks. This is separate from hosted signed-in acceptance. See [validation evidence](VALIDATION.md).
