-- Cover the selection tenant FK used during tenant lifecycle checks.
create index bh_workspace_selections_tenant on public.bh_workspace_selections(tenant_id);
