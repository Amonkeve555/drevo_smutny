# Assistant conversation persistence and commands — 2026-12-13

Hosted schema update — 2026-12-14: the delivery, mail and assistant migrations are installed in the existing authorized Supabase project, with versions aligned to hosted history. Metadata checks confirmed all seven new tables have RLS; public workspace RPCs are security invokers with anonymous execution denied. At installation verification all three conversion counts were zero; no account was bulk converted/reset. Earlier local-only status below records the implementation stage. Application rollout and human signed-in acceptance are tracked separately.

## Implemented scope

Cloud code uses `AssistantRepository` and the `get/migrate/save/reset_assistant_workspace` RPCs. This extends the existing business/supply/delivery/mail repositories. Two tenant-scoped tables hold the current fictional assistant conversation:

| Table | Contents |
| --- | --- |
| `bh_assistant_conversations` | One `default` workspace conversation |
| `bh_assistant_turns` | Stable turn ID, ordered position, question, answer, module destination, optional source label and preserved compatibility metadata |

A turn is the existing question/answer pair; this is not a general threaded model/tool-call schema. The UI, Czech rule-based responses, shortcuts, links, focus management and assistant dock/modal remain. No live model, hosted AI, web search, credential flow, approval or external action is enabled. Historical `source` labels are display metadata, not trusted evidence or permissions.

## Stable IDs and command boundary

New UI submissions use random request-bound turn IDs. Existing fictional turns without IDs receive deterministic IDs only at the compatibility read boundary, avoiding existing IDs; subsequent saves persist them. Duplicate IDs fail validation. React uses the stable ID where available.

`POST /api/assistant` accepts only strict `assistant-ask` and `assistant-clear` commands, plus the expected workspace revision. Cloud questions are bounded to 4,000 characters and answers are generated server-side from the current authenticated workspace using the same pure rules as local mode. The client cannot choose an answer, tenant or source in this endpoint. Repeating an already stored request ID with the same question reuses the turn; another question with that ID is rejected. Like existing commands, an accepted retry may advance the shared workspace revision while leaving business content unchanged.

Clear compares the displayed stable turn-ID list with the current conversation and uses final database revision CAS. A newer conversation is not silently discarded; an already empty conversation remains empty on retry. API request-size limits remain in force. Submission and clear are blocked while a request is pending, preventing an answer from racing with an in-flight clear. Failed writes retain the typed question or current history, with no success/fallback to browser business storage.

Optional API-mode answers retain their existing local-development-only path and fake-provider tests; they are not accepted as answers by the cloud command endpoint. Rule logic lives in `src/domain/assistant.ts`; the old feature helper is a compatibility re-export.

## Conversion, reset and recovery

Migration `supabase/migrations/20261214074634_assistant_records.sql` remains local. The preceding delivery/mail migrations also remain local; install all three in order before publishing this application. No hosted schema installation or deployment is included in this task.

First authenticated load accepts all five preceding formats: original snapshot, business records, supply records, delivery records and mail records. It preserves current question/answer text, order, destinations and unknown legacy metadata. A single transaction writes the related records, advances the shared revision once and removes `chat` from residual JSON. Current named business arrays are now assembled from normalized records; the residual object remains available for compatibility extensions, and the workspace API still returns a compatibility DTO.

Stale conversions reread with bounded retries; repeated conversion is idempotent. Malformed/duplicate turns, sequence gaps and invalid module destinations roll back all changes. The fictional reset clears turns while retaining account, tenant and conversion markers, alongside the existing reviewed reset of dependent business records.

Older public/private mail save/migrate/reset entry points fail closed after assistant conversion. Earlier delivery/supply/business/snapshot writers are already blocked by their cutovers. Do not restore chat JSON or silently use an older writer for a converted account. Recovery requires a compatible forward fix; preserve unsaved text before refreshing an old tab. Installing a schema alone does not bulk convert/reset workspaces.

## Authorization and limits

Every table key/FK includes the tenant. Authenticated non-anonymous members can read only their own rows through RLS. Direct writes, arbitrary-tenant private helpers, anonymous/viewer/revoked writes and cross-tenant conversation references are denied. Privileged implementations derive actor/tenant from database authentication/membership and share the existing revision lock/CAS. No service-role key, secret or real record is introduced.

This completes another bounded v0.10 persistence slice, not the v0.11 security gate. The full-state compatibility writer can still replace fictional assistant history or construct demo approval flags. It is not append-only audit, production approval authority or an outbox. Multi-user company access/roles, private storage, durable audited approvals/jobs, stock movements/reservations and provider integrations remain future gates. Financial/business policy and hosted acceptance remain separate from local/fake-provider evidence.

## Validation and rollout

Tests execute all six actual migrations under embedded PostgreSQL. They cover all five conversions, ID collision/retry binding, text/metadata preservation, stale/racing/CAS saves, older-writer denial, two-tenant/role/helper/FK denial, malformed payload rollback, clear/reset and fail-closed provider behavior. Command tests reject injected answers/tenants, anonymous/foreign-origin/invalid/stale requests and final save conflicts. The cloud browser scenario verifies durable history, stable request retry, failed-question retention, failed clear, successful clear/reload and no browser business storage through fake Auth/Data APIs. See [validation evidence](VALIDATION.md).

Before rollout, install delivery, mail and assistant migrations in order, deploy the compatible app, then complete human hosted fictional-account acceptance of login, first load, preserved histories, question/save/reload, conflict recovery and clear/reset. Do not bulk convert/reset hosted accounts as a test.
