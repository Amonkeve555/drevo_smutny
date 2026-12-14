-- v0.11 foundation: committed workspace-save metadata, not action approval or full business audit.
create table public.bh_workspace_audit_events (
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
 revision integer not null check(revision>0), previous_revision integer not null check(previous_revision>=0),
 actor_id uuid, recorded_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,revision), check(revision=previous_revision+1)
);
alter table public.bh_workspace_audit_events enable row level security;
revoke all on public.bh_workspace_audit_events from anon,authenticated;
grant select on public.bh_workspace_audit_events to authenticated;
create policy members_read on public.bh_workspace_audit_events for select to authenticated using (
 not coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false)
 and exists(select 1 from public.bh_memberships m where m.tenant_id=bh_workspace_audit_events.tenant_id and m.user_id=(select auth.uid()))
);
-- Actor IDs are retained without an auth.users FK so account deletion cannot rewrite history.
-- Application roles cannot insert/update/delete; database administrators remain privileged.
create function business_hub_private.record_workspace_change() returns trigger language plpgsql security definer set search_path='' as $$ begin
 if new.revision is not distinct from old.revision then return new; end if;
 if new.tenant_id is distinct from old.tenant_id or new.revision is distinct from old.revision+1 then
  raise check_violation using message='Invalid audited workspace revision';
 end if;
 insert into public.bh_workspace_audit_events(tenant_id,revision,previous_revision,actor_id)
 values(new.tenant_id,new.revision,old.revision,auth.uid());
 return new;
end $$;
create trigger bh_workspace_change_audit after update of revision on public.bh_demo_snapshots
 for each row execute function business_hub_private.record_workspace_change();
create function business_hub_private.list_workspace_audit(before_revision integer,page_size integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; items jsonb; next_cursor integer;
begin
 tenant:=business_hub_private.workspace_tenant(false);
 if page_size is null or page_size<1 or page_size>100 or (before_revision is not null and before_revision<1) then
  raise check_violation using message='Invalid audit page';
 end if;
 select coalesce(jsonb_agg(to_jsonb(e)-'tenant_id' order by revision desc),'[]') into items from (
  select * from public.bh_workspace_audit_events where tenant_id=tenant and (before_revision is null or revision<before_revision)
  order by revision desc limit page_size+1
 ) e;
 if jsonb_array_length(items)>page_size then
  items:=items-page_size;
  next_cursor:=(items->(page_size-1)->>'revision')::integer;
 end if;
 return jsonb_build_object('items',items,'nextBeforeRevision',next_cursor);
end $$;
create function public.list_workspace_audit(before_revision integer default null,page_size integer default 25) returns jsonb language sql security invoker set search_path='' as $$
 select business_hub_private.list_workspace_audit(before_revision,page_size)
$$;
revoke all on function business_hub_private.record_workspace_change() from public,anon,authenticated;
revoke all on function public.list_workspace_audit(integer,integer),business_hub_private.list_workspace_audit(integer,integer) from public,anon,authenticated;
grant execute on function public.list_workspace_audit(integer,integer),business_hub_private.list_workspace_audit(integer,integer) to authenticated;
notify pgrst,'reload schema';
