# Normalized inbox messages, mailboxes and reply drafts — 2026-12-13

Hosted schema update — 2026-12-14: the delivery, mail and assistant migrations are installed in the existing authorized Supabase project, with versions aligned to hosted history. Metadata checks confirmed all seven new tables have RLS; public workspace RPCs are security invokers with anonymous execution denied. At installation verification all three conversion counts were zero; no account was bulk converted/reset. Earlier local-only status below records the implementation stage. Application rollout and human signed-in acceptance are tracked separately.

Assistant persistence update (2026-12-13): cloud code now uses `AssistantRepository` over the preceding repositories, with stable conversation turns and authenticated rule-based question/clear commands. Delivery/mail/assistant migrations remain local. See [current scope, rollout and limits](ASSISTANT_RECORDS.md); earlier runtime descriptions below record preceding slices.

## Scope

Cloud persistence uses `MailRepository` and the `get/migrate/save/reset_mail_workspace` RPCs over existing business, supply and delivery records. Local/preview mode retains its isolated fictional repository. This slice adds no live email connection, sync, credentials or external sends.

| Table | Content after tenant conversion |
| --- | --- |
| `bh_mailboxes` | Explicit account IDs, display label, address and arbitrary provider label; disconnected fictional metadata only |
| `bh_mail_messages` | Stable message ID, list position, sender, subject, plain-text body, optional explicit mailbox FK and recipient address |
| `bh_mail_reply_drafts` | One draft per message, body and payload-bound simulated approval flag/body |
| `bh_quotes.source_message_id` | Tenant-scoped FK to the actual source message; matches existing `mail_id` compatibility mirror |

A workspace can contain multiple accounts, including multiple addresses from the same provider. Provider names are open text, not a Gmail/Outlook/Seznam allowlist. Those three names remain sample metadata and historical adapter examples, not product limits. Account configuration/secrets and real mailbox ownership/permissions remain future integration work; the current mailbox records can only be disconnected.

The inbox's primary filter and list/detail metadata use the recipient address. Explicit per-message `recipientAddress` takes precedence (for example an alias); otherwise the explicitly linked mailbox address is displayed. Filtering never uses sender names or provider labels to infer a mailbox. A message without either address remains visible under “Bez přiřazené adresy”. Legacy records keep null links/addresses rather than being assigned to fictional accounts during conversion. Multiple message IDs may share an address. The optional old `mail.order` flag is retained as `legacy_order_flag` only; it is not an inferred order relationship.

Local sample fixtures explicitly link three fictional addresses to their accounts/messages. No real address or record was imported. The UI renders message/model content as text and retains existing draft-failure, keyboard, reduced-motion and assistant behavior. Provider information belongs to account/integration metadata, not the primary inbox filter. Existing provider-query filters are retired; stable `?mail=...` links continue to work and `?recipient=...` supports address filtering.

## Migration and compatibility

Migration `supabase/migrations/20261214074617_mail_records.sql` is prepared **locally**, alongside the still-local delivery migration. Install all preceding schemas and this migration before publishing the new application. Neither hosted installation nor application deployment is part of this task. Schema installation alone does not bulk convert/reset accounts.

First authenticated load accepts all four earlier formats (original snapshot, business records, supply records, delivery records), rereads after stale conversion attempts and converts atomically under the existing workspace revision lock. Messages/mailboxes leave residual JSON; the assembled API DTO reconstructs `mails`, `mailboxes` and the positional `quote.mail` projection from stable IDs. Assistant chat remains residual JSON. Missing/invalid message references fail without replacing source records; empty inboxes remain supported.

The new quotation FK stays nullable before conversion so older deployments can write their unconverted tenants. A check requires a non-null FK to equal the existing stable `mail_id`; a deferred constraint trigger requires it for all quotations once `mail_version=1`. The writer clears temporary references within the transaction, writes core records, persists messages/drafts and restores mandatory FKs before commit. Older record readers omit the new FK column to keep their existing typed shape.

The reused lower writer validates source IDs through a temporary ID-only `remainder.mails` collection inside the transaction. This is removed before commit; message content is never written back to residual JSON. Reset clears dependent quotation references and restores fictional fixtures atomically. Tenant/account authentication and conversion markers remain intact. Existing reset SHA review/origin/revision checks are unchanged.

After conversion, all publicly reachable older delivery/supply/business/snapshot writers fail closed, including old reset and migration entry points. Never restore mail JSON, silently use an older writer or fall back to browser business storage. Old tabs should preserve unsaved text and refresh. Recovery requires a compatible forward fix.

## Authorization, approval and limits

Every mailbox/message/draft key and FK includes the tenant. Authenticated non-anonymous members can SELECT their own tenant through RLS. Direct writes, arbitrary-tenant private helpers, anonymous/viewer/revoked writes and cross-tenant message/account links are denied. RPC implementations derive actor/tenant from verified membership and share workspace revision CAS; invalid payloads roll back all changes.

A draft is either unapproved with no approved body, or simulated-approved with a nonblank body exactly equal to its reviewed body. Inbox/case edits clear approval. Ordinary saves cannot retain an existing approved flag while changing its body, even through the compatibility API; review must be renewed after the edit. The repository returns no success after a stale/failed write, and the mounted UI preserves unsaved drafts.

This is fictional persistence, not a production send/approval system. Whole-state compatibility can still construct an initial simulated approval; approved-body binding is not proof of human authority, connector authorization, actor/expiry or a sent message. Audited action-specific approvals/outbox, threading/provider IDs, raw email/attachments/private storage, protocol adapters, synchronization and credential handling remain future gates. No live mailbox/provider contract is claimed.

## Validation and rollout

Unit/database tests execute all five actual migrations in embedded PostgreSQL and cover four conversion formats, stable IDs/reordering, arbitrary providers/multiple explicit accounts, quote/message and message/account FKs, unchanged untrusted/Czech text, null legacy relationships, draft review invalidation, stale/racing/CAS saves, older-writer denial, two-tenant/role denial, atomic malformed-payload rollback, source-FK enforcement and dependent reset. Fake-provider cloud browser coverage verifies persisted address filters and drafts/reload without browser business storage. Desktop/mobile screenshots, keyboard and Axe contrast checks cover the revised inbox. See [validation evidence](VALIDATION.md).

Before rollout: install the two local migrations in order, deploy the compatible application, then complete human hosted fictional-account acceptance of login, first load/conversion, addresses/source links and drafts/save/reload/reset. Do not bulk convert/reset hosted accounts as a test.
