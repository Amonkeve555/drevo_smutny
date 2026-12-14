-- Shared fictional workspaces; invitation codes are hashed and never sent by this schema.
-- Shared data must survive removal of the original creator account; account deletion requires explicit tenant lifecycle handling.
alter table public.bh_tenants drop constraint bh_tenants_created_by_fkey;
alter table public.bh_tenants add constraint bh_tenants_created_by_fkey foreign key(created_by) references auth.users(id) on delete restrict;
alter table public.bh_tenants add column team_revision integer not null default 0 check(team_revision>=0);
create table public.bh_workspace_selections (
 user_id uuid primary key references auth.users(id) on delete cascade,
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
 selection_version integer not null default 1 check(selection_version>0)
);
create table public.bh_team_invitations (
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
 id uuid not null, email text not null check(business_hub_private.valid_mail_address(email) and email=lower(btrim(email))),
 role text not null check(role in ('operator','viewer')), token_hash text not null check(token_hash ~ '^[a-f0-9]{64}$'),
 status text not null default 'pending' check(status in ('pending','revoked','accepted')),
 created_at timestamptz not null default clock_timestamp(), expires_at timestamptz not null default (clock_timestamp()+interval '24 hours'),
 created_by uuid not null, accepted_by uuid, primary key(tenant_id,id), unique(token_hash),
 check((status='accepted')=(accepted_by is not null))
);
create table public.bh_team_audit_events (
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade, team_revision integer not null check(team_revision>0),
 actor_id uuid not null, kind text not null check(kind in ('invite-created','invite-revoked','invite-accepted','role-changed','member-removed','renamed')),
 subject_user_id uuid, invite_id uuid, role_before text, role_after text,
 recorded_at timestamptz not null default clock_timestamp(), primary key(tenant_id,team_revision)
);
alter table public.bh_workspace_selections enable row level security;
revoke all on public.bh_workspace_selections from anon,authenticated;
grant select on public.bh_workspace_selections to authenticated;
create policy selection_self on public.bh_workspace_selections for select to authenticated using(user_id=(select auth.uid()) and not coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false));
do $$ declare tbl text; begin foreach tbl in array array['bh_team_invitations','bh_team_audit_events'] loop
 execute format('alter table public.%I enable row level security',tbl);
 execute format('revoke all on public.%I from anon,authenticated',tbl);
 execute format('grant select on public.%I to authenticated',tbl);
 execute format('create policy owners_read on public.%I for select to authenticated using (not coalesce(((select auth.jwt())->>''is_anonymous'')::boolean,false) and exists(select 1 from public.bh_memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and m.role=''owner''))',tbl,tbl);
end loop; end $$;
-- Do not expose hashes even to owners through the Data API. RPC lists safe metadata.
revoke select on public.bh_team_invitations from authenticated;

create function business_hub_private.team_actor() returns uuid language plpgsql set search_path='' as $$ begin
 if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise insufficient_privilege using message='Authentication required'; end if;
 return auth.uid();
end $$;
create function business_hub_private.legacy_team_guard() returns void language plpgsql set search_path='' as $$ begin
 perform business_hub_private.team_actor();
 if exists(select 1 from public.bh_workspace_selections where user_id=auth.uid()) then raise insufficient_privilege using message='Scoped application required'; end if;
end $$;
-- Keep old RPCs working only until this actor first enrolls. Rename/revoke implementations,
-- then wrap every previously granted private entry point. Internal record helpers remain private.
do $$ declare p record; renamed text; begin
 for p in select proc.proname,pg_get_function_identity_arguments(proc.oid) args,pg_get_function_result(proc.oid) result,
  case when proc.pronargs=0 then '' when proc.proname='list_workspace_audit' then '$1,$2' else '$1,$2' end callargs
 from pg_proc proc join pg_namespace n on n.oid=proc.pronamespace
 where n.nspname='business_hub_private' and proc.proname not in ('team_actor','legacy_team_guard') and has_function_privilege('authenticated',proc.oid,'execute') loop
  renamed:=p.proname||'_pre_team';
  execute format('alter function business_hub_private.%I(%s) rename to %I',p.proname,p.args,renamed);
  execute format('revoke all on function business_hub_private.%I(%s) from public,anon,authenticated',renamed,p.args);
  execute format('create function business_hub_private.%I(%s) returns %s language plpgsql security definer set search_path='''' as $body$ begin perform business_hub_private.legacy_team_guard(); return business_hub_private.%I(%s); end $body$',p.proname,p.args,p.result,renamed,p.callargs);
  execute format('revoke all on function business_hub_private.%I(%s) from public,anon,authenticated',p.proname,p.args);
  execute format('grant execute on function business_hub_private.%I(%s) to authenticated',p.proname,p.args);
 end loop;
end $$;
create or replace function business_hub_private.workspace_tenant(writing boolean) returns uuid language plpgsql set search_path='' as $$
declare tenant uuid; actor uuid:=business_hub_private.team_actor(); begin
 select tenant_id into tenant from public.bh_workspace_selections where user_id=actor for share;
 if not found then
  select t.id into tenant from public.bh_tenants t join public.bh_memberships m on m.tenant_id=t.id where t.created_by=actor and m.user_id=actor and (not writing or m.role in ('owner','operator')) for share of m;
 else
  perform 1 from public.bh_memberships where tenant_id=tenant and user_id=actor and (not writing or role in ('owner','operator')) for share;
  if not found then raise insufficient_privilege using message='Membership required'; end if;
 end if;
 if tenant is null then raise insufficient_privilege using message='Membership required'; end if;
 return tenant;
end $$;
create function business_hub_private.enroll_team() returns void language plpgsql set search_path='' as $$
declare actor uuid:=business_hub_private.team_actor(); home uuid; begin
 if exists(select 1 from public.bh_workspace_selections where user_id=actor) then return; end if;
 if not exists(select 1 from public.bh_tenants where created_by=actor) then perform business_hub_private.get_snapshot_workspace_v1_pre_team(); end if;
 select id into strict home from public.bh_tenants where created_by=actor;
 -- A removed home membership is not recreated. Existing accessible shared firms can still be selected.
 if not exists(select 1 from public.bh_memberships where user_id=actor and tenant_id=home) then
  select tenant_id into home from public.bh_memberships where user_id=actor order by tenant_id limit 1;
 end if;
 if home is null then raise insufficient_privilege using message='Membership required'; end if;
 insert into public.bh_workspace_selections(user_id,tenant_id) values(actor,home) on conflict do nothing;
end $$;
create function business_hub_private.check_team_scope(expected_tenant uuid,expected_selection integer) returns uuid language plpgsql set search_path='' as $$
declare s public.bh_workspace_selections; begin
 select * into s from public.bh_workspace_selections where user_id=business_hub_private.team_actor() for share;
 if not found or s.tenant_id is distinct from expected_tenant or s.selection_version is distinct from expected_selection then raise serialization_failure using message='Workspace selection changed'; end if;
 return business_hub_private.workspace_tenant(false);
end $$;
create function business_hub_private.get_team_workspace() returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; snapshot public.bh_demo_snapshots; marks public.bh_record_workspaces; result jsonb; begin
 perform business_hub_private.enroll_team(); tenant:=business_hub_private.workspace_tenant(false);
 select * into strict snapshot from public.bh_demo_snapshots where tenant_id=tenant for share;
 select * into marks from public.bh_record_workspaces where tenant_id=tenant;
 result:=jsonb_build_object('tenantId',tenant,'revision',snapshot.revision,'selectionVersion',(select selection_version from public.bh_workspace_selections where user_id=auth.uid()),'role',(select role from public.bh_memberships where tenant_id=tenant and user_id=auth.uid()),'workspaceName',(select name from public.bh_tenants where id=tenant));
 if marks.assistant_version=1 then return result||jsonb_build_object('assistantRecords',business_hub_private.read_assistant_records(tenant));
 elsif marks.mail_version=1 then return result||jsonb_build_object('mailRecords',business_hub_private.read_mail_records(tenant));
 elsif marks.delivery_version=1 then return result||jsonb_build_object('deliveryRecords',business_hub_private.read_delivery_records(tenant));
 elsif marks.supply_version=1 then return result||jsonb_build_object('supplyRecords',business_hub_private.read_supply_records(tenant));
 elsif marks.schema_version=1 then return result||jsonb_build_object('records',business_hub_private.read_records(tenant));
 else return result||jsonb_build_object('legacyState',snapshot.state); end if;
end $$;
create function business_hub_private.write_team_workspace(expected_tenant uuid,expected_selection integer,expected_revision integer,payload jsonb,mode text) returns integer language plpgsql set search_path='' as $$
declare tenant uuid; begin
 tenant:=business_hub_private.check_team_scope(expected_tenant,expected_selection);
 perform business_hub_private.workspace_tenant(true);
 if mode='reset' and not exists(select 1 from public.bh_memberships where tenant_id=tenant and user_id=auth.uid() and role='owner') then raise insufficient_privilege using message='Owner required'; end if;
 return business_hub_private.write_assistant_records(expected_revision,payload,mode);
end $$;
create function business_hub_private.save_team_workspace(expected_tenant uuid,expected_selection integer,expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_team_workspace($1,$2,$3,$4,'save') $$;
create function business_hub_private.migrate_team_workspace(expected_tenant uuid,expected_selection integer,expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_team_workspace($1,$2,$3,$4,'migrate') $$;
create function business_hub_private.reset_team_workspace(expected_tenant uuid,expected_selection integer,expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_team_workspace($1,$2,$3,$4,'reset') $$;
create function business_hub_private.list_team_audit(expected_tenant uuid,expected_selection integer,before_revision integer,page_size integer) returns jsonb language plpgsql security definer set search_path='' as $$ begin
 perform business_hub_private.check_team_scope($1,$2);
 return business_hub_private.list_workspace_audit_pre_team($3,$4);
end $$;

create function business_hub_private.team_context() returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; ownrole text; selected public.bh_workspace_selections; result jsonb; begin
 perform business_hub_private.enroll_team();
 select * into strict selected from public.bh_workspace_selections where user_id=auth.uid() for share;
 tenant:=selected.tenant_id;
 select role into ownrole from public.bh_memberships where tenant_id=tenant and user_id=auth.uid() for share;
 result:=jsonb_build_object('scope',jsonb_build_object('tenantId',tenant,'selectionVersion',selected.selection_version),
  'workspaces',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'role',m.role) order by t.name,t.id) from public.bh_memberships m join public.bh_tenants t on t.id=m.tenant_id where m.user_id=auth.uid()),'[]'),
  'role',ownrole,'name',case when ownrole is not null then (select name from public.bh_tenants where id=tenant) else null end,
  'teamRevision',case when ownrole='owner' then (select team_revision from public.bh_tenants where id=tenant) else null end,
  'members','[]'::jsonb,'invitations','[]'::jsonb,'events','[]'::jsonb);
 if ownrole='owner' then return result||jsonb_build_object(
  'members',(select coalesce(jsonb_agg(jsonb_build_object('userId',m.user_id,'email',u.email,'role',m.role) order by u.email,m.user_id),'[]') from public.bh_memberships m join auth.users u on u.id=m.user_id where m.tenant_id=tenant),
  'invitations',(select coalesce(jsonb_agg(to_jsonb(i)-'tenant_id'-'token_hash' order by created_at desc),'[]') from (select * from public.bh_team_invitations where tenant_id=tenant order by created_at desc limit 100) i),
  'events',(select coalesce(jsonb_agg(to_jsonb(e)-'tenant_id' order by team_revision desc),'[]') from (select * from public.bh_team_audit_events where tenant_id=tenant order by team_revision desc limit 50) e));
 end if; return result;
end $$;
create function business_hub_private.switch_team(expected_tenant uuid,expected_selection integer,target_tenant uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.bh_workspace_selections; begin
 perform business_hub_private.team_actor();
 select * into strict s from public.bh_workspace_selections where user_id=auth.uid() for update;
 if s.tenant_id is distinct from expected_tenant or s.selection_version is distinct from expected_selection then raise serialization_failure using message='Workspace selection changed'; end if;
 perform 1 from public.bh_memberships where tenant_id=target_tenant and user_id=auth.uid() for share;
 if not found then raise insufficient_privilege using message='Membership required'; end if;
 if s.tenant_id<>target_tenant then update public.bh_workspace_selections set tenant_id=target_tenant,selection_version=selection_version+1 where user_id=auth.uid(); end if;
 return business_hub_private.team_context();
end $$;

create function business_hub_private.manage_team(expected_tenant uuid,expected_selection integer,expected_team_revision integer,command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; actor uuid:=business_hub_private.team_actor(); current_rev integer; kind text:=command->>'kind'; subject uuid; oldrole text; newrole text; invite uuid; existing public.bh_team_invitations; allowed text[]; begin
 perform 1 from public.bh_workspace_selections where user_id=actor and tenant_id=expected_tenant and selection_version=expected_selection for share;
 if not found then raise serialization_failure using message='Workspace selection changed'; end if;
 tenant:=expected_tenant;
 select team_revision into strict current_rev from public.bh_tenants where id=tenant for update;
 perform 1 from public.bh_memberships where tenant_id=tenant and user_id=actor and role='owner' for update;
 if not found then raise insufficient_privilege using message='Owner required'; end if;
 if current_rev is distinct from expected_team_revision then raise serialization_failure using message='Team changed'; end if;
 if jsonb_typeof(command) is distinct from 'object' then raise check_violation using message='Invalid command'; end if;
 if kind='invite' then
  allowed:=array['kind','id','email','role','tokenHash'];
  if command-allowed<>'{}'::jsonb then raise check_violation using message='Unexpected command field'; end if;
  if not exists(select 1 from public.bh_record_workspaces where tenant_id=tenant and assistant_version=1) then raise check_violation using message='Workspace preparation required'; end if;
  invite:=(command->>'id')::uuid; newrole:=command->>'role';
  if newrole not in ('operator','viewer') or newrole is null or not business_hub_private.valid_mail_address(command->>'email') or (command->>'email') is distinct from lower(btrim(command->>'email')) or (command->>'tokenHash') !~ '^[a-f0-9]{64}$' or command->>'tokenHash' is null then raise check_violation using message='Invalid invitation'; end if;
  select * into existing from public.bh_team_invitations where tenant_id=tenant and id=invite;
  if found then
   if row(existing.email,existing.role,existing.token_hash) is distinct from row(command->>'email',newrole,command->>'tokenHash') then raise check_violation using message='Invitation request changed'; end if;
   return business_hub_private.team_context();
  end if;
  if exists(select 1 from public.bh_team_invitations where tenant_id=tenant and email=command->>'email' and status='pending' and expires_at>clock_timestamp()) then raise check_violation using message='Pending invitation exists'; end if;
  if (select count(*) from public.bh_team_invitations where tenant_id=tenant and status='pending' and expires_at>clock_timestamp())>=100 then raise check_violation using message='Invitation limit reached'; end if;
  insert into public.bh_team_invitations(tenant_id,id,email,role,token_hash,created_by) values(tenant,invite,command->>'email',newrole,command->>'tokenHash',actor);
 elsif kind='revoke-invite' then
  allowed:=array['kind','id','confirmed']; invite:=(command->>'id')::uuid;
  if command->'confirmed' is distinct from 'true'::jsonb then raise check_violation using message='Confirmation required'; end if;
  update public.bh_team_invitations set status='revoked' where tenant_id=tenant and id=invite and status='pending';
  if not found then raise check_violation using message='Invitation unavailable'; end if;
 elsif kind in ('role','remove') then
  allowed:=case when kind='role' then array['kind','userId','expectedRole','role','confirmed'] else array['kind','userId','expectedRole','confirmed'] end;
  subject:=(command->>'userId')::uuid;
  if command->'confirmed' is distinct from 'true'::jsonb then raise check_violation using message='Confirmation required'; end if;
  select role into oldrole from public.bh_memberships where tenant_id=tenant and user_id=subject for update;
  if not found or oldrole is distinct from command->>'expectedRole' then raise serialization_failure using message='Member changed'; end if;
  newrole:=case when kind='role' then command->>'role' else null end;
  if kind='role' and (newrole is null or newrole not in ('owner','operator','viewer')) then raise check_violation using message='Invalid role'; end if;
  if oldrole='owner' and newrole is distinct from 'owner' and (select count(*) from public.bh_memberships where tenant_id=tenant and role='owner')<=1 then raise check_violation using message='Last owner required'; end if;
  if kind='role' then update public.bh_memberships set role=newrole where tenant_id=tenant and user_id=subject;
  else delete from public.bh_memberships where tenant_id=tenant and user_id=subject; end if;
 elsif kind='rename' then
  allowed:=array['kind','name'];
  if length(btrim(command->>'name')) not between 1 and 120 or command->>'name' is null then raise check_violation using message='Invalid name'; end if;
  update public.bh_tenants set name=btrim(command->>'name') where id=tenant;
 else raise check_violation using message='Invalid command'; end if;
 if command-allowed<>'{}'::jsonb then raise check_violation using message='Unexpected command field'; end if;
 update public.bh_tenants set team_revision=team_revision+1 where id=tenant returning team_revision into current_rev;
 insert into public.bh_team_audit_events(tenant_id,team_revision,actor_id,kind,subject_user_id,invite_id,role_before,role_after)
 values(tenant,current_rev,actor,case kind when 'invite' then 'invite-created' when 'revoke-invite' then 'invite-revoked' when 'role' then 'role-changed' when 'remove' then 'member-removed' else 'renamed' end,subject,invite,oldrole,newrole);
 return business_hub_private.team_context();
end $$;
create function business_hub_private.accept_team_invite(token_hash text) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=business_hub_private.team_actor(); actor_email text; tenant uuid; invite public.bh_team_invitations; current_rev integer; begin
 select lower(u.email) into actor_email from auth.users u where u.id=actor and u.email_confirmed_at is not null;
 if actor_email is null or token_hash !~ '^[a-f0-9]{64}$' then raise insufficient_privilege using message='Invitation unavailable'; end if;
 select i.tenant_id into tenant from public.bh_team_invitations i where i.token_hash=accept_team_invite.token_hash and i.email=actor_email;
 if tenant is null then raise insufficient_privilege using message='Invitation unavailable'; end if;
 perform 1 from public.bh_tenants where id=tenant for update;
 select * into strict invite from public.bh_team_invitations i where i.token_hash=accept_team_invite.token_hash for update;
 if invite.status='accepted' and invite.accepted_by=actor and exists(select 1 from public.bh_memberships where tenant_id=tenant and user_id=actor) then return jsonb_build_object('tenantId',tenant); end if;
 if invite.status<>'pending' or invite.expires_at<=clock_timestamp() or invite.email<>actor_email then raise insufficient_privilege using message='Invitation unavailable'; end if;
 insert into public.bh_memberships(tenant_id,user_id,role) values(tenant,actor,invite.role) on conflict do nothing;
 update public.bh_team_invitations set status='accepted',accepted_by=actor where tenant_id=tenant and id=invite.id;
 update public.bh_tenants set team_revision=team_revision+1 where id=tenant returning team_revision into current_rev;
 insert into public.bh_team_audit_events(tenant_id,team_revision,actor_id,kind,subject_user_id,invite_id,role_after) values(tenant,current_rev,actor,'invite-accepted',actor,invite.id,(select role from public.bh_memberships where tenant_id=tenant and user_id=actor));
 return jsonb_build_object('tenantId',tenant);
end $$;
-- Expose only fixed scoped entry points. Never expose the generic internal writer or guard.
do $$ declare spec text; name text; args text; result text; calls text; begin
 foreach spec in array array[
 'get_team_workspace||jsonb|', 'team_context||jsonb|',
 'save_team_workspace|expected_tenant uuid,expected_selection integer,expected_revision integer,payload jsonb|integer|$1,$2,$3,$4',
 'migrate_team_workspace|expected_tenant uuid,expected_selection integer,expected_revision integer,payload jsonb|integer|$1,$2,$3,$4',
 'reset_team_workspace|expected_tenant uuid,expected_selection integer,expected_revision integer,payload jsonb|integer|$1,$2,$3,$4',
 'list_team_audit|expected_tenant uuid,expected_selection integer,before_revision integer,page_size integer|jsonb|$1,$2,$3,$4',
 'switch_team|expected_tenant uuid,expected_selection integer,target_tenant uuid|jsonb|$1,$2,$3',
 'manage_team|expected_tenant uuid,expected_selection integer,expected_team_revision integer,command jsonb|jsonb|$1,$2,$3,$4',
 'accept_team_invite|token_hash text|jsonb|$1'
 ] loop
  name:=split_part(spec,'|',1);args:=split_part(spec,'|',2);result:=split_part(spec,'|',3);calls:=split_part(spec,'|',4);
  execute format('create function public.%I(%s) returns %s language sql security invoker set search_path='''' as $body$ select business_hub_private.%I(%s) $body$',name,args,result,name,calls);
  execute format('revoke all on function public.%I(%s),business_hub_private.%I(%s) from public,anon,authenticated',name,args,name,args);
  execute format('grant execute on function public.%I(%s),business_hub_private.%I(%s) to authenticated',name,args,name,args);
 end loop;
end $$;
revoke all on function business_hub_private.team_actor(),business_hub_private.legacy_team_guard(),business_hub_private.enroll_team(),business_hub_private.check_team_scope(uuid,integer),business_hub_private.write_team_workspace(uuid,integer,integer,jsonb,text) from public,anon,authenticated;
notify pgrst,'reload schema';
