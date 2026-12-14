-- Fictional email approvals + transactional simulation outbox. No provider/credentials/real send path.
create function business_hub_private.action_text_length(value text) returns integer language sql immutable set search_path='' as $$
 select coalesce(sum(case when ascii(ch)>65535 then 2 else 1 end),0)::integer from regexp_split_to_table(value,'') ch where ch<>'';
$$;
create function business_hub_private.valid_action_payload(value jsonb) returns boolean language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(value)='object' and value-array['sender','recipient','subject','body']='{}'::jsonb
 and jsonb_typeof(value->'sender')='string' and business_hub_private.valid_mail_address(value->>'sender')
 and jsonb_typeof(value->'recipient')='string' and business_hub_private.valid_mail_address(value->>'recipient')
 and jsonb_typeof(value->'subject')='string' and business_hub_private.action_text_length(value->>'subject') between 1 and 200 and length(btrim(value->>'subject',U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'))>0 and value->>'subject' !~ E'[\r\n]'
 and jsonb_typeof(value->'body')='string' and business_hub_private.action_text_length(value->>'body') between 1 and 10000 and length(btrim(value->>'body',U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'))>0,false);
$$;
create table public.bh_action_proposals (
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
 id uuid not null, version integer not null check(version between 1 and 100),
 initial_payload jsonb not null check(business_hub_private.valid_action_payload(initial_payload)),
 created_by uuid not null, created_at timestamptz not null default clock_timestamp(), primary key(tenant_id,id)
);
create table public.bh_action_versions (
 tenant_id uuid not null, proposal_id uuid not null, version integer not null check(version between 1 and 100),
 connector text not null check(connector='simulation-mail'), payload jsonb not null check(business_hub_private.valid_action_payload(payload)),
 payload_hash text not null check(payload_hash ~ '^[a-f0-9]{64}$'), created_by uuid not null, created_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,proposal_id,version), unique(tenant_id,proposal_id,version,payload_hash,connector),
 foreign key(tenant_id,proposal_id) references public.bh_action_proposals(tenant_id,id) on delete cascade
);
alter table public.bh_action_proposals add constraint bh_action_current_version foreign key(tenant_id,id,version) references public.bh_action_versions(tenant_id,proposal_id,version) deferrable initially deferred;
create table public.bh_action_approvals (
 tenant_id uuid not null, proposal_id uuid not null, version integer not null, payload_hash text not null, connector text not null,
 actor_id uuid not null, approved_at timestamptz not null default clock_timestamp(), expires_at timestamptz not null default (clock_timestamp()+interval '15 minutes'),
 primary key(tenant_id,proposal_id,version),
 foreign key(tenant_id,proposal_id,version,payload_hash,connector) references public.bh_action_versions(tenant_id,proposal_id,version,payload_hash,connector),
 check(expires_at>approved_at)
);
create table public.bh_outbox_jobs (
 tenant_id uuid not null, proposal_id uuid not null, version integer not null,
 status text not null default 'queued' check(status in ('queued','simulated','cancelled','expired','blocked')),
 reason text check(reason in ('edited','human','approval-expired','approver-revoked')),
 attempts integer not null default 0 check(attempts between 0 and 1), finished_at timestamptz,
 primary key(tenant_id,proposal_id,version),
 foreign key(tenant_id,proposal_id,version) references public.bh_action_approvals(tenant_id,proposal_id,version),
 check((status='queued' and attempts=0 and finished_at is null and reason is null) or
       (status='simulated' and attempts=1 and finished_at is not null and reason is null) or
       (status in ('cancelled','expired','blocked') and attempts=0 and finished_at is not null and reason is not null))
);
create table public.bh_action_events (
 tenant_id uuid not null, id bigint generated always as identity, proposal_id uuid not null, version integer not null,
 actor_id uuid not null, kind text not null check(kind in ('created','edited','approved-queued','simulated','cancelled','expired','blocked')),
 recorded_at timestamptz not null default clock_timestamp(), primary key(tenant_id,id),
 foreign key(tenant_id,proposal_id,version) references public.bh_action_versions(tenant_id,proposal_id,version)
);
create index bh_action_events_proposal on public.bh_action_events(tenant_id,proposal_id,version);
create index bh_action_proposals_created on public.bh_action_proposals(tenant_id,created_at desc,id desc);
do $$ declare tbl text; begin foreach tbl in array array['bh_action_proposals','bh_action_versions','bh_action_approvals','bh_outbox_jobs','bh_action_events'] loop
 execute format('alter table public.%I enable row level security',tbl);
 execute format('revoke all on public.%I from anon,authenticated',tbl);
 execute format('grant select on public.%I to authenticated',tbl);
 execute format('create policy members_read on public.%I for select to authenticated using(not coalesce(((select auth.jwt())->>''is_anonymous'')::boolean,false) and exists(select 1 from public.bh_memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',tbl,tbl);
end loop; end $$;

create function business_hub_private.read_action_proposal(tenant uuid,proposal uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',p.id,'version',p.version,'createdAt',p.created_at,
 'revisions',(select jsonb_agg(jsonb_build_object('version',v.version,'connector',v.connector,'payload',v.payload,'hash',v.payload_hash,'createdAt',v.created_at,
 'approval',case when a.actor_id is null then null else jsonb_build_object('actorId',a.actor_id,'approvedAt',a.approved_at,'expiresAt',a.expires_at) end,
 'job',case when j.status is null then null else jsonb_build_object('status',j.status,'reason',j.reason,'attempts',j.attempts,'finishedAt',j.finished_at) end) order by v.version desc)
 from public.bh_action_versions v left join public.bh_action_approvals a using(tenant_id,proposal_id,version) left join public.bh_outbox_jobs j using(tenant_id,proposal_id,version)
 where v.tenant_id=p.tenant_id and v.proposal_id=p.id),
 'events',coalesce((select jsonb_agg(jsonb_build_object('id',e.id::text,'version',e.version,'kind',e.kind,'actorId',e.actor_id,'recordedAt',e.recorded_at) order by e.id desc) from public.bh_action_events e where e.tenant_id=p.tenant_id and e.proposal_id=p.id),'[]'))
 from public.bh_action_proposals p where p.tenant_id=tenant and p.id=proposal;
$$;
create function business_hub_private.get_action_proposal(expected_tenant uuid,expected_selection integer,proposal uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; result jsonb; begin
 tenant:=business_hub_private.check_team_scope($1,$2);result:=business_hub_private.read_action_proposal(tenant,proposal);
 if result is null then raise insufficient_privilege using message='Proposal unavailable'; end if;return result;
end $$;
create function business_hub_private.list_action_proposals(expected_tenant uuid,expected_selection integer,before_id uuid,page_size integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; cursor_row public.bh_action_proposals; ids uuid[]; result jsonb; begin
 tenant:=business_hub_private.check_team_scope($1,$2);
 if page_size is null or page_size not between 1 and 25 then raise check_violation using message='Invalid page';end if;
 if before_id is not null then select * into cursor_row from public.bh_action_proposals where tenant_id=tenant and id=before_id;if not found then raise check_violation using message='Invalid cursor';end if;end if;
 select array_agg(id order by created_at desc,id desc) into ids from (select id,created_at from public.bh_action_proposals where tenant_id=tenant and (before_id is null or (created_at,id)<(cursor_row.created_at,cursor_row.id)) order by created_at desc,id desc limit page_size+1) p;
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'version',p.version,'subject',v.payload->>'subject','recipient',v.payload->>'recipient','status',coalesce(j.status,'draft'),'createdAt',p.created_at) order by p.created_at desc,p.id desc),'[]') into result
 from public.bh_action_proposals p join public.bh_action_versions v on (v.tenant_id,v.proposal_id,v.version)=(p.tenant_id,p.id,p.version) left join public.bh_outbox_jobs j on (j.tenant_id,j.proposal_id,j.version)=(p.tenant_id,p.id,p.version) where p.tenant_id=tenant and p.id=any(ids[1:page_size]);
 return jsonb_build_object('items',result,'nextBeforeId',case when cardinality(ids)>page_size then ids[page_size] else null end);
end $$;

create function business_hub_private.mutate_action_proposal(expected_tenant uuid,expected_selection integer,command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; actor uuid:=business_hub_private.team_actor(); kind text:=command->>'kind'; proposal uuid:=(command->>'id')::uuid; p public.bh_action_proposals; v public.bh_action_versions; a public.bh_action_approvals; j public.bh_outbox_jobs; allowed text[]; next_version integer; event text; changed boolean:=false; begin
 tenant:=business_hub_private.check_team_scope($1,$2);perform business_hub_private.workspace_tenant(true);
 if jsonb_typeof(command) is distinct from 'object' or proposal is null then raise check_violation using message='Invalid command';end if;
 allowed:=case when kind='create' then array['kind','id','payload'] when kind='edit' then array['kind','id','expectedVersion','payload'] when kind in ('approve','simulate','cancel') then array['kind','id','expectedVersion','expectedHash','confirmed'] else null end;
 if allowed is null or command-allowed<>'{}'::jsonb then raise check_violation using message='Invalid command';end if;
 if kind in ('create','edit') and not business_hub_private.valid_action_payload(command->'payload') then raise check_violation using message='Invalid payload';end if;
 if kind='create' then
  insert into public.bh_action_proposals(tenant_id,id,version,initial_payload,created_by) values(tenant,proposal,1,command->'payload',actor) on conflict do nothing returning true into changed;
 end if;
 select * into p from public.bh_action_proposals where tenant_id=tenant and id=proposal for update;
 if not found then raise insufficient_privilege using message='Proposal unavailable';end if;
 if kind='create' then
  if p.created_by<>actor or p.initial_payload is distinct from command->'payload' then raise check_violation using message='Creation request changed';end if;
  if not coalesce(changed,false) then return business_hub_private.read_action_proposal(tenant,proposal);end if;
  next_version:=1;event:='created';
 else
  select * into strict v from public.bh_action_versions where tenant_id=tenant and proposal_id=proposal and version=p.version;
  if p.version is distinct from (command->>'expectedVersion')::integer then raise serialization_failure using message='Proposal changed';end if;
  if kind='edit' then
   if p.version>=100 then raise check_violation using message='Revision limit reached';end if;
   if v.payload=command->'payload' and not exists(select 1 from public.bh_outbox_jobs where tenant_id=tenant and proposal_id=proposal and version=p.version and status<>'queued') then return business_hub_private.read_action_proposal(tenant,proposal);end if;
   update public.bh_outbox_jobs set status='cancelled',reason='edited',finished_at=clock_timestamp() where tenant_id=tenant and proposal_id=proposal and version=p.version and status='queued';
   if found then insert into public.bh_action_events(tenant_id,proposal_id,version,actor_id,kind) values(tenant,proposal,p.version,actor,'cancelled');end if;
   next_version:=p.version+1;event:='edited';update public.bh_action_proposals set version=next_version where tenant_id=tenant and id=proposal;
  else
   if command->'confirmed' is distinct from 'true'::jsonb or v.payload_hash is distinct from command->>'expectedHash' then raise serialization_failure using message='Reviewed payload required';end if;
   select * into a from public.bh_action_approvals where tenant_id=tenant and proposal_id=proposal and version=p.version;
   select * into j from public.bh_outbox_jobs where tenant_id=tenant and proposal_id=proposal and version=p.version for update;
   if kind='approve' then
    if a.actor_id is not null then return business_hub_private.read_action_proposal(tenant,proposal);end if;
    insert into public.bh_action_approvals(tenant_id,proposal_id,version,payload_hash,connector,actor_id) values(tenant,proposal,p.version,v.payload_hash,v.connector,actor);
    insert into public.bh_outbox_jobs(tenant_id,proposal_id,version) values(tenant,proposal,p.version);
    event:='approved-queued';
   else
    if j.status is null then raise check_violation using message='Approval required';end if;
    if j.status<>'queued' then return business_hub_private.read_action_proposal(tenant,proposal);end if;
    if kind='cancel' then event:='cancelled';update public.bh_outbox_jobs set status='cancelled',reason='human',finished_at=clock_timestamp() where tenant_id=tenant and proposal_id=proposal and version=p.version;
    elsif a.expires_at<=clock_timestamp() then event:='expired';update public.bh_outbox_jobs set status='expired',reason='approval-expired',finished_at=clock_timestamp() where tenant_id=tenant and proposal_id=proposal and version=p.version;
    else
     perform 1 from public.bh_memberships where tenant_id=tenant and user_id=a.actor_id and role in ('owner','operator') for share;
     if not found then event:='blocked';update public.bh_outbox_jobs set status='blocked',reason='approver-revoked',finished_at=clock_timestamp() where tenant_id=tenant and proposal_id=proposal and version=p.version;
     else
      -- Fixed simulation-only adapter: no network call, provider identifier or delivered state exists.
      if v.connector<>'simulation-mail' then raise check_violation using message='Simulation required';end if;
      event:='simulated';update public.bh_outbox_jobs set status='simulated',attempts=1,finished_at=clock_timestamp() where tenant_id=tenant and proposal_id=proposal and version=p.version;
     end if;
    end if;
   end if;
  end if;
 end if;
 if next_version is not null then insert into public.bh_action_versions(tenant_id,proposal_id,version,connector,payload,payload_hash,created_by) values(tenant,proposal,next_version,'simulation-mail',command->'payload',encode(sha256(convert_to((command->'payload')::text,'UTF8')),'hex'),actor);end if;
 insert into public.bh_action_events(tenant_id,proposal_id,version,actor_id,kind) values(tenant,proposal,coalesce(next_version,p.version),actor,event);
 return business_hub_private.read_action_proposal(tenant,proposal);
end $$;

create function public.get_action_proposal(expected_tenant uuid,expected_selection integer,proposal uuid) returns jsonb language sql security invoker set search_path='' as $$select business_hub_private.get_action_proposal($1,$2,$3)$$;
create function public.list_action_proposals(expected_tenant uuid,expected_selection integer,before_id uuid,page_size integer) returns jsonb language sql security invoker set search_path='' as $$select business_hub_private.list_action_proposals($1,$2,$3,$4)$$;
create function public.mutate_action_proposal(expected_tenant uuid,expected_selection integer,command jsonb) returns jsonb language sql security invoker set search_path='' as $$select business_hub_private.mutate_action_proposal($1,$2,$3)$$;
revoke all on function business_hub_private.action_text_length(text),business_hub_private.valid_action_payload(jsonb),business_hub_private.read_action_proposal(uuid,uuid) from public,anon,authenticated;
revoke all on function public.get_action_proposal(uuid,integer,uuid),public.list_action_proposals(uuid,integer,uuid,integer),public.mutate_action_proposal(uuid,integer,jsonb),business_hub_private.get_action_proposal(uuid,integer,uuid),business_hub_private.list_action_proposals(uuid,integer,uuid,integer),business_hub_private.mutate_action_proposal(uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.get_action_proposal(uuid,integer,uuid),public.list_action_proposals(uuid,integer,uuid,integer),public.mutate_action_proposal(uuid,integer,jsonb),business_hub_private.get_action_proposal(uuid,integer,uuid),business_hub_private.list_action_proposals(uuid,integer,uuid,integer),business_hub_private.mutate_action_proposal(uuid,integer,jsonb) to authenticated;
notify pgrst,'reload schema';
