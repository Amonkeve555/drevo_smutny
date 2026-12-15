-- Hosted AI (v0.12): durable per-member and per-company request limits plus a metadata-only log.
-- No question, answer or business content is stored here; see docs/AI_CONNECTION.md.
create table public.bh_ai_requests (
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
 id bigint generated always as identity,
 actor_id uuid not null,
 task text not null check(task in ('chat','reply')),
 requested_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,id)
);
create index bh_ai_requests_actor_time on public.bh_ai_requests(actor_id,requested_at);
create index bh_ai_requests_tenant_time on public.bh_ai_requests(tenant_id,requested_at);
alter table public.bh_ai_requests enable row level security;
revoke all on public.bh_ai_requests from anon,authenticated;
grant select on public.bh_ai_requests to authenticated;
create policy owners_read on public.bh_ai_requests for select to authenticated using (
 not coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false)
 and exists(select 1 from public.bh_memberships m where m.tenant_id=bh_ai_requests.tenant_id and m.user_id=(select auth.uid()) and m.role='owner'));

-- Fixed limits: 10 requests per member per minute, 300 per company per day.
-- Changing them is a reviewed migration, not a runtime setting.
create function business_hub_private.take_ai_quota(expected_tenant uuid,expected_selection integer,task text) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; actor uuid:=business_hub_private.team_actor(); minute_count integer; day_count integer; begin
 if task is null or task not in ('chat','reply') then raise check_violation using message='Invalid task';end if;
 tenant:=business_hub_private.check_team_scope($1,$2);
 -- Serialize quota checks per company so parallel requests cannot overshoot.
 perform pg_advisory_xact_lock(hashtextextended('bh_ai_quota:'||tenant::text,0));
 select count(*) into minute_count from public.bh_ai_requests where actor_id=actor and requested_at>clock_timestamp()-interval '1 minute';
 if minute_count>=10 then return jsonb_build_object('allowed',false,'reason','minute');end if;
 select count(*) into day_count from public.bh_ai_requests where tenant_id=tenant and requested_at>clock_timestamp()-interval '1 day';
 if day_count>=300 then return jsonb_build_object('allowed',false,'reason','day');end if;
 insert into public.bh_ai_requests(tenant_id,actor_id,task) values(tenant,actor,task);
 return jsonb_build_object('allowed',true,'remainingToday',299-day_count);
end $$;
create function public.take_ai_quota(expected_tenant uuid,expected_selection integer,task text) returns jsonb language sql security invoker set search_path='' as $$select business_hub_private.take_ai_quota($1,$2,$3)$$;
revoke all on function public.take_ai_quota(uuid,integer,text),business_hub_private.take_ai_quota(uuid,integer,text) from public,anon,authenticated;
grant execute on function public.take_ai_quota(uuid,integer,text),business_hub_private.take_ai_quota(uuid,integer,text) to authenticated;
notify pgrst,'reload schema';
