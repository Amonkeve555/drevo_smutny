-- Cover complete version/payload-bound approval foreign keys.
create index bh_action_proposals_version on public.bh_action_proposals(tenant_id,id,version);
create index bh_action_approvals_payload on public.bh_action_approvals(tenant_id,proposal_id,version,payload_hash,connector);
