# Durable simulation processing and recovery

Implemented 2026-12-14; the migration is installed in the existing hosted project before application publication. This continues the v0.11 approval/outbox foundation with durable processing across separate database transactions. The only adapter remains `simulation-mail`, with no network/provider credentials or real send. Processing is invoked by authenticated requests; there is no independently scheduled polling worker, cron or paid resource. Private storage and the wider security/restore/live-data gates remain separate.

## Behavior

An explicitly reviewed simulation claims one version-bound queued job for 30 seconds. A separate fixed mock-provider transaction writes a durable receipt, then completion records the confirmed result. A second request cannot claim an active job. Lease tokens stay inside server processing/private database rows and are omitted from browser responses and readable audit/history tables.

Known no-effect failures can retry at most three times with server-clock delays of five then ten seconds. The UI shows the next allowed time and enables retry when due; the database independently enforces the delay and budget. A new approved version is required after exhaustion. Earlier failed attempts remain visible in history; attempt count is distinct from confirmed simulated effect count.

Unknown responses and expired claims require explicit reconciliation. The UI exposes “Ověřit výsledek” when appropriate and blocks editing/cancelling an active or uncertain version. It never silently re-executes an uncertain action. Reconciliation checks the durable mock receipt: an existing receipt confirms the prior simulated effect without another attempt; authoritative absence in this fixed mock adapter permits a delayed retry, subject to current approval validity/roles and budget. A live provider must supply its own reliable reconciliation contract—absence of a local receipt alone cannot establish that a real send did not happen.

Caller scope and current role are checked on each processing step. The approver's current role and expiry are checked again before the mock effect, including after claiming. A receipt written while authorization was valid remains a fact; a different currently authorized owner/operator may reconcile it after the original approver loses access. Reconciliation of an existing receipt creates no new effect. Viewers cannot run processing or reconciliation. Old tabs, stale selection epochs, wrong versions/hashes, invalid tokens and anonymous requests fail closed.

Editing or cancelling a known failed/queued job clears retry scheduling; an active/unknown job must first be resolved. All current-version, membership and job transitions are transactionally checked with row locks. Terminal repeats do not add attempts/events. Tokens cannot complete a later claim, even with otherwise identical reviewed content. Human review still binds tenant/version/hash/connector; AI gets no approval or execution capability.

## Persistence and server boundaries

Migration `20261214142114_outbox_processing.sql` extends jobs with running/failed/uncertain states, lease deadlines and retry times, adds tenant-scoped claims/attempts/mock receipts and preserves previous queued/completed jobs. No historic effects or receipts are fabricated. Existing terminal simulations remain terminal and are not executed again.

The fixed public invoker `process_simulation_job` delegates to a private definer with authentication, role, selection, exact review, claim and state checks. The old generic mutation's direct simulation path is retired after schema installation; create/edit/approve/cancel still delegate through its guarded implementation. The renamed implementation and internal finishing helper have no authenticated/anonymous execution grant. Claim and receipt tables have RLS and no application SELECT/write grants. Attempt rows have membership-only reads and no direct writes. Lease secrets never appear in generic job SELECTs, attempts, metadata events or the assembled proposal DTO.

`SimulationProcessor` coordinates claim, fixed mock receipt and completion through an injectable RPC boundary. Only an explicitly classified `RetryableSimulationError` can report known absence; unclassified failures become uncertain. Completion errors do not trigger another mock effect. Even a falsely classified failure cannot schedule a retry when a durable receipt already exists. The normal HTTP API accepts only reviewed `simulate`/`reconcile` commands, not lease tokens, outcomes, provider URLs or arbitrary worker operations.

This is a fixed simulation capability, not a production-send approval authority. Authenticated operators can invoke simulation RPCs directly for their authorized jobs; no such entry point may later be repurposed as an unrestricted live-provider callback. Live execution still requires an appropriate durable runtime, verified connector-account authority, isolated scheduling/jobs, provider-specific idempotency/reconciliation, rate/cost controls, session/access review and restore/retention acceptance.

## Verification and rollout

Tests execute the actual migration on isolated PostgreSQL, including queued/completed pre-migration jobs, single active claim, receipt-gated completion, private-token denial, stale token rejection, expiry, retry delay/budget, uncertain results with/without an effect, role revocation before effect, authorized reconciliation after revocation, guarded edits/cancellation, two-tenant/anonymous/helper denial and replay safety. Browser tests use fake Auth/Data APIs with actual SQL and isolated loopback-only provider failure controls; these controls are in the test server, never application routes. They interrupt completion after a committed receipt and interrupt receipt delivery before its transaction to exercise recovery and timed retry. No hosted account, real provider or paid call is used.

Install the schema before application rollout. Older unscoped/direct simulation callers must reload the updated application; do not restore the retired execution bypass on rollback. Preserve job/attempt/receipt/audit rows in recovery. A forward fix or processing-compatible release is needed for active jobs. Request-driven recovery is durable, but autonomous scheduling, live delivery, and production crash/load behavior are not claimed by this slice.

## Multi-connection verification (2026-12-15)

`tests/unit/outbox-concurrency.test.ts` runs against a real local PostgreSQL cluster (skipped when PostgreSQL binaries are absent; see `scripts/restore-drill/postgres-cluster.ts`). Each worker is a separate database connection authenticated as a real member. Verified, with no schema change needed:

- Eight workers process the same approved job at once: exactly one effect, one claim, one receipt and one attempt; losers get serialization failures (40001), never deadlocks (40P01).
- A worker connection is terminated after claiming: once the lease expires, the job becomes uncertain, reconciliation marks it failed without a receipt, and a later retry (after the DB-enforced delay) produces exactly one effect.
- A worker is terminated after the receipt but before completion: after expiry processing refuses a blind retry (uncertain) and reconciliation records the existing receipt as simulated without a second effect.
- Repeated randomized races of two workers with edit, cancel and an owner role change of the approver end in one consistent state with at most one receipt and no deadlocks. Set `OUTBOX_RACE_DEBUG=1` to print outcomes.
- A job of company A held locked in an open transaction does not block processing in company B, and company B cannot process company A's job.

This is local verification with simulated load; it is not a production load test.
