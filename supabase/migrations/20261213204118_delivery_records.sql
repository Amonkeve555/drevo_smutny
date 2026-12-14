-- One fictional route per workspace; scheduling, routing APIs and real dispatch remain future work.
alter table public.bh_record_workspaces add column delivery_version integer not null default 0 check(delivery_version in (0,1));
create table public.bh_delivery_plans (
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
 id text not null check(id='default'),
 manual_km numeric not null check(manual_km between 0 and 1000000 and manual_km=round(manual_km,4)),
 primary key(tenant_id,id)
);
create table public.bh_delivery_stops (
 tenant_id uuid not null, plan_id text not null, order_id text not null,
 position integer not null check(position between 0 and 499),
 primary key(tenant_id,plan_id,order_id),
 unique(tenant_id,plan_id,position) deferrable initially deferred,
 foreign key(tenant_id,plan_id) references public.bh_delivery_plans(tenant_id,id) on delete cascade,
 foreign key(tenant_id,order_id) references public.bh_orders(tenant_id,id)
);
create index bh_delivery_stops_order on public.bh_delivery_stops(tenant_id,order_id);
do $$ declare name text; begin
 foreach name in array array['bh_delivery_plans','bh_delivery_stops'] loop
  execute format('alter table public.%I enable row level security',name);
  execute format('revoke all on public.%I from anon,authenticated',name);
  execute format('grant select on public.%I to authenticated',name);
  execute format('create policy members_read on public.%I for select to authenticated using (not coalesce(((select auth.jwt())->>''is_anonymous'')::boolean,false) and exists(select 1 from public.bh_memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',name,name);
 end loop;
end $$;

create function business_hub_private.read_delivery_records(tenant uuid) returns jsonb language sql stable set search_path='' as $$
 select business_hub_private.read_supply_records(tenant) || jsonb_build_object(
 'delivery_plan',(select jsonb_build_object('id',id,'manual_km',manual_km::text) from public.bh_delivery_plans where tenant_id=tenant),
 'delivery_stops',coalesce((select jsonb_agg(to_jsonb(s)-'tenant_id' order by position) from public.bh_delivery_stops s where tenant_id=tenant),'[]'));
$$;
create function business_hub_private.get_delivery_workspace() returns jsonb language plpgsql security definer set search_path='' as $$
declare workspace jsonb; tenant uuid;
begin
 workspace:=business_hub_private.get_supply_workspace(); tenant:=(workspace->>'tenantId')::uuid;
 if exists(select 1 from public.bh_record_workspaces where tenant_id=tenant and delivery_version=1) then
  return (workspace-'supplyRecords'-'records'-'legacyState') || jsonb_build_object('deliveryRecords',business_hub_private.read_delivery_records(tenant));
 end if;
 return workspace;
end $$;

create function business_hub_private.write_delivery_records(expected_revision integer,payload jsonb,mode text) returns integer language plpgsql set search_path='' as $$
declare tenant uuid; snapshot public.bh_demo_snapshots; current_version integer; supply integer; saved integer;
begin
 tenant:=business_hub_private.workspace_tenant(true);
 select * into strict snapshot from public.bh_demo_snapshots where tenant_id=tenant for update;
 select delivery_version,supply_version into current_version,supply from public.bh_record_workspaces where tenant_id=tenant;
 if mode='migrate' and current_version=1 then return snapshot.revision; end if;
 if snapshot.revision is distinct from expected_revision then return null; end if;
 if mode not in ('migrate','save','reset') or (mode<>'migrate' and current_version is distinct from 1) then raise check_violation using message='Delivery migration required'; end if;
 if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>2097152
  or jsonb_typeof(payload->'remainder') is distinct from 'object' or (payload->'remainder') ?| array['route','routeOrderIds','km']
  or jsonb_typeof(payload->'delivery_plan') is distinct from 'object'
  or (payload->'delivery_plan'->>'id') is distinct from 'default'
  or jsonb_typeof(payload->'delivery_stops') is distinct from 'array'
  then raise check_violation using message='Invalid delivery payload'; end if;
 if jsonb_array_length(payload->'delivery_stops')>500 or exists(
  select 1 from jsonb_populate_recordset(null::public.bh_delivery_stops,payload->'delivery_stops') s
  where plan_id is distinct from 'default' or position is null or order_id is null
 ) or exists(
  select 1 from (select position,row_number() over(order by position)-1 as expected from jsonb_populate_recordset(null::public.bh_delivery_stops,payload->'delivery_stops')) s where position<>expected
 ) then raise check_violation using message='Invalid delivery stop sequence'; end if;
 -- Clear dependent FKs before core reset/removal; the enclosing transaction restores them on failure.
 delete from public.bh_delivery_stops where tenant_id=tenant;
 saved:=business_hub_private.write_supply_records(expected_revision,payload,
  case when supply is distinct from 1 then 'migrate' when mode='migrate' then 'save' else mode end);
 if saved is null then raise serialization_failure using message='Workspace changed'; end if;
 insert into public.bh_delivery_plans(tenant_id,id,manual_km)
 values(tenant,'default',(payload->'delivery_plan'->>'manual_km')::numeric)
 on conflict(tenant_id,id) do update set manual_km=excluded.manual_km;
 insert into public.bh_delivery_stops(tenant_id,plan_id,order_id,position)
 select tenant,plan_id,order_id,position from jsonb_populate_recordset(null::public.bh_delivery_stops,payload->'delivery_stops');
 update public.bh_record_workspaces set delivery_version=1 where tenant_id=tenant;
 return saved;
end $$;

-- Old supply RPCs share the same lock and fail closed after delivery conversion, including reset/migrate.
create function business_hub_private.write_supply_compat(expected_revision integer,payload jsonb,mode text) returns integer language plpgsql set search_path='' as $$
declare tenant uuid;
begin
 tenant:=business_hub_private.workspace_tenant(true);
 perform 1 from public.bh_demo_snapshots where tenant_id=tenant for update;
 if exists(select 1 from public.bh_record_workspaces where tenant_id=tenant and delivery_version=1) then raise check_violation using message='Delivery migrated; update the application'; end if;
 return business_hub_private.write_supply_records(expected_revision,payload,mode);
end $$;
create or replace function business_hub_private.save_supply_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_supply_compat(expected_revision,payload,'save') $$;
create or replace function business_hub_private.migrate_supply_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_supply_compat(expected_revision,payload,'migrate') $$;
create or replace function business_hub_private.reset_supply_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_supply_compat(expected_revision,payload,'reset') $$;

create function business_hub_private.save_delivery_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_delivery_records(expected_revision,payload,'save') $$;
create function business_hub_private.migrate_delivery_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_delivery_records(expected_revision,payload,'migrate') $$;
create function business_hub_private.reset_delivery_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_delivery_records(expected_revision,payload,'reset') $$;
create function public.get_delivery_workspace() returns jsonb language sql security invoker set search_path='' as $$ select business_hub_private.get_delivery_workspace() $$;
create function public.save_delivery_workspace(expected_revision integer,payload jsonb) returns integer language sql security invoker set search_path='' as $$ select business_hub_private.save_delivery_workspace(expected_revision,payload) $$;
create function public.migrate_delivery_workspace(expected_revision integer,payload jsonb) returns integer language sql security invoker set search_path='' as $$ select business_hub_private.migrate_delivery_workspace(expected_revision,payload) $$;
create function public.reset_delivery_workspace(expected_revision integer,payload jsonb) returns integer language sql security invoker set search_path='' as $$ select business_hub_private.reset_delivery_workspace(expected_revision,payload) $$;
revoke all on function business_hub_private.read_delivery_records(uuid),business_hub_private.write_delivery_records(integer,jsonb,text),business_hub_private.write_supply_compat(integer,jsonb,text) from public,anon,authenticated;
revoke all on function public.get_delivery_workspace(),business_hub_private.get_delivery_workspace(),public.save_delivery_workspace(integer,jsonb),business_hub_private.save_delivery_workspace(integer,jsonb),public.migrate_delivery_workspace(integer,jsonb),business_hub_private.migrate_delivery_workspace(integer,jsonb),public.reset_delivery_workspace(integer,jsonb),business_hub_private.reset_delivery_workspace(integer,jsonb) from public,anon,authenticated;
grant execute on function public.get_delivery_workspace(),business_hub_private.get_delivery_workspace(),public.save_delivery_workspace(integer,jsonb),business_hub_private.save_delivery_workspace(integer,jsonb),public.migrate_delivery_workspace(integer,jsonb),business_hub_private.migrate_delivery_workspace(integer,jsonb),public.reset_delivery_workspace(integer,jsonb),business_hub_private.reset_delivery_workspace(integer,jsonb) to authenticated;
notify pgrst,'reload schema';
