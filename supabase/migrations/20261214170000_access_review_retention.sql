-- Owner access review and request-driven retention. No scheduler: an owner previews and confirms each run.
-- Retention never touches business records, workspace/team audit or action history; see docs/ACCESS_REVIEW.md.
create table public.bh_access_reviews (
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
 id bigint generated always as identity, reviewer_id uuid not null, team_revision integer not null check(team_revision>=0),
 member_count integer not null check(member_count>0), pending_invitations integer not null check(pending_invitations>=0),
 reviewed_at timestamptz not null default clock_timestamp(), primary key(tenant_id,id)
);
create table public.bh_retention_runs (
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
 id bigint generated always as identity, actor_id uuid not null,
 invitations_removed integer not null check(invitations_removed>=0), documents_removed integer not null check(documents_removed>=0),
 download_events_removed integer not null check(download_events_removed>=0),
 ran_at timestamptz not null default clock_timestamp(), primary key(tenant_id,id)
);
do $$ declare tbl text; begin foreach tbl in array array['bh_access_reviews','bh_retention_runs'] loop
 execute format('alter table public.%I enable row level security',tbl);
 execute format('revoke all on public.%I from anon,authenticated',tbl);
 execute format('grant select on public.%I to authenticated',tbl);
 execute format('create policy owners_read on public.%I for select to authenticated using (not coalesce(((select auth.jwt())->>''is_anonymous'')::boolean,false) and exists(select 1 from public.bh_memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and m.role=''owner''))',tbl,tbl);
end loop; end $$;

-- Fixed policy (days). Changing it is a reviewed migration, not a runtime setting.
create function business_hub_private.retention_candidates(tenant uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object(
  'invitations',(select count(*) from public.bh_team_invitations i where i.tenant_id=tenant
    and ((i.status<>'pending' and i.created_at<clock_timestamp()-interval '30 days') or (i.status='pending' and i.expires_at<clock_timestamp()-interval '30 days'))),
  'documents',(select count(*) from public.bh_documents d where d.tenant_id=tenant and d.deleted_at<clock_timestamp()-interval '365 days'),
  'downloadEvents',(select count(*) from public.bh_document_events e join public.bh_documents d on (d.tenant_id,d.id)=(e.tenant_id,e.document_id)
    where e.tenant_id=tenant and e.kind='downloaded' and e.recorded_at<clock_timestamp()-interval '365 days'
    and (d.deleted_at is null or d.deleted_at>=clock_timestamp()-interval '365 days')));
$$;
create function business_hub_private.owner_scope(expected_tenant uuid,expected_selection integer) returns uuid language plpgsql set search_path='' as $$
declare tenant uuid; begin
 tenant:=business_hub_private.check_team_scope($1,$2);
 perform 1 from public.bh_memberships where tenant_id=tenant and user_id=business_hub_private.team_actor() and role='owner' for share;
 if not found then raise insufficient_privilege using message='Owner required';end if;
 return tenant;
end $$;
create function business_hub_private.read_access_review(tenant uuid) returns jsonb language sql stable set search_path='' as $$
 with activity as (
  select actor_id, max(at) last_at from (
   select actor_id,recorded_at at from public.bh_workspace_audit_events where tenant_id=tenant and actor_id is not null
   union all select actor_id,recorded_at from public.bh_document_events where tenant_id=tenant
   union all select actor_id,recorded_at from public.bh_action_events where tenant_id=tenant
   union all select actor_id,recorded_at from public.bh_team_audit_events where tenant_id=tenant) a group by actor_id)
 select jsonb_build_object(
  'teamRevision',t.team_revision,
  'members',(select coalesce(jsonb_agg(jsonb_build_object('userId',m.user_id,'email',u.email,'role',m.role,
     'emailVerified',u.email_confirmed_at is not null,'lastActivityAt',a.last_at,'isMe',m.user_id=auth.uid())
     order by case m.role when 'owner' then 0 when 'operator' then 1 else 2 end,u.email),'[]')
    from public.bh_memberships m left join auth.users u on u.id=m.user_id left join activity a on a.actor_id=m.user_id where m.tenant_id=tenant),
  'invitations',(select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'email',i.email,'role',i.role,'expiresAt',i.expires_at,'expired',i.expires_at<=clock_timestamp()) order by i.created_at desc),'[]')
    from public.bh_team_invitations i where i.tenant_id=tenant and i.status='pending'),
  'reviews',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id::text,'reviewerEmail',u.email,'reviewedAt',r.reviewed_at,'memberCount',r.member_count) order by r.id desc),'[]')
    from (select * from public.bh_access_reviews where tenant_id=tenant order by id desc limit 5) r left join auth.users u on u.id=r.reviewer_id),
  'retention',jsonb_build_object('candidates',business_hub_private.retention_candidates(tenant),
    'runs',(select coalesce(jsonb_agg(jsonb_build_object('id',x.id::text,'actorEmail',u.email,'ranAt',x.ran_at,'invitations',x.invitations_removed,'documents',x.documents_removed,'downloadEvents',x.download_events_removed) order by x.id desc),'[]')
     from (select * from public.bh_retention_runs where tenant_id=tenant order by id desc limit 5) x left join auth.users u on u.id=x.actor_id)))
 from public.bh_tenants t where t.id=tenant;
$$;
create function business_hub_private.get_access_review(expected_tenant uuid,expected_selection integer) returns jsonb language plpgsql security definer set search_path='' as $$
begin return business_hub_private.read_access_review(business_hub_private.owner_scope($1,$2)); end $$;
create function business_hub_private.manage_access_review(expected_tenant uuid,expected_selection integer,command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; actor uuid:=business_hub_private.team_actor(); t public.bh_tenants; kind text:=command->>'kind'; expected jsonb; inv integer; docs integer; evs integer; begin
 tenant:=business_hub_private.owner_scope($1,$2);
 if jsonb_typeof(command) is distinct from 'object' or command->'confirmed' is distinct from 'true'::jsonb then raise check_violation using message='Invalid command';end if;
 -- Lock the company so membership changes and parallel runs serialize with this review.
 select * into strict t from public.bh_tenants where id=tenant for update;
 if kind='confirm-review' then
  if command-array['kind','teamRevision','confirmed']<>'{}'::jsonb or jsonb_typeof(command->'teamRevision') is distinct from 'number' then raise check_violation using message='Invalid command';end if;
  if t.team_revision<>(command->>'teamRevision')::integer then raise serialization_failure using message='Team changed';end if;
  insert into public.bh_access_reviews(tenant_id,reviewer_id,team_revision,member_count,pending_invitations)
   values(tenant,actor,t.team_revision,(select count(*) from public.bh_memberships where tenant_id=tenant),(select count(*) from public.bh_team_invitations where tenant_id=tenant and status='pending'));
 elsif kind='apply-retention' then
  if command-array['kind','expected','confirmed']<>'{}'::jsonb then raise check_violation using message='Invalid command';end if;
  expected:=business_hub_private.retention_candidates(tenant);
  -- The owner confirms exactly what the preview showed; anything new needs a fresh preview.
  if command->'expected' is distinct from expected then raise serialization_failure using message='Retention preview changed';end if;
  if (expected->>'invitations')::integer+(expected->>'documents')::integer+(expected->>'downloadEvents')::integer=0 then raise check_violation using message='Nothing to remove';end if;
  delete from public.bh_document_events e using public.bh_documents d where (d.tenant_id,d.id)=(e.tenant_id,e.document_id)
   and e.tenant_id=tenant and e.kind='downloaded' and e.recorded_at<clock_timestamp()-interval '365 days' and (d.deleted_at is null or d.deleted_at>=clock_timestamp()-interval '365 days');
  get diagnostics evs=row_count;
  -- Tombstones still have no content row; deleting them cascades their remaining events.
  delete from public.bh_documents where tenant_id=tenant and deleted_at<clock_timestamp()-interval '365 days';
  get diagnostics docs=row_count;
  delete from public.bh_team_invitations i where i.tenant_id=tenant
   and ((i.status<>'pending' and i.created_at<clock_timestamp()-interval '30 days') or (i.status='pending' and i.expires_at<clock_timestamp()-interval '30 days'));
  get diagnostics inv=row_count;
  insert into public.bh_retention_runs(tenant_id,actor_id,invitations_removed,documents_removed,download_events_removed) values(tenant,actor,inv,docs,evs);
 else raise check_violation using message='Invalid command';
 end if;
 return business_hub_private.read_access_review(tenant);
end $$;
create function public.get_access_review(expected_tenant uuid,expected_selection integer) returns jsonb language sql security invoker set search_path='' as $$select business_hub_private.get_access_review($1,$2)$$;
create function public.manage_access_review(expected_tenant uuid,expected_selection integer,command jsonb) returns jsonb language sql security invoker set search_path='' as $$select business_hub_private.manage_access_review($1,$2,$3)$$;
revoke all on function business_hub_private.retention_candidates(uuid),business_hub_private.owner_scope(uuid,integer),business_hub_private.read_access_review(uuid) from public,anon,authenticated;
revoke all on function public.get_access_review(uuid,integer),public.manage_access_review(uuid,integer,jsonb),business_hub_private.get_access_review(uuid,integer),business_hub_private.manage_access_review(uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.get_access_review(uuid,integer),public.manage_access_review(uuid,integer,jsonb),business_hub_private.get_access_review(uuid,integer),business_hub_private.manage_access_review(uuid,integer,jsonb) to authenticated;
notify pgrst,'reload schema';
