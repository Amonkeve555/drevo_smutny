-- Partial workspace saves: the application sends only the top-level record sections
-- that changed (for example only `orders`), instead of the whole company payload.
-- Unchanged sections are taken from the stored records inside the same transaction
-- and the full payload goes through the existing writer, so every validation
-- (stock ledger, approvals, catalog rules, quote sources) still sees the whole state.
-- Additive: no existing function or table changes.
create function business_hub_private.save_team_workspace_changes(expected_tenant uuid,expected_selection integer,expected_revision integer,changes jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare tenant uuid; current_revision integer;
begin
 if jsonb_typeof(changes) is distinct from 'object' or octet_length(changes::text)>2097152
  or exists(select 1 from jsonb_object_keys(changes) k where k not in (
   'remainder','quotes','lines','revisions','revision_lines','orders',
   'suppliers','supplier_contacts','products','purchases','purchase_items','stock_movements',
   'delivery_plan','delivery_stops','mailboxes','messages','reply_drafts','conversation','turns'))
  then raise check_violation using message='Invalid workspace changes'; end if;
 tenant:=business_hub_private.check_team_scope(expected_tenant,expected_selection);
 perform business_hub_private.workspace_tenant(true);
 -- Lock first so the stored sections we merge belong to exactly expected_revision.
 select revision into strict current_revision from public.bh_demo_snapshots where tenant_id=tenant for update;
 if current_revision is distinct from expected_revision then return null; end if;
 if not exists(select 1 from public.bh_record_workspaces where tenant_id=tenant and assistant_version=1)
  then raise check_violation using message='Assistant migration required'; end if;
 return business_hub_private.write_team_workspace(expected_tenant,expected_selection,expected_revision,
  business_hub_private.read_assistant_records(tenant)||changes,'save');
end $$;
create function public.save_team_workspace_changes(expected_tenant uuid,expected_selection integer,expected_revision integer,changes jsonb)
returns integer language sql security invoker set search_path='' as $$ select business_hub_private.save_team_workspace_changes($1,$2,$3,$4) $$;
revoke all on function public.save_team_workspace_changes(uuid,integer,integer,jsonb),business_hub_private.save_team_workspace_changes(uuid,integer,integer,jsonb) from public,anon,authenticated;
grant execute on function public.save_team_workspace_changes(uuid,integer,integer,jsonb),business_hub_private.save_team_workspace_changes(uuid,integer,integer,jsonb) to authenticated;
notify pgrst,'reload schema';
