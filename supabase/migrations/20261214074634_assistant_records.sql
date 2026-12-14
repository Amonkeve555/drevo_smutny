-- One fictional assistant conversation. No hosted model, external tools or approval authority.
alter table public.bh_record_workspaces add column assistant_version integer not null default 0 check(assistant_version in (0,1));
create table public.bh_assistant_conversations (
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
 id text not null check(id='default'), primary key(tenant_id,id)
);
create table public.bh_assistant_turns (
 tenant_id uuid not null, conversation_id text not null,
 id text not null check(id ~ '^[A-Za-z0-9_-]{1,120}$'), position integer not null check(position>=0),
 question text not null, answer text not null, target_tab integer not null check(target_tab between 0 and 11), source text,
 extras jsonb not null check(jsonb_typeof(extras)='object' and not extras ?| array['id','q','a','tab']),
 primary key(tenant_id,conversation_id,id), unique(tenant_id,conversation_id,position) deferrable initially deferred,
 foreign key(tenant_id,conversation_id) references public.bh_assistant_conversations(tenant_id,id) on delete cascade
);
do $$ declare name text; begin
 foreach name in array array['bh_assistant_conversations','bh_assistant_turns'] loop
  execute format('alter table public.%I enable row level security',name);
  execute format('revoke all on public.%I from anon,authenticated',name);
  execute format('grant select on public.%I to authenticated',name);
  execute format('create policy members_read on public.%I for select to authenticated using (not coalesce(((select auth.jwt())->>''is_anonymous'')::boolean,false) and exists(select 1 from public.bh_memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',name,name);
 end loop;
end $$;
create function business_hub_private.read_assistant_records(tenant uuid) returns jsonb language sql stable set search_path='' as $$
 select business_hub_private.read_mail_records(tenant) || jsonb_build_object(
 'conversation',(select jsonb_build_object('id',id) from public.bh_assistant_conversations where tenant_id=tenant),
 'turns',coalesce((select jsonb_agg(to_jsonb(t)-'tenant_id' order by position) from public.bh_assistant_turns t where tenant_id=tenant),'[]'));
$$;
create function business_hub_private.get_assistant_workspace() returns jsonb language plpgsql security definer set search_path='' as $$
declare workspace jsonb; tenant uuid;
begin
 workspace:=business_hub_private.get_mail_workspace(); tenant:=(workspace->>'tenantId')::uuid;
 if exists(select 1 from public.bh_record_workspaces where tenant_id=tenant and assistant_version=1) then
  return (workspace-'mailRecords'-'deliveryRecords'-'supplyRecords'-'records'-'legacyState') || jsonb_build_object('assistantRecords',business_hub_private.read_assistant_records(tenant));
 end if;
 return workspace;
end $$;
create function business_hub_private.write_assistant_records(expected_revision integer,payload jsonb,mode text) returns integer language plpgsql set search_path='' as $$
declare tenant uuid; snapshot public.bh_demo_snapshots; current_version integer; mail integer; saved integer;
begin
 tenant:=business_hub_private.workspace_tenant(true);
 select * into strict snapshot from public.bh_demo_snapshots where tenant_id=tenant for update;
 select assistant_version,mail_version into current_version,mail from public.bh_record_workspaces where tenant_id=tenant;
 if mode='migrate' and current_version=1 then return snapshot.revision; end if;
 if snapshot.revision is distinct from expected_revision then return null; end if;
 if mode not in ('migrate','save','reset') or (mode<>'migrate' and current_version is distinct from 1) then raise check_violation using message='Assistant migration required'; end if;
 if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>2097152
  or jsonb_typeof(payload->'remainder') is distinct from 'object' or (payload->'remainder') ? 'chat'
  or jsonb_typeof(payload->'conversation') is distinct from 'object' or (payload->'conversation'->>'id') is distinct from 'default'
  or jsonb_typeof(payload->'turns') is distinct from 'array' then raise check_violation using message='Invalid assistant payload'; end if;
 if exists(select 1 from jsonb_populate_recordset(null::public.bh_assistant_turns,payload->'turns') where conversation_id is distinct from 'default' or position is null or id is null)
  or exists(select 1 from (select position,row_number() over(order by position)-1 as expected from jsonb_populate_recordset(null::public.bh_assistant_turns,payload->'turns')) t where position<>expected)
  then raise check_violation using message='Invalid assistant turn sequence'; end if;
 saved:=business_hub_private.write_mail_records(expected_revision,payload,
  case when mail is distinct from 1 then 'migrate' when mode='migrate' then 'save' else mode end);
 if saved is null then raise serialization_failure using message='Workspace changed'; end if;
 insert into public.bh_assistant_conversations(tenant_id,id) values(tenant,'default') on conflict do nothing;
 delete from public.bh_assistant_turns where tenant_id=tenant;
 insert into public.bh_assistant_turns(tenant_id,conversation_id,id,position,question,answer,target_tab,source,extras)
 select tenant,conversation_id,id,position,question,answer,target_tab,source,extras from jsonb_populate_recordset(null::public.bh_assistant_turns,payload->'turns');
 update public.bh_record_workspaces set assistant_version=1 where tenant_id=tenant;
 return saved;
end $$;
create function business_hub_private.write_mail_compat(expected_revision integer,payload jsonb,mode text) returns integer language plpgsql set search_path='' as $$
declare tenant uuid;
begin
 tenant:=business_hub_private.workspace_tenant(true);
 perform 1 from public.bh_demo_snapshots where tenant_id=tenant for update;
 if exists(select 1 from public.bh_record_workspaces where tenant_id=tenant and assistant_version=1) then raise check_violation using message='Assistant migrated; update the application'; end if;
 return business_hub_private.write_mail_records(expected_revision,payload,mode);
end $$;
create or replace function business_hub_private.save_mail_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_mail_compat(expected_revision,payload,'save') $$;
create or replace function business_hub_private.migrate_mail_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_mail_compat(expected_revision,payload,'migrate') $$;
create or replace function business_hub_private.reset_mail_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_mail_compat(expected_revision,payload,'reset') $$;
create function business_hub_private.save_assistant_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_assistant_records(expected_revision,payload,'save') $$;
create function business_hub_private.migrate_assistant_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_assistant_records(expected_revision,payload,'migrate') $$;
create function business_hub_private.reset_assistant_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_assistant_records(expected_revision,payload,'reset') $$;
create function public.get_assistant_workspace() returns jsonb language sql security invoker set search_path='' as $$ select business_hub_private.get_assistant_workspace() $$;
create function public.save_assistant_workspace(expected_revision integer,payload jsonb) returns integer language sql security invoker set search_path='' as $$ select business_hub_private.save_assistant_workspace(expected_revision,payload) $$;
create function public.migrate_assistant_workspace(expected_revision integer,payload jsonb) returns integer language sql security invoker set search_path='' as $$ select business_hub_private.migrate_assistant_workspace(expected_revision,payload) $$;
create function public.reset_assistant_workspace(expected_revision integer,payload jsonb) returns integer language sql security invoker set search_path='' as $$ select business_hub_private.reset_assistant_workspace(expected_revision,payload) $$;
revoke all on function business_hub_private.read_assistant_records(uuid),business_hub_private.write_assistant_records(integer,jsonb,text),business_hub_private.write_mail_compat(integer,jsonb,text) from public,anon,authenticated;
revoke all on function public.get_assistant_workspace(),business_hub_private.get_assistant_workspace(),public.save_assistant_workspace(integer,jsonb),business_hub_private.save_assistant_workspace(integer,jsonb),public.migrate_assistant_workspace(integer,jsonb),business_hub_private.migrate_assistant_workspace(integer,jsonb),public.reset_assistant_workspace(integer,jsonb),business_hub_private.reset_assistant_workspace(integer,jsonb) from public,anon,authenticated;
grant execute on function public.get_assistant_workspace(),business_hub_private.get_assistant_workspace(),public.save_assistant_workspace(integer,jsonb),business_hub_private.save_assistant_workspace(integer,jsonb),public.migrate_assistant_workspace(integer,jsonb),business_hub_private.migrate_assistant_workspace(integer,jsonb),public.reset_assistant_workspace(integer,jsonb),business_hub_private.reset_assistant_workspace(integer,jsonb) to authenticated;
notify pgrst,'reload schema';
