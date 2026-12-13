-- Incremental fictional-data persistence. Quotes/orders leave the shared JSON snapshot.
-- Other modules retain their compatibility JSON until their own normalization slices.
create schema business_hub_private;
revoke all on schema business_hub_private from public, anon, authenticated;
grant usage on schema business_hub_private to authenticated;

-- Keep legacy contracts until tenant cutover, but move privileged implementations out of the API schema.
alter function public.get_demo_workspace() set schema business_hub_private;
alter function business_hub_private.get_demo_workspace() rename to get_snapshot_workspace_v1;
alter function public.save_demo_workspace(integer,jsonb) set schema business_hub_private;
alter function business_hub_private.save_demo_workspace(integer,jsonb) rename to save_snapshot_workspace_v1;


create table public.bh_record_workspaces (
  tenant_id uuid primary key references public.bh_tenants(id) on delete cascade,
  schema_version integer not null default 1 check (schema_version = 1),
  migrated_at timestamptz not null default now()
);
create table public.bh_quotes (
  tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,120}$'),
  position integer not null check (position >= 0),
  mail_id text not null check (mail_id ~ '^[A-Za-z0-9_-]{1,120}$'),
  customer text not null, subject text not null, place text not null,
  state text not null check (state in ('Koncept','Nabídka odeslána','Zakázka potvrzena')),
  version integer not null check (version > 0),
  line_sequence integer not null check (line_sequence > 0),
  notes text not null default '',
  events jsonb not null default '[]' check (jsonb_typeof(events) = 'array'),
  docs jsonb not null default '[]' check (jsonb_typeof(docs) = 'array'),
  purchase_created boolean not null default false,
  extras jsonb not null default '{}' check (jsonb_typeof(extras) = 'object'),
  primary key (tenant_id,id),
  unique (tenant_id,position) deferrable initially deferred
);
create table public.bh_quote_lines (
  tenant_id uuid not null,
  quote_id text not null, id text not null check (id ~ '^[A-Za-z0-9_-]{1,120}$'),
  position integer not null check (position >= 0),
  product_id text not null check (product_id in ('larch-decking','kvh-120-160','osb-18','spruce-panelling','screw-pack','delivery')),
  unit text not null check (unit = case product_id when 'larch-decking' then 'm²' when 'spruce-panelling' then 'm²' when 'screw-pack' then 'bal' when 'delivery' then 'km' else 'ks' end),
  quantity numeric not null check (quantity between 0 and 1000000000000),
  cost numeric not null check (cost between 0 and 1000000000000),
  price numeric not null check (price between 0 and 1000000000000),
  extras jsonb not null default '{}' check (jsonb_typeof(extras) = 'object'),
  primary key (tenant_id,quote_id,id), unique (tenant_id,quote_id,position),
  foreign key (tenant_id,quote_id) references public.bh_quotes(tenant_id,id) on delete cascade
);
create table public.bh_quote_revisions (
  tenant_id uuid not null, quote_id text not null,
  version integer not null check (version > 0), place text not null,
  approved_at timestamptz not null,
  recorded_by uuid not null references auth.users(id),
  currency text not null check (currency = 'CZK'),
  tax_rate numeric not null check (tax_rate = 0.21),
  rounding text not null check (rounding = 'line-half-up-2'),
  simulation boolean not null check (simulation),
  primary key (tenant_id,quote_id,version),
  foreign key (tenant_id,quote_id) references public.bh_quotes(tenant_id,id) on delete cascade
);
create index bh_quote_revisions_actor on public.bh_quote_revisions(recorded_by);
create table public.bh_quote_revision_lines (
  tenant_id uuid not null, quote_id text not null, version integer not null,
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,120}$'),
  position integer not null check (position >= 0),
  product_id text not null check (product_id in ('larch-decking','kvh-120-160','osb-18','spruce-panelling','screw-pack','delivery')),
  unit text not null check (unit = case product_id when 'larch-decking' then 'm²' when 'spruce-panelling' then 'm²' when 'screw-pack' then 'bal' when 'delivery' then 'km' else 'ks' end),
  quantity numeric not null check (quantity between 0 and 1000000000000),
  cost numeric not null check (cost between 0 and 1000000000000),
  price numeric not null check (price between 0 and 1000000000000),
  extras jsonb not null default '{}' check (jsonb_typeof(extras) = 'object'),
  primary key (tenant_id,quote_id,version,id), unique (tenant_id,quote_id,version,position),
  foreign key (tenant_id,quote_id,version) references public.bh_quote_revisions(tenant_id,quote_id,version) on delete cascade
);
create table public.bh_orders (
  tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,120}$'),
  position integer not null check (position >= 0),
  number text check (number ~ '^Z-[0-9]+$'),
  name text not null check (length(btrim(name)) > 0), customer text not null, place text not null,
  status text not null check (status in ('Přijato','Čeká na sklad','Připraveno','V rozvozu','Dokončeno')),
  quote_id text, quote_version integer,
  creation_payload text,
  delivery_events jsonb not null default '[]' check (jsonb_typeof(delivery_events) = 'array'),
  extras jsonb not null default '{}' check (jsonb_typeof(extras) = 'object'),
  primary key (tenant_id,id), unique (tenant_id,position) deferrable initially deferred, unique (tenant_id,number), unique (tenant_id,quote_id),
  check ((quote_id is null) = (quote_version is null)),
  foreign key (tenant_id,quote_id,quote_version) references public.bh_quote_revisions(tenant_id,quote_id,version) on delete cascade
);
create index bh_orders_quote_revision on public.bh_orders(tenant_id,quote_id,quote_version);

do $$ declare name text; begin
  foreach name in array array['bh_record_workspaces','bh_quotes','bh_quote_lines','bh_quote_revisions','bh_quote_revision_lines','bh_orders'] loop
    execute format('alter table public.%I enable row level security', name);
    execute format('revoke all on public.%I from anon, authenticated', name);
    execute format('grant select on public.%I to authenticated', name);
    execute format('create policy members_read on public.%I for select to authenticated using (not coalesce(((select auth.jwt())->>''is_anonymous'')::boolean,false) and exists (select 1 from public.bh_memberships m where m.tenant_id = %I.tenant_id and m.user_id = (select auth.uid())))', name,name);
  end loop;
end $$;

-- Internal helpers have no API grants. Tenant/actor are always derived from verified claims/membership.
create function business_hub_private.workspace_tenant(writing boolean) returns uuid
language plpgsql set search_path = '' as $$
declare tenant uuid; actor uuid := auth.uid();
begin
  if actor is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise insufficient_privilege using message='Authentication required'; end if;
  select t.id into tenant from public.bh_tenants t join public.bh_memberships m on m.tenant_id=t.id
    where t.created_by=actor and m.user_id=actor and (not writing or m.role in ('owner','operator')) for share of m;
  if tenant is null then raise insufficient_privilege using message='Membership required'; end if;
  return tenant;
end $$;

create function business_hub_private.read_records(tenant uuid) returns jsonb
language sql stable set search_path = '' as $$
select jsonb_build_object(
 'remainder',s.state,
 'quotes',coalesce((select jsonb_agg(to_jsonb(q)-'tenant_id' order by q.position) from public.bh_quotes q where q.tenant_id=tenant),'[]'),
 'lines',coalesce((select jsonb_agg((to_jsonb(l)-'tenant_id') || jsonb_build_object('quantity',l.quantity::text,'cost',l.cost::text,'price',l.price::text) order by l.quote_id,l.position) from public.bh_quote_lines l where l.tenant_id=tenant),'[]'),
 'revisions',coalesce((select jsonb_agg((to_jsonb(r)-'tenant_id'-'recorded_by') || jsonb_build_object('tax_rate',r.tax_rate::text) order by r.quote_id,r.version) from public.bh_quote_revisions r where r.tenant_id=tenant),'[]'),
 'revision_lines',coalesce((select jsonb_agg((to_jsonb(l)-'tenant_id') || jsonb_build_object('quantity',l.quantity::text,'cost',l.cost::text,'price',l.price::text) order by l.quote_id,l.version,l.position) from public.bh_quote_revision_lines l where l.tenant_id=tenant),'[]'),
 'orders',coalesce((select jsonb_agg(to_jsonb(o)-'tenant_id' order by o.position) from public.bh_orders o where o.tenant_id=tenant),'[]')
) from public.bh_demo_snapshots s where s.tenant_id=tenant;
$$;

create function business_hub_private.get_business_workspace() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare tenant uuid; snapshot public.bh_demo_snapshots;
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise insufficient_privilege using message='Authentication required'; end if;
  if not exists (select 1 from public.bh_tenants where created_by=auth.uid()) then perform business_hub_private.get_snapshot_workspace_v1(); end if;
  tenant := business_hub_private.workspace_tenant(false);
  select * into strict snapshot from public.bh_demo_snapshots where tenant_id=tenant for share;
  if not exists (select 1 from public.bh_record_workspaces where tenant_id=tenant) then
    return jsonb_build_object('tenantId',tenant,'revision',snapshot.revision,'legacyState',snapshot.state);
  end if;
  return jsonb_build_object('tenantId',tenant,'revision',snapshot.revision,'records',business_hub_private.read_records(tenant));
end $$;

create function business_hub_private.write_records(expected_revision integer, payload jsonb, mode text) returns integer
language plpgsql set search_path = '' as $$
declare tenant uuid; snapshot public.bh_demo_snapshots; migrated boolean; saved integer; r record; p record;
begin
  tenant := business_hub_private.workspace_tenant(true);
  select * into strict snapshot from public.bh_demo_snapshots where tenant_id=tenant for update;
  select exists (select 1 from public.bh_record_workspaces where tenant_id=tenant) into migrated;
  if mode='migrate' and migrated then return snapshot.revision; end if;
  if snapshot.revision is distinct from expected_revision then return null; end if;
  if mode not in ('migrate','save','reset') or (mode<>'migrate' and not migrated) then raise check_violation using message='Workspace migration required'; end if;
  if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>2097152 or jsonb_typeof(payload->'remainder') is distinct from 'object' or (payload->'remainder') ?| array['quotes','orders'] then raise check_violation using message='Invalid records payload'; end if;
  foreach saved in array array[1,2,3,4,5] loop
    if jsonb_typeof(payload->(array['quotes','lines','revisions','revision_lines','orders'])[saved]) is distinct from 'array' then raise check_violation using message='Missing records collection'; end if;
  end loop;
  if mode='reset' and (payload->'quotes'<>'[]'::jsonb or payload->'revisions'<>'[]'::jsonb) then raise check_violation using message='Reset must clear fictional quotations'; end if;

  if exists (select 1 from jsonb_populate_recordset(null::public.bh_quote_revisions,payload->'revisions') group by quote_id,version having count(*)>1)
    or exists (select 1 from jsonb_populate_recordset(null::public.bh_quote_revision_lines,payload->'revision_lines') group by quote_id,version,id having count(*)>1)
    then raise check_violation using message='Duplicate revision records'; end if;

  -- Protect all sealed commercial revisions, including from the older whole-snapshot API.
  if mode<>'reset' then
    for r in select * from public.bh_quote_revisions where tenant_id=tenant loop
      select * into p from jsonb_populate_recordset(null::public.bh_quote_revisions,payload->'revisions') x where x.quote_id=r.quote_id and x.version=r.version;
      if not found or row(r.place,r.approved_at,r.currency,r.tax_rate,r.rounding,r.simulation) is distinct from row(p.place,p.approved_at,p.currency,p.tax_rate,p.rounding,p.simulation) then raise check_violation using message='Approved revision is immutable'; end if;
      if exists (
        (select id,position,product_id,unit,quantity,cost,price,extras from public.bh_quote_revision_lines where tenant_id=tenant and quote_id=r.quote_id and version=r.version
         except select id,position,product_id,unit,quantity,cost,price,extras from jsonb_populate_recordset(null::public.bh_quote_revision_lines,payload->'revision_lines') x where x.quote_id=r.quote_id and x.version=r.version)
        union all
        (select id,position,product_id,unit,quantity,cost,price,extras from jsonb_populate_recordset(null::public.bh_quote_revision_lines,payload->'revision_lines') x where x.quote_id=r.quote_id and x.version=r.version
         except select id,position,product_id,unit,quantity,cost,price,extras from public.bh_quote_revision_lines where tenant_id=tenant and quote_id=r.quote_id and version=r.version)
      ) then raise check_violation using message='Approved revision lines are immutable'; end if;
    end loop;
    if exists (
      select 1 from public.bh_quotes old left join jsonb_populate_recordset(null::public.bh_quotes,payload->'quotes') new on old.id=new.id
      where old.tenant_id=tenant and exists (select 1 from public.bh_quote_revisions sealed where sealed.tenant_id=tenant and sealed.quote_id=old.id)
      and (new.id is null or row(old.mail_id,old.customer,old.subject) is distinct from row(new.mail_id,new.customer,new.subject))
    ) then raise check_violation using message='Approved quotation identity is immutable'; end if;
  end if;

  delete from public.bh_orders o where o.tenant_id=tenant and (mode='reset' or not exists (select 1 from jsonb_array_elements(payload->'orders') x where x->>'id'=o.id));
  if mode='reset' then
    delete from public.bh_quote_revision_lines where tenant_id=tenant;
    delete from public.bh_quote_revisions where tenant_id=tenant;
  end if;
  delete from public.bh_quote_lines where tenant_id=tenant;
  delete from public.bh_quotes q where q.tenant_id=tenant and not exists (select 1 from jsonb_array_elements(payload->'quotes') x where x->>'id'=q.id);
  insert into public.bh_quotes(tenant_id,id,position,mail_id,customer,subject,place,state,version,line_sequence,notes,events,docs,purchase_created,extras)
    select tenant,id,position,mail_id,customer,subject,place,state,version,line_sequence,notes,events,docs,purchase_created,extras from jsonb_populate_recordset(null::public.bh_quotes,payload->'quotes')
    on conflict (tenant_id,id) do update set position=excluded.position,mail_id=excluded.mail_id,customer=excluded.customer,subject=excluded.subject,place=excluded.place,state=excluded.state,version=excluded.version,line_sequence=excluded.line_sequence,notes=excluded.notes,events=excluded.events,docs=excluded.docs,purchase_created=excluded.purchase_created,extras=excluded.extras;
  if exists (select 1 from public.bh_quotes q where q.tenant_id=tenant and not exists (select 1 from jsonb_array_elements(payload->'remainder'->'mails') m where m->>'id'=q.mail_id)) then raise foreign_key_violation using message='Source mail is missing'; end if;
  insert into public.bh_quote_lines(tenant_id,quote_id,id,position,product_id,unit,quantity,cost,price,extras)
    select tenant,quote_id,id,position,product_id,unit,quantity,cost,price,extras from jsonb_populate_recordset(null::public.bh_quote_lines,payload->'lines');
  insert into public.bh_quote_revisions(tenant_id,quote_id,version,place,approved_at,recorded_by,currency,tax_rate,rounding,simulation)
    select tenant,quote_id,version,place,approved_at,auth.uid(),currency,tax_rate,rounding,simulation from jsonb_populate_recordset(null::public.bh_quote_revisions,payload->'revisions')
    on conflict (tenant_id,quote_id,version) do nothing;
  insert into public.bh_quote_revision_lines(tenant_id,quote_id,version,id,position,product_id,unit,quantity,cost,price,extras)
    select tenant,quote_id,version,id,position,product_id,unit,quantity,cost,price,extras from jsonb_populate_recordset(null::public.bh_quote_revision_lines,payload->'revision_lines')
    on conflict (tenant_id,quote_id,version,id) do nothing;

  if exists (select 1 from public.bh_quotes q join public.bh_quote_revisions v on v.tenant_id=q.tenant_id and v.quote_id=q.id where q.tenant_id=tenant and v.version>q.version) then raise check_violation using message='Quotation revision cannot move backwards'; end if;

  -- A current sealed version cannot be reopened or changed behind the UI's revision lock.
  for r in select q.*,a.place as sealed_place from public.bh_quotes q left join public.bh_quote_revisions a on (a.tenant_id,a.quote_id,a.version)=(q.tenant_id,q.id,q.version) where q.tenant_id=tenant loop
    if (r.state<>'Koncept' and r.sealed_place is null) or (r.state='Koncept' and r.sealed_place is not null) or (r.sealed_place is not null and r.place<>r.sealed_place) then raise check_violation using message='Invalid quotation revision state'; end if;
    if r.sealed_place is not null and exists (
      (select id,position,product_id,unit,quantity,cost,price,extras from public.bh_quote_lines where tenant_id=tenant and quote_id=r.id except select id,position,product_id,unit,quantity,cost,price,extras from public.bh_quote_revision_lines where tenant_id=tenant and quote_id=r.id and version=r.version)
      union all
      (select id,position,product_id,unit,quantity,cost,price,extras from public.bh_quote_revision_lines where tenant_id=tenant and quote_id=r.id and version=r.version except select id,position,product_id,unit,quantity,cost,price,extras from public.bh_quote_lines where tenant_id=tenant and quote_id=r.id)
    ) then raise check_violation using message='Current approved lines are immutable'; end if;
  end loop;
  insert into public.bh_orders(tenant_id,id,position,number,name,customer,place,status,quote_id,quote_version,creation_payload,delivery_events,extras)
    select tenant,id,position,number,name,customer,place,status,quote_id,quote_version,creation_payload,delivery_events,extras from jsonb_populate_recordset(null::public.bh_orders,payload->'orders')
    on conflict (tenant_id,id) do update set position=excluded.position,number=excluded.number,name=excluded.name,customer=excluded.customer,place=excluded.place,status=excluded.status,quote_id=excluded.quote_id,quote_version=excluded.quote_version,creation_payload=excluded.creation_payload,delivery_events=excluded.delivery_events,extras=excluded.extras;
  if exists (select 1 from public.bh_orders o join public.bh_quotes q on (q.tenant_id,q.id)=(o.tenant_id,o.quote_id) where o.tenant_id=tenant and (q.state<>'Zakázka potvrzena' or o.quote_version<>q.version)) then raise check_violation using message='Order must reference confirmed current revision'; end if;
  if exists (select 1 from jsonb_array_elements_text(payload->'remainder'->'routeOrderIds') id where not exists (select 1 from public.bh_orders o where o.tenant_id=tenant and o.id=id)) then raise foreign_key_violation using message='Delivery stop is missing'; end if;
  insert into public.bh_record_workspaces(tenant_id) values (tenant) on conflict do nothing;
  update public.bh_demo_snapshots set state=payload->'remainder',revision=revision+1,updated_at=now(),updated_by=auth.uid() where tenant_id=tenant returning revision into saved;
  return saved;
end $$;

-- Separate externally callable entry points fix the operation; callers cannot choose an internal mode.
create function business_hub_private.save_business_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_records(expected_revision,payload,'save') $$;
create function business_hub_private.migrate_business_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_records(expected_revision,payload,'migrate') $$;
create function business_hub_private.reset_business_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_records(expected_revision,payload,'reset') $$;

-- Old deployments remain compatible until a tenant is migrated. Afterwards their writes fail closed.
create function business_hub_private.save_legacy_workspace(expected_revision integer,next_state jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare tenant uuid;
begin
 tenant := business_hub_private.workspace_tenant(true);
 perform 1 from public.bh_demo_snapshots where tenant_id=tenant for update;
 if exists (select 1 from public.bh_record_workspaces where tenant_id=tenant) then raise check_violation using message='Workspace migrated; update the application'; end if;
 return business_hub_private.save_snapshot_workspace_v1(expected_revision,next_state);
end $$;
create function public.get_demo_workspace() returns jsonb language sql security invoker set search_path='' as $$ select business_hub_private.get_snapshot_workspace_v1() $$;
create function public.save_demo_workspace(expected_revision integer,next_state jsonb) returns integer language sql security invoker set search_path='' as $$ select business_hub_private.save_legacy_workspace(expected_revision,next_state) $$;
create function public.get_business_workspace() returns jsonb language sql security invoker set search_path='' as $$ select business_hub_private.get_business_workspace() $$;
create function public.save_business_workspace(expected_revision integer,payload jsonb) returns integer language sql security invoker set search_path='' as $$ select business_hub_private.save_business_workspace(expected_revision,payload) $$;
create function public.migrate_business_workspace(expected_revision integer,payload jsonb) returns integer language sql security invoker set search_path='' as $$ select business_hub_private.migrate_business_workspace(expected_revision,payload) $$;
create function public.reset_business_workspace(expected_revision integer,payload jsonb) returns integer language sql security invoker set search_path='' as $$ select business_hub_private.reset_business_workspace(expected_revision,payload) $$;

revoke all on all functions in schema business_hub_private from public, anon, authenticated;
grant execute on function business_hub_private.get_snapshot_workspace_v1(),business_hub_private.get_business_workspace(),business_hub_private.save_business_workspace(integer,jsonb),business_hub_private.migrate_business_workspace(integer,jsonb),business_hub_private.reset_business_workspace(integer,jsonb),business_hub_private.save_legacy_workspace(integer,jsonb) to authenticated;
revoke all on function public.get_demo_workspace(),public.get_business_workspace(),public.save_business_workspace(integer,jsonb),public.migrate_business_workspace(integer,jsonb),public.reset_business_workspace(integer,jsonb),public.save_demo_workspace(integer,jsonb) from public, anon, authenticated;
grant execute on function public.get_demo_workspace(),public.get_business_workspace(),public.save_business_workspace(integer,jsonb),public.migrate_business_workspace(integer,jsonb),public.reset_business_workspace(integer,jsonb),public.save_demo_workspace(integer,jsonb) to authenticated;

-- Cover the pre-existing residual snapshot actor FK used by the new writer.
create index bh_demo_snapshots_actor on public.bh_demo_snapshots(updated_by);

-- Refresh PostgREST after introducing the new public RPC contracts.
notify pgrst, 'reload schema';
