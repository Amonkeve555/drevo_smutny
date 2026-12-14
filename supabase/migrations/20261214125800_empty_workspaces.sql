-- Separate the one personal demo home from additional owned empty workspaces.
alter table public.bh_team_audit_events drop constraint bh_team_audit_events_kind_check;
alter table public.bh_team_audit_events add constraint bh_team_audit_events_kind_check check(kind in ('invite-created','invite-revoked','invite-accepted','role-changed','member-removed','renamed','workspace-created'));
alter table public.bh_tenants add column home_actor uuid references auth.users(id) on delete restrict;
update public.bh_tenants set home_actor=created_by;
alter table public.bh_tenants add constraint bh_tenants_home_actor_key unique(home_actor);
alter table public.bh_tenants alter column home_actor set default auth.uid();
alter table public.bh_tenants drop constraint bh_tenants_created_by_key;
create index bh_tenants_creator on public.bh_tenants(created_by);
alter table public.bh_tenants add column starter_mode text not null default 'demo' check(starter_mode in ('demo','empty'));
alter table public.bh_tenants add column creation_name text;
create or replace function business_hub_private.seed_tenant_supply() returns trigger language plpgsql security definer set search_path='' as $$ begin
 if new.starter_mode='demo' then perform business_hub_private.seed_supply_catalog(new.id);end if;return new;
end $$;
-- Retain the original fictional home initializer and pre-enrollment compatibility, with an explicit unique home key.
do $$ declare definition text; begin
 select pg_get_functiondef('business_hub_private.get_snapshot_workspace_v1_pre_team()'::regprocedure) into definition;
 if position('on conflict (created_by)' in definition)=0 or position('where created_by = actor' in definition)=0 then raise check_violation using message='Unexpected home initializer';end if;
 definition:=replace(replace(definition,'on conflict (created_by)','on conflict (home_actor)'),'where created_by = actor','where home_actor = actor');execute definition;
 select pg_get_functiondef('business_hub_private.workspace_tenant(boolean)'::regprocedure) into definition;
 definition:=replace(definition,'t.created_by=actor','t.home_actor=actor');execute definition;
 select pg_get_functiondef('business_hub_private.save_snapshot_workspace_v1(integer,jsonb)'::regprocedure) into definition;
 definition:=replace(definition,'t.created_by=actor','t.home_actor=actor');execute definition;
end $$;
create or replace function business_hub_private.enroll_team() returns void language plpgsql set search_path='' as $$
declare actor uuid:=business_hub_private.team_actor(); home uuid; begin
 if exists(select 1 from public.bh_workspace_selections where user_id=actor) then return;end if;
 if not exists(select 1 from public.bh_tenants where home_actor=actor) then perform business_hub_private.get_snapshot_workspace_v1_pre_team();end if;
 select id into strict home from public.bh_tenants where home_actor=actor;
 if not exists(select 1 from public.bh_memberships where user_id=actor and tenant_id=home) then select tenant_id into home from public.bh_memberships where user_id=actor order by tenant_id limit 1;end if;
 if home is null then raise insufficient_privilege using message='Membership required';end if;
 insert into public.bh_workspace_selections(user_id,tenant_id) values(actor,home) on conflict do nothing;
end $$;
-- Keep metadata read-only, now against each tenant's actual catalog rather than a fixed fixture count.
do $$ declare definition text; begin
 select pg_get_functiondef('business_hub_private.write_supply_records(integer,jsonb,text)'::regprocedure) into definition;
 definition:=replace(definition,'jsonb_array_length(payload->''suppliers'')<>2','jsonb_array_length(payload->''suppliers'')<>(select count(*) from public.bh_suppliers where tenant_id=tenant)');
 definition:=replace(definition,'jsonb_array_length(payload->''products'')<>6','jsonb_array_length(payload->''products'')<>(select count(*) from public.bh_products where tenant_id=tenant)');execute definition;
 select pg_get_functiondef('business_hub_private.get_team_workspace()'::regprocedure) into definition;
 definition:=replace(definition,'''workspaceName'',(select name from public.bh_tenants where id=tenant)','''workspaceKind'',(select starter_mode from public.bh_tenants where id=tenant),''workspaceName'',(select name from public.bh_tenants where id=tenant)');execute definition;
 select pg_get_functiondef('business_hub_private.team_context()'::regprocedure) into definition;
 definition:=replace(definition,'''id'',t.id,''name'',t.name,''role'',m.role','''id'',t.id,''name'',t.name,''role'',m.role,''kind'',t.starter_mode');execute definition;
end $$;

create function business_hub_private.create_empty_workspace(expected_tenant uuid,expected_selection integer,request_id uuid,workspace_name text,confirmed boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=business_hub_private.team_actor(); existing public.bh_tenants; inserted boolean; begin
 perform business_hub_private.check_team_scope($1,$2);
 if confirmed is distinct from true or request_id is null or length(btrim(workspace_name)) not between 1 and 120 or workspace_name is null then raise check_violation using message='Reviewed workspace name required';end if;
 insert into public.bh_tenants(id,name,created_by,home_actor,starter_mode,creation_name)
 values(request_id,btrim(workspace_name),actor,null,'empty',btrim(workspace_name)) on conflict(id) do nothing returning true into inserted;
 select * into strict existing from public.bh_tenants where id=request_id for update;
 if existing.created_by<>actor or existing.starter_mode<>'empty' or existing.creation_name is distinct from btrim(workspace_name) then raise check_violation using message='Workspace request changed';end if;
 if not coalesce(inserted,false) then
  if not exists(select 1 from public.bh_memberships where tenant_id=request_id and user_id=actor) then raise insufficient_privilege using message='Membership required';end if;
  return business_hub_private.team_context();
 end if;
 insert into public.bh_memberships(tenant_id,user_id,role) values(request_id,actor,'owner');
 -- Initialize normalized empty records directly. Never call the demo catalog seeder for this tenant.
 insert into public.bh_demo_snapshots(tenant_id,state,updated_by) values(request_id,'{}'::jsonb,actor);
 insert into public.bh_record_workspaces(tenant_id,supply_version,delivery_version,mail_version,assistant_version) values(request_id,1,1,1,1);
 insert into public.bh_delivery_plans(tenant_id,id,manual_km) values(request_id,'default',0);
 insert into public.bh_assistant_conversations(tenant_id,id) values(request_id,'default');
 update public.bh_tenants set team_revision=1 where id=request_id;
 insert into public.bh_team_audit_events(tenant_id,team_revision,actor_id,kind) values(request_id,1,actor,'workspace-created');
 return business_hub_private.team_context();
end $$;
create function public.create_empty_workspace(expected_tenant uuid,expected_selection integer,request_id uuid,workspace_name text,confirmed boolean) returns jsonb language sql security invoker set search_path='' as $$select business_hub_private.create_empty_workspace($1,$2,$3,$4,$5)$$;
revoke all on function public.create_empty_workspace(uuid,integer,uuid,text,boolean),business_hub_private.create_empty_workspace(uuid,integer,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.create_empty_workspace(uuid,integer,uuid,text,boolean),business_hub_private.create_empty_workspace(uuid,integer,uuid,text,boolean) to authenticated;
notify pgrst,'reload schema';
