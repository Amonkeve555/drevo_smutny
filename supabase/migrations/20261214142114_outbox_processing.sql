-- Durable request-driven simulation processing. No cron, live connector or privileged worker key.
alter table public.bh_outbox_jobs drop constraint bh_outbox_jobs_status_check;
alter table public.bh_outbox_jobs drop constraint bh_outbox_jobs_reason_check;
alter table public.bh_outbox_jobs drop constraint bh_outbox_jobs_attempts_check;
alter table public.bh_outbox_jobs drop constraint bh_outbox_jobs_check;
alter table public.bh_outbox_jobs add column lease_expires_at timestamptz;
alter table public.bh_outbox_jobs add column next_attempt_at timestamptz;
alter table public.bh_outbox_jobs add constraint outbox_status check(status in ('queued','running','failed','uncertain','simulated','cancelled','expired','blocked'));
alter table public.bh_outbox_jobs add constraint outbox_attempts check(attempts between 0 and 3);
alter table public.bh_outbox_jobs add constraint outbox_shape check(coalesce(
 (status='queued' and attempts=0 and finished_at is null and reason is null and lease_expires_at is null and next_attempt_at is null) or
 (status='running' and attempts between 1 and 3 and finished_at is null and reason is null and lease_expires_at is not null and next_attempt_at is null) or
 (status='failed' and attempts between 1 and 3 and finished_at is not null and reason in ('provider-retryable','retry-exhausted') and lease_expires_at is null and ((attempts<3 and next_attempt_at is not null and reason='provider-retryable') or (attempts=3 and next_attempt_at is null and reason='retry-exhausted'))) or
 (status='uncertain' and attempts between 1 and 3 and finished_at is null and reason in ('lease-expired','unknown-outcome') and lease_expires_at is null and next_attempt_at is null) or
 (status='simulated' and attempts between 1 and 3 and finished_at is not null and reason is null and lease_expires_at is null and next_attempt_at is null) or
 (status='cancelled' and finished_at is not null and reason in ('edited','human') and lease_expires_at is null and next_attempt_at is null) or
 (status='expired' and finished_at is not null and reason='approval-expired' and lease_expires_at is null and next_attempt_at is null) or
 (status='blocked' and finished_at is not null and reason='approver-revoked' and lease_expires_at is null and next_attempt_at is null)
,false));
alter table public.bh_action_events drop constraint bh_action_events_kind_check;
alter table public.bh_action_events add constraint action_event_kind check(kind in ('created','edited','approved-queued','simulated','cancelled','expired','blocked','started','retry-scheduled','retry-exhausted','uncertain','reconciled'));
create table public.bh_outbox_claims (
 tenant_id uuid not null,proposal_id uuid not null,version integer not null,
 token uuid not null,actor_id uuid not null,
 primary key(tenant_id,proposal_id,version),
 foreign key(tenant_id,proposal_id,version) references public.bh_outbox_jobs(tenant_id,proposal_id,version)
);
create table public.bh_outbox_attempts (
 tenant_id uuid not null,proposal_id uuid not null,version integer not null,attempt integer not null check(attempt between 1 and 3),
 actor_id uuid not null,started_at timestamptz not null default clock_timestamp(),finished_at timestamptz,
 outcome text not null check(outcome in ('running','simulated','failed','uncertain','stopped')),reason text,
 primary key(tenant_id,proposal_id,version,attempt),
 foreign key(tenant_id,proposal_id,version) references public.bh_outbox_jobs(tenant_id,proposal_id,version),
 check((outcome='running')=(finished_at is null))
);
create table public.bh_simulation_receipts (
 tenant_id uuid not null,proposal_id uuid not null,version integer not null,
 payload_hash text not null,connector text not null check(connector='simulation-mail'),actor_id uuid not null,
 recorded_at timestamptz not null default clock_timestamp(),primary key(tenant_id,proposal_id,version),
 foreign key(tenant_id,proposal_id,version,payload_hash,connector) references public.bh_action_versions(tenant_id,proposal_id,version,payload_hash,connector)
);
create index bh_simulation_receipts_payload on public.bh_simulation_receipts(tenant_id,proposal_id,version,payload_hash,connector);
do $$ declare tbl text; begin foreach tbl in array array['bh_outbox_claims','bh_outbox_attempts','bh_simulation_receipts'] loop
 execute format('alter table public.%I enable row level security',tbl);execute format('revoke all on public.%I from anon,authenticated',tbl);
end loop;end $$;
grant select on public.bh_outbox_attempts to authenticated;
create policy members_read on public.bh_outbox_attempts for select to authenticated using(not coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false) and exists(select 1 from public.bh_memberships m where m.tenant_id=bh_outbox_attempts.tenant_id and m.user_id=(select auth.uid())));

-- Keep lease tokens and mock provider receipts out of application reads and browser responses.
do $$ declare definition text; begin
 select pg_get_functiondef('business_hub_private.read_action_proposal(uuid,uuid)'::regprocedure) into definition;
 definition:=replace(definition,'''finishedAt'',j.finished_at','''finishedAt'',j.finished_at,''leaseExpiresAt'',j.lease_expires_at,''nextAttemptAt'',j.next_attempt_at');
 definition:=replace(definition,'''events'',coalesce(','''attemptHistory'',coalesce((select jsonb_agg(jsonb_build_object(''version'',h.version,''attempt'',h.attempt,''outcome'',h.outcome,''reason'',h.reason,''startedAt'',h.started_at,''finishedAt'',h.finished_at) order by h.version desc,h.attempt desc) from public.bh_outbox_attempts h where h.tenant_id=p.tenant_id and h.proposal_id=p.id),''[]''),''events'',coalesce(');
 execute definition;
 -- The old generic mutation remains available for non-worker commands only.
 select pg_get_functiondef('business_hub_private.mutate_action_proposal(uuid,integer,jsonb)'::regprocedure) into definition;
 definition:=replace(definition,'finished_at=clock_timestamp()','finished_at=clock_timestamp(),lease_expires_at=null,next_attempt_at=null');
 definition:=replace(definition,'and status=''queued''','and status in (''queued'',''failed'')');
 definition:=replace(definition,'if j.status<>''queued''','if j.status not in (''queued'',''failed'')');
 execute definition;
end $$;
alter function business_hub_private.mutate_action_proposal(uuid,integer,jsonb) rename to mutate_action_before_worker;
revoke all on function business_hub_private.mutate_action_before_worker(uuid,integer,jsonb) from public,anon,authenticated;
create function business_hub_private.mutate_action_proposal(expected_tenant uuid,expected_selection integer,command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid;begin
 tenant:=business_hub_private.check_team_scope($1,$2);perform business_hub_private.workspace_tenant(true);
 if command->>'kind' not in ('create','edit','approve','cancel') then raise check_violation using message='Processor command required';end if;
 perform 1 from public.bh_action_proposals where tenant_id=tenant and id=(command->>'id')::uuid for update;
 if command->>'kind' in ('edit','cancel') and exists(select 1 from public.bh_outbox_jobs where tenant_id=tenant and proposal_id=(command->>'id')::uuid and version=(command->>'expectedVersion')::integer and status in ('running','uncertain')) then raise check_violation using message='Resolve pending outcome first';end if;
 return business_hub_private.mutate_action_before_worker($1,$2,$3);
end $$;
create or replace function public.mutate_action_proposal(expected_tenant uuid,expected_selection integer,command jsonb) returns jsonb language sql security invoker set search_path='' as $$select business_hub_private.mutate_action_proposal($1,$2,$3)$$;
revoke all on function business_hub_private.mutate_action_proposal(uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function business_hub_private.mutate_action_proposal(uuid,integer,jsonb) to authenticated;

create function business_hub_private.finish_simulation_job(p_tenant uuid,p_proposal uuid,p_version integer,p_status text,p_reason text,p_event text) returns void language plpgsql set search_path='' as $$
declare count integer;begin
 update public.bh_outbox_jobs set status=p_status,reason=p_reason,finished_at=case when p_status='uncertain' then null else clock_timestamp() end,lease_expires_at=null,
 next_attempt_at=case when p_status='failed' and attempts<3 then clock_timestamp()+make_interval(secs=>5*power(2,attempts-1)::integer) else null end
 where tenant_id=p_tenant and proposal_id=p_proposal and version=p_version returning attempts into count;
 update public.bh_outbox_attempts set outcome=case when p_status in ('simulated','failed','uncertain') then p_status else 'stopped' end,reason=p_reason,finished_at=clock_timestamp()
 where tenant_id=p_tenant and proposal_id=p_proposal and version=p_version and attempt=count;
 delete from public.bh_outbox_claims where tenant_id=p_tenant and proposal_id=p_proposal and version=p_version;
 insert into public.bh_action_events(tenant_id,proposal_id,version,actor_id,kind) values(p_tenant,p_proposal,p_version,auth.uid(),p_event);
end $$;

create function business_hub_private.process_simulation_job(expected_tenant uuid,expected_selection integer,command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid;actor uuid:=business_hub_private.team_actor();proposal uuid:=(command->>'id')::uuid;requested_version integer:=(command->>'expectedVersion')::integer;
 operation text:=command->>'operation';allowed text[];p public.bh_action_proposals;v public.bh_action_versions;a public.bh_action_approvals;j public.bh_outbox_jobs;c public.bh_outbox_claims;claim uuid;receipt boolean;invalid text;
begin
 tenant:=business_hub_private.check_team_scope($1,$2);perform business_hub_private.workspace_tenant(true);
 allowed:=array['operation','id','expectedVersion','expectedHash','confirmed'];
 if operation in ('receipt','complete','fail') then allowed:=allowed||array['token'];end if;
 if operation='fail' then allowed:=allowed||array['uncertain'];end if;
 if operation is null or operation not in ('claim','receipt','complete','fail','reconcile') or jsonb_typeof(command) is distinct from 'object' or command-allowed<>'{}'::jsonb or command->'confirmed' is distinct from 'true'::jsonb then raise check_violation using message='Invalid processing request';end if;
 select * into p from public.bh_action_proposals where tenant_id=tenant and id=proposal for update;
 if not found or p.version is distinct from requested_version then raise serialization_failure using message='Proposal changed';end if;
 select * into strict v from public.bh_action_versions where tenant_id=tenant and proposal_id=proposal and version=p.version;
 if v.payload_hash is distinct from command->>'expectedHash' or v.connector<>'simulation-mail' then raise check_violation using message='Reviewed simulation required';end if;
 select * into a from public.bh_action_approvals where tenant_id=tenant and proposal_id=proposal and version=p.version;
 select * into j from public.bh_outbox_jobs where tenant_id=tenant and proposal_id=proposal and version=p.version for update;
 if not found or a.actor_id is null then raise check_violation using message='Approval required';end if;
 select exists(select 1 from public.bh_simulation_receipts where tenant_id=tenant and proposal_id=proposal and version=p.version and payload_hash=v.payload_hash and connector=v.connector) into receipt;
 if operation='claim' then
  if j.status='running' then
   if j.lease_expires_at>clock_timestamp() then raise serialization_failure using message='Job already running';end if;
   perform business_hub_private.finish_simulation_job(tenant,proposal,p.version,'uncertain','lease-expired','uncertain');return jsonb_build_object('token',null);
  end if;
  if j.status not in ('queued','failed') or (j.status='failed' and (j.attempts>=3 or j.next_attempt_at is null)) then return jsonb_build_object('token',null);end if;
  if j.next_attempt_at>clock_timestamp() then raise check_violation using message='Retry delay required';end if;
 elsif operation in ('receipt','complete','fail') then
  select * into c from public.bh_outbox_claims where tenant_id=tenant and proposal_id=proposal and version=p.version;
  if j.status<>'running' or c.token is null or c.token is distinct from (command->>'token')::uuid or c.actor_id<>actor then raise serialization_failure using message='Active claim required';end if;
  if j.lease_expires_at<=clock_timestamp() then perform business_hub_private.finish_simulation_job(tenant,proposal,p.version,'uncertain','lease-expired','uncertain');return jsonb_build_object('accepted',false);end if;
 elsif operation='reconcile' then
  if j.status='running' and j.lease_expires_at>clock_timestamp() then raise serialization_failure using message='Job still running';end if;
  if j.status not in ('running','uncertain') then return jsonb_build_object('accepted',true);end if;
 end if;
 -- A durable receipt records a previously authorized mock effect, never a new send during reconciliation.
 if operation in ('complete','reconcile') and receipt then
  perform business_hub_private.finish_simulation_job(tenant,proposal,p.version,'simulated',null,case when operation='reconcile' then 'reconciled' else 'simulated' end);return jsonb_build_object('accepted',true);
 end if;
 if operation='complete' then raise check_violation using message='Simulation receipt required';end if;
 if operation in ('claim','receipt','reconcile') then
  if a.expires_at<=clock_timestamp() then invalid:='approval-expired';
  else
   perform 1 from public.bh_memberships where tenant_id=tenant and user_id=a.actor_id and role in ('owner','operator') for share;
   if not found then invalid:='approver-revoked';end if;
  end if;
  if invalid is not null then perform business_hub_private.finish_simulation_job(tenant,proposal,p.version,case when invalid='approval-expired' then 'expired' else 'blocked' end,invalid,case when invalid='approval-expired' then 'expired' else 'blocked' end);return jsonb_build_object('token',null,'accepted',false);end if;
 end if;
 if operation='claim' then
  claim:=gen_random_uuid();
  update public.bh_outbox_jobs set status='running',reason=null,attempts=attempts+1,finished_at=null,lease_expires_at=clock_timestamp()+interval '30 seconds',next_attempt_at=null where tenant_id=tenant and proposal_id=proposal and version=p.version;
  insert into public.bh_outbox_claims values(tenant,proposal,p.version,claim,actor) on conflict(tenant_id,proposal_id,version) do update set token=excluded.token,actor_id=excluded.actor_id;
  insert into public.bh_outbox_attempts(tenant_id,proposal_id,version,attempt,actor_id,outcome) values(tenant,proposal,p.version,j.attempts+1,actor,'running');
  insert into public.bh_action_events(tenant_id,proposal_id,version,actor_id,kind) values(tenant,proposal,p.version,actor,'started');return jsonb_build_object('token',claim);
 elsif operation='receipt' then
  insert into public.bh_simulation_receipts(tenant_id,proposal_id,version,payload_hash,connector,actor_id) values(tenant,proposal,p.version,v.payload_hash,v.connector,actor) on conflict do nothing;
  return jsonb_build_object('accepted',true);
 elsif operation='fail' then
  if command->'uncertain' not in ('true'::jsonb,'false'::jsonb) or command->'uncertain' is null then raise check_violation using message='Failure classification required';end if;
  if receipt or command->'uncertain'='true'::jsonb then perform business_hub_private.finish_simulation_job(tenant,proposal,p.version,'uncertain','unknown-outcome','uncertain');
  else perform business_hub_private.finish_simulation_job(tenant,proposal,p.version,'failed',case when j.attempts>=3 then 'retry-exhausted' else 'provider-retryable' end,case when j.attempts>=3 then 'retry-exhausted' else 'retry-scheduled' end);end if;
 elsif operation='reconcile' then
  -- Absence is authoritative only for this fixed DB-backed mock provider. A live adapter needs provider-specific reconciliation.
  perform business_hub_private.finish_simulation_job(tenant,proposal,p.version,'failed',case when j.attempts>=3 then 'retry-exhausted' else 'provider-retryable' end,case when j.attempts>=3 then 'retry-exhausted' else 'retry-scheduled' end);
 end if;
 return jsonb_build_object('accepted',true);
end $$;
create function public.process_simulation_job(expected_tenant uuid,expected_selection integer,command jsonb) returns jsonb language sql security invoker set search_path='' as $$select business_hub_private.process_simulation_job($1,$2,$3)$$;
revoke all on function business_hub_private.finish_simulation_job(uuid,uuid,integer,text,text,text),business_hub_private.process_simulation_job(uuid,integer,jsonb),public.process_simulation_job(uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function business_hub_private.process_simulation_job(uuid,integer,jsonb),public.process_simulation_job(uuid,integer,jsonb) to authenticated;
notify pgrst,'reload schema';
