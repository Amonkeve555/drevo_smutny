# Access review and data retention

Implemented 2026-12-14 as the next v0.11 slice. Migration `20261214161739_access_review_retention.sql` is installed in the existing hosted project (2026-12-14) before application publication.

## Access review

`/settings/access` (owner only; linked from Nastavení) lists every member with role, verified e-mail and the last recorded change they made in the company (workspace saves, document, action and team events), plus pending invitations with expiry. Pure findings (`accessFindings`) flag: no review yet or older than 90 days, a single owner in a multi-member company, unverified e-mails, members without changes for 90 days, and expired invitations awaiting cleanup. Findings never change access; roles are still managed on `/settings/team`.

The owner records a review by ticking an explicit acknowledgement. The command carries the team revision the owner looked at; if membership/invitations changed meanwhile, the database refuses it. Reviews (`bh_access_reviews`) store reviewer, time, team revision and counts only, readable by owners.

"Last change" is not a sign-in time: read-only visits are not recorded. Supabase sign-in history is not exposed to the app.

## Retention

Fixed policy (constants in `src/domain/access-review.ts`, intervals in SQL; changing them needs a reviewed migration):

| Data                                                                                     | Removed after           |
| ---------------------------------------------------------------------------------------- | ----------------------- |
| Accepted/revoked invitations (from creation) and pending invitations (from expiry)       | 30 days                 |
| Deleted-document tombstone with its remaining events (content is already gone at delete) | 365 days after deletion |
| Document download events                                                                 | 365 days                |
| Business records, workspace/team audit, action approvals/outbox history                  | kept for now            |

There is no scheduler. The owner sees exact counts, ticks an irreversible-deletion acknowledgement and confirms; the command must repeat the previewed counts and fails if they changed. Each run is recorded in `bh_retention_runs` with counts only. Runs lock the company row so they serialize with team changes and other runs.

## Security boundaries

Fixed public invokers `get_access_review` and `manage_access_review` delegate to private definers that recheck the selected company, selection epoch and current owner role. New tables have owner-only RLS and SELECT-only grants. Retention SQL deletes only inside the caller's company. No account, e-mail or provider action is taken.

## Not covered

Automatic periodic retention, configurable policy, legal retention requirements for real business data (to be decided before real data), backup restore drills (separate v0.11 item) and sign-in/session history.

## Verification

`tests/unit/access-review.test.ts` runs the real migrations: owner-only read/write (viewer, operator, other company denied; RLS hides rows), review bound to team revision, unconfirmed commands refused, exact preview counts, aged versus fresh invitations/tombstones/downloads, preview mismatch and empty runs refused, workspace audit untouched and active files still downloadable; plus findings and HTTP guards. `tests/cloud/access-review.spec.ts` covers the owner flow in the browser against the fake Supabase server with axe.
