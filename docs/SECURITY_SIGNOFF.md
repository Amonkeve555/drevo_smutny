# v0.11 security sign-off

Accepted by the owner (Marek) on 2026-12-15 in the project thread, choosing "approve now, without backups". This closes the v0.11 real-data security gate with the accepted risks listed below.

## Verified before sign-off (2026-12-15)

- Hosted Supabase: every table in `public` and `business_hub_private` has row-level security enabled. Security advisor shows only an informational note for three intentionally policy-less tables (`bh_document_contents`, `bh_outbox_claims`, `bh_simulation_receipts`; reachable only through private definers) and the leaked-password warning below.
- Two-tenant negative tests across team, documents, access review, actions/outbox, catalog, stock and business records (`npm test`).
- Roles (owner/operator/viewer), email-bound invitations and revocation ([TEAM_ACCESS](TEAM_ACCESS.md)); private documents ([PRIVATE_DOCUMENTS](PRIVATE_DOCUMENTS.md)); audit; access review and retention ([ACCESS_REVIEW](ACCESS_REVIEW.md)).
- Version-bound approvals and outbox processing verified under real multi-connection concurrency and worker crashes ([OUTBOX_PROCESSING](OUTBOX_PROCESSING.md)).
- The browser receives only the publishable key; the server rejects privileged/service-role keys (`src/server/supabase/config.ts`).
- Live AI and real sends/orders remain disabled; any real send/order still needs human approval of concrete content.

## Accepted risks

1. **No backups.** Hosted Supabase is on the Free plan without automatic backups, and no hosted restore drill has run (tooling in PR #8, open). Lost or corrupted real data may be unrecoverable. The owner accepted this explicitly; revisit before relying on the data.
2. **Leaked password protection is disabled** in Supabase Auth (advisor warning; requires a paid plan).
3. **Retention for real business records is undecided.** Nothing is deleted automatically; legal retention periods (e.g. accounting documents) must be decided before any deletion policy.
4. **Hosted acceptance** of v0.11 slices was done by Claude; the owner personally tested invitations only.

Live AI (v0.12), real email (v0.13) and routing (v0.14) each need their own approval before enabling.
