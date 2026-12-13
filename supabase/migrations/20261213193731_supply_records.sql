-- Fictional catalog/supply normalization. Balances are snapshots, not a stock ledger.
alter table public.bh_record_workspaces add column supply_version integer not null default 0 check (supply_version in (0,1));
create table public.bh_suppliers (
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
 id text not null check (id ~ '^[A-Za-z0-9_-]{1,120}$'),
 position integer not null check(position>=0), name text not null, description text not null, focus text not null,
 primary key(tenant_id,id), unique(tenant_id,position) deferrable initially deferred
);
create table public.bh_products (
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
 id text not null check (id ~ '^[A-Za-z0-9_-]{1,120}$'),
 position integer not null check(position>=0), name text not null, unit text not null,
 price numeric not null check(price between 0 and 1000000000000), cost numeric not null check(cost between 0 and 1000000000000),
 supplier_id text, service boolean not null,
 stock_slot integer check(stock_slot between 0 and 3), stock_name text,
 stock_quantity numeric check(stock_quantity between 0 and 1000000000000), stock_minimum numeric check(stock_minimum between 0 and 1000000000000),
 primary key(tenant_id,id), unique(tenant_id,position) deferrable initially deferred, unique(tenant_id,stock_slot),
 foreign key(tenant_id,supplier_id) references public.bh_suppliers(tenant_id,id),
 check ((stock_slot is null and stock_name is null and stock_quantity is null and stock_minimum is null) or
        (stock_slot is not null and stock_name is not null and stock_quantity is not null and stock_minimum is not null and not service))
);
create index bh_products_supplier on public.bh_products(tenant_id,supplier_id);
create table public.bh_purchases (
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
 id text not null check(id ~ '^[A-Za-z0-9_-]{1,120}$'), position integer not null check(position>=0),
 supplier_id text, supplier_name text not null, source text, source_quote_id text,
 quote_id text, quote_version integer, order_id text,
 approved boolean not null, received boolean not null check(not received or approved),
 extras jsonb not null check(jsonb_typeof(extras)='object'), recorded_by uuid references auth.users(id),
 primary key(tenant_id,id), unique(tenant_id,position) deferrable initially deferred,
 check(quote_version is null or quote_id is not null),
 check((quote_version is null)=(order_id is null)),
 foreign key(tenant_id,supplier_id) references public.bh_suppliers(tenant_id,id),
 foreign key(tenant_id,quote_id) references public.bh_quotes(tenant_id,id),
 foreign key(tenant_id,quote_id,quote_version) references public.bh_quote_revisions(tenant_id,quote_id,version),
 foreign key(tenant_id,order_id) references public.bh_orders(tenant_id,id)
);
create index bh_purchases_supplier on public.bh_purchases(tenant_id,supplier_id);
create index bh_purchases_revision on public.bh_purchases(tenant_id,quote_id,quote_version);
create index bh_purchases_order on public.bh_purchases(tenant_id,order_id);
create index bh_purchases_actor on public.bh_purchases(recorded_by);
create table public.bh_purchase_items (
 tenant_id uuid not null, purchase_id text not null, id text not null check(id ~ '^[A-Za-z0-9_-]{1,120}$'),
 position integer not null check(position>=0), name text not null, quantity_text text not null,
 quantity numeric check(quantity between 0 and 1000000000000), unit text,
 source_product_id text, product_id text, source_line_id text,
 quote_id text, quote_version integer, line_id text,
 primary key(tenant_id,purchase_id,id), unique(tenant_id,purchase_id,position),
 check((quote_id is null and quote_version is null and line_id is null) or (quote_id is not null and quote_version is not null and line_id is not null)),
 foreign key(tenant_id,purchase_id) references public.bh_purchases(tenant_id,id) on delete cascade,
 foreign key(tenant_id,product_id) references public.bh_products(tenant_id,id),
 foreign key(tenant_id,quote_id,quote_version,line_id) references public.bh_quote_revision_lines(tenant_id,quote_id,version,id)
);
create index bh_purchase_items_product on public.bh_purchase_items(tenant_id,product_id);
create index bh_purchase_items_line on public.bh_purchase_items(tenant_id,quote_id,quote_version,line_id);

-- Seed only the fixed fictional catalog, including for tenants created by old deployments.
create function business_hub_private.seed_supply_catalog(tenant uuid) returns void language plpgsql set search_path='' as $$ begin
insert into public.bh_suppliers(tenant_id,id,position,name,description,focus) select tenant,id,position,name,description,focus from jsonb_populate_recordset(null::public.bh_suppliers,'[{"id": "supplier-a", "position": 0, "name": "Dodavatel A – dřevo", "description": "Modřín, KVH, palubky", "focus": "Dřevo a konstrukční materiál"}, {"id": "supplier-b", "position": 1, "name": "Dodavatel B – stavebniny", "description": "OSB a příslušenství", "focus": "Stavební materiál a příslušenství"}]'::jsonb) on conflict(tenant_id,id) do nothing;
insert into public.bh_products(tenant_id,id,position,name,unit,price,cost,supplier_id,service,stock_slot,stock_name,stock_quantity,stock_minimum) select tenant,id,position,name,unit,price,cost,supplier_id,service,stock_slot,stock_name,stock_quantity,stock_minimum from jsonb_populate_recordset(null::public.bh_products,'[{"id": "larch-decking", "position": 0, "name": "Terasové prkno modřín", "unit": "m²", "price": 890, "cost": 620, "supplier_id": "supplier-a", "service": false, "stock_slot": 0, "stock_name": "Terasové prkno modřín", "stock_quantity": 12, "stock_minimum": 60}, {"id": "kvh-120-160", "position": 1, "name": "KVH 120 × 160", "unit": "ks", "price": 1450, "cost": 1050, "supplier_id": "supplier-a", "service": false, "stock_slot": 1, "stock_name": "KVH 120 × 160", "stock_quantity": 8, "stock_minimum": 30}, {"id": "osb-18", "position": 2, "name": "OSB 18 mm", "unit": "ks", "price": 520, "cost": 350, "supplier_id": "supplier-b", "service": false, "stock_slot": 2, "stock_name": "OSB 18 mm", "stock_quantity": 145, "stock_minimum": 50}, {"id": "spruce-panelling", "position": 3, "name": "Smrkové palubky", "unit": "m²", "price": 390, "cost": 260, "supplier_id": "supplier-a", "service": false, "stock_slot": 3, "stock_name": "Smrkové palubky", "stock_quantity": 95, "stock_minimum": 40}, {"id": "screw-pack", "position": 4, "name": "Montážní vruty (balení)", "unit": "bal", "price": 350, "cost": 220, "supplier_id": "supplier-b", "service": false, "stock_slot": null, "stock_name": null, "stock_quantity": null, "stock_minimum": null}, {"id": "delivery", "position": 5, "name": "Doprava", "unit": "km", "price": 20, "cost": 12, "supplier_id": null, "service": true, "stock_slot": null, "stock_name": null, "stock_quantity": null, "stock_minimum": null}]'::jsonb) on conflict(tenant_id,id) do nothing;
end $$;
create function business_hub_private.seed_tenant_supply() returns trigger language plpgsql security definer set search_path='' as $$ begin perform business_hub_private.seed_supply_catalog(new.id); return new; end $$;
create trigger seed_tenant_supply after insert on public.bh_tenants for each row execute function business_hub_private.seed_tenant_supply();
do $$ declare t record; begin for t in select id from public.bh_tenants loop perform business_hub_private.seed_supply_catalog(t.id); end loop; end $$;
alter table public.bh_quote_lines add foreign key(tenant_id,product_id) references public.bh_products(tenant_id,id) deferrable initially deferred;
create index bh_quote_lines_product on public.bh_quote_lines(tenant_id,product_id);
alter table public.bh_quote_revision_lines add foreign key(tenant_id,product_id) references public.bh_products(tenant_id,id) deferrable initially deferred;
create index bh_quote_revision_lines_product on public.bh_quote_revision_lines(tenant_id,product_id);

do $$ declare name text; begin
 foreach name in array array['bh_suppliers','bh_products','bh_purchases','bh_purchase_items'] loop
  execute format('alter table public.%I enable row level security',name);
  execute format('revoke all on public.%I from anon,authenticated',name);
  execute format('grant select on public.%I to authenticated',name);
  execute format('create policy members_read on public.%I for select to authenticated using (not coalesce(((select auth.jwt())->>''is_anonymous'')::boolean,false) and exists(select 1 from public.bh_memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',name,name);
 end loop;
end $$;
create function business_hub_private.read_supply_records(tenant uuid) returns jsonb language sql stable set search_path='' as $$
 select business_hub_private.read_records(tenant) || jsonb_build_object(
 'suppliers',coalesce((select jsonb_agg(to_jsonb(s)-'tenant_id' order by position) from public.bh_suppliers s where tenant_id=tenant),'[]'),
 'products',coalesce((select jsonb_agg((to_jsonb(p)-'tenant_id') || jsonb_build_object('price',price::text,'cost',cost::text,'stock_quantity',stock_quantity::text,'stock_minimum',stock_minimum::text) order by position) from public.bh_products p where tenant_id=tenant),'[]'),
 'purchases',coalesce((select jsonb_agg(to_jsonb(p)-'tenant_id'-'recorded_by' order by position) from public.bh_purchases p where tenant_id=tenant),'[]'),
 'purchase_items',coalesce((select jsonb_agg((to_jsonb(i)-'tenant_id') || jsonb_build_object('quantity',quantity::text) order by purchase_id,position) from public.bh_purchase_items i where tenant_id=tenant),'[]'));
$$;
create function business_hub_private.get_supply_workspace() returns jsonb language plpgsql security definer set search_path='' as $$
declare workspace jsonb; tenant uuid;
begin
 workspace:=business_hub_private.get_business_workspace(); tenant:=(workspace->>'tenantId')::uuid;
 if exists(select 1 from public.bh_record_workspaces where tenant_id=tenant and supply_version=1) then
  return (workspace-'records'-'legacyState') || jsonb_build_object('supplyRecords',business_hub_private.read_supply_records(tenant));
 end if;
 return workspace;
end $$;
-- Caller never supplies tenant or actor. One global revision protects all related writes.
create function business_hub_private.write_supply_records(expected_revision integer,payload jsonb,mode text) returns integer language plpgsql set search_path='' as $$
declare tenant uuid; snapshot public.bh_demo_snapshots; current_version integer; saved integer; collection text; old record; proposed record;
begin
 tenant:=business_hub_private.workspace_tenant(true);
 select * into strict snapshot from public.bh_demo_snapshots where tenant_id=tenant for update;
 select supply_version into current_version from public.bh_record_workspaces where tenant_id=tenant;
 if mode='migrate' and current_version=1 then return snapshot.revision; end if;
 if snapshot.revision is distinct from expected_revision then return null; end if;
 if mode not in ('migrate','save','reset') or (mode<>'migrate' and current_version is distinct from 1) then raise check_violation using message='Supply migration required'; end if;
 if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>2097152 or jsonb_typeof(payload->'remainder') is distinct from 'object' or (payload->'remainder') ?| array['quotes','orders','stock','purchases','products','suppliers'] then raise check_violation using message='Invalid supply payload'; end if;
 foreach collection in array array['suppliers','products','purchases','purchase_items'] loop
  if jsonb_typeof(payload->collection) is distinct from 'array' then raise check_violation using message='Missing supply collection'; end if;
 end loop;
 -- Directory/catalog metadata is read-only in this slice. IDs, units and supplier links cannot drift.
 if exists(
  (select id,position,name,description,focus from public.bh_suppliers where tenant_id=tenant except select id,position,name,description,focus from jsonb_populate_recordset(null::public.bh_suppliers,payload->'suppliers'))
  union all
  (select id,position,name,description,focus from jsonb_populate_recordset(null::public.bh_suppliers,payload->'suppliers') except select id,position,name,description,focus from public.bh_suppliers where tenant_id=tenant)
 ) or jsonb_array_length(payload->'suppliers')<>2 then raise check_violation using message='Supplier directory is read-only'; end if;
 if exists(
  (select id,name,unit,price,cost,supplier_id,service,stock_slot from public.bh_products where tenant_id=tenant except select id,name,unit,price,cost,supplier_id,service,stock_slot from jsonb_populate_recordset(null::public.bh_products,payload->'products'))
  union all
  (select id,name,unit,price,cost,supplier_id,service,stock_slot from jsonb_populate_recordset(null::public.bh_products,payload->'products') except select id,name,unit,price,cost,supplier_id,service,stock_slot from public.bh_products where tenant_id=tenant)
 ) or jsonb_array_length(payload->'products')<>6 then raise check_violation using message='Catalog metadata is read-only'; end if;
 if exists(select 1 from jsonb_populate_recordset(null::public.bh_purchases,payload->'purchases') group by id having count(*)>1)
 or exists(select 1 from jsonb_populate_recordset(null::public.bh_purchase_items,payload->'purchase_items') group by purchase_id having count(*)<>1)
 or exists(select 1 from jsonb_populate_recordset(null::public.bh_purchases,payload->'purchases') p where not exists(select 1 from jsonb_populate_recordset(null::public.bh_purchase_items,payload->'purchase_items') i where i.purchase_id=p.id)) then raise check_violation using message='Each proposal needs one distinct item'; end if;
 -- Imported demo approvals are simulations, not proof of an original actor or external authority.
 if mode<>'reset' then
  for old in select * from public.bh_purchases where tenant_id=tenant and approved loop
   select * into proposed from jsonb_populate_recordset(null::public.bh_purchases,payload->'purchases') p where p.id=old.id;
   if not found or not proposed.approved or (old.received and not proposed.received) or
    row(old.supplier_id,old.supplier_name,old.source,old.source_quote_id,old.quote_id,old.quote_version,old.order_id,old.extras) is distinct from
    row(proposed.supplier_id,proposed.supplier_name,proposed.source,proposed.source_quote_id,proposed.quote_id,proposed.quote_version,proposed.order_id,proposed.extras) then raise check_violation using message='Approved purchase is immutable'; end if;
   if exists(
    (select id,position,name,quantity_text,quantity,unit,source_product_id,product_id,source_line_id,quote_id,quote_version,line_id from public.bh_purchase_items where tenant_id=tenant and purchase_id=old.id
     except select id,position,name,quantity_text,quantity,unit,source_product_id,product_id,source_line_id,quote_id,quote_version,line_id from jsonb_populate_recordset(null::public.bh_purchase_items,payload->'purchase_items') i where i.purchase_id=old.id)
    union all
    (select id,position,name,quantity_text,quantity,unit,source_product_id,product_id,source_line_id,quote_id,quote_version,line_id from jsonb_populate_recordset(null::public.bh_purchase_items,payload->'purchase_items') i where i.purchase_id=old.id
     except select id,position,name,quantity_text,quantity,unit,source_product_id,product_id,source_line_id,quote_id,quote_version,line_id from public.bh_purchase_items where tenant_id=tenant and purchase_id=old.id)
   ) then raise check_violation using message='Approved purchase items are immutable'; end if;
  end loop;
 end if;
 -- Remove obsolete unapproved references before deleting core records; reset explicitly clears demo seals.
 delete from public.bh_purchase_items where tenant_id=tenant;
 delete from public.bh_purchases p where tenant_id=tenant and (mode='reset' or not exists(select 1 from jsonb_array_elements(payload->'purchases') x where x->>'id'=p.id));
 saved:=business_hub_private.write_records(expected_revision,payload,case when current_version is null then 'migrate' when mode='migrate' then 'save' else mode end);
 if saved is null then raise serialization_failure using message='Workspace changed'; end if;
 update public.bh_products p set position=x.position,stock_name=x.stock_name,stock_quantity=x.stock_quantity,stock_minimum=x.stock_minimum
 from jsonb_populate_recordset(null::public.bh_products,payload->'products') x where p.tenant_id=tenant and p.id=x.id;
 insert into public.bh_purchases(tenant_id,id,position,supplier_id,supplier_name,source,source_quote_id,quote_id,quote_version,order_id,approved,received,extras,recorded_by)
 select tenant,id,position,supplier_id,supplier_name,source,source_quote_id,quote_id,quote_version,order_id,approved,received,extras,case when approved then auth.uid() else null end from jsonb_populate_recordset(null::public.bh_purchases,payload->'purchases')
 on conflict(tenant_id,id) do update set position=excluded.position,supplier_id=excluded.supplier_id,supplier_name=excluded.supplier_name,source=excluded.source,source_quote_id=excluded.source_quote_id,quote_id=excluded.quote_id,quote_version=excluded.quote_version,order_id=excluded.order_id,approved=excluded.approved,received=excluded.received,extras=excluded.extras,recorded_by=coalesce(public.bh_purchases.recorded_by,excluded.recorded_by);
 insert into public.bh_purchase_items(tenant_id,purchase_id,id,position,name,quantity_text,quantity,unit,source_product_id,product_id,source_line_id,quote_id,quote_version,line_id)
 select tenant,purchase_id,id,position,name,quantity_text,quantity,unit,source_product_id,product_id,source_line_id,quote_id,quote_version,line_id from jsonb_populate_recordset(null::public.bh_purchase_items,payload->'purchase_items');
 -- Resolved references must agree with the explicit source IDs and with the same sealed case/order.
 if exists(select 1 from public.bh_purchases p left join public.bh_orders o on o.tenant_id=p.tenant_id and o.id=p.order_id left join public.bh_suppliers supplier on supplier.tenant_id=p.tenant_id and supplier.id=p.supplier_id where p.tenant_id=tenant and ((p.supplier_id is not null and p.supplier_name is distinct from supplier.name) or (p.quote_id is not null and p.quote_id is distinct from p.source_quote_id) or (p.order_id is not null and row(p.quote_id,p.quote_version) is distinct from row(o.quote_id,o.quote_version))))
 or exists(select 1 from public.bh_purchase_items i join public.bh_purchases p on p.tenant_id=i.tenant_id and p.id=i.purchase_id left join public.bh_products product on product.tenant_id=i.tenant_id and product.id=i.product_id left join public.bh_quote_revision_lines l on l.tenant_id=i.tenant_id and l.quote_id=i.quote_id and l.version=i.quote_version and l.id=i.line_id where i.tenant_id=tenant and
 ((i.product_id is not null and (i.product_id is distinct from i.source_product_id or i.unit is distinct from product.unit or product.service)) or
 (i.line_id is not null and (i.line_id is distinct from i.source_line_id or row(i.quote_id,i.quote_version) is distinct from row(p.quote_id,p.quote_version) or i.product_id is distinct from l.product_id or i.unit is distinct from l.unit)))) then raise check_violation using message='Supply links disagree'; end if;
 update public.bh_record_workspaces set supply_version=1 where tenant_id=tenant;
 return saved;
end $$;
-- Older deployments fail closed once a tenant has crossed the supply boundary.
create function business_hub_private.write_business_compat(expected_revision integer,payload jsonb,mode text) returns integer language plpgsql set search_path='' as $$
declare tenant uuid;
begin
 tenant:=business_hub_private.workspace_tenant(true);
 perform 1 from public.bh_demo_snapshots where tenant_id=tenant for update;
 if exists(select 1 from public.bh_record_workspaces where tenant_id=tenant and supply_version=1) then raise check_violation using message='Supply migrated; update the application'; end if;
 return business_hub_private.write_records(expected_revision,payload,mode);
end $$;
create or replace function business_hub_private.save_business_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_business_compat(expected_revision,payload,'save') $$;
create function business_hub_private.save_supply_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_supply_records(expected_revision,payload,'save') $$;
create or replace function business_hub_private.migrate_business_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_business_compat(expected_revision,payload,'migrate') $$;
create function business_hub_private.migrate_supply_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_supply_records(expected_revision,payload,'migrate') $$;
create or replace function business_hub_private.reset_business_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_business_compat(expected_revision,payload,'reset') $$;
create function business_hub_private.reset_supply_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_supply_records(expected_revision,payload,'reset') $$;
create function public.get_supply_workspace() returns jsonb language sql security invoker set search_path='' as $$ select business_hub_private.get_supply_workspace() $$;
revoke all on function public.get_supply_workspace(),business_hub_private.get_supply_workspace() from public,anon,authenticated;
grant execute on function public.get_supply_workspace(),business_hub_private.get_supply_workspace() to authenticated;
create function public.save_supply_workspace(expected_revision integer,payload jsonb) returns integer language sql security invoker set search_path='' as $$ select business_hub_private.save_supply_workspace(expected_revision,payload) $$;
revoke all on function public.save_supply_workspace(integer,jsonb),business_hub_private.save_supply_workspace(integer,jsonb) from public,anon,authenticated;
grant execute on function public.save_supply_workspace(integer,jsonb),business_hub_private.save_supply_workspace(integer,jsonb) to authenticated;
create function public.migrate_supply_workspace(expected_revision integer,payload jsonb) returns integer language sql security invoker set search_path='' as $$ select business_hub_private.migrate_supply_workspace(expected_revision,payload) $$;
revoke all on function public.migrate_supply_workspace(integer,jsonb),business_hub_private.migrate_supply_workspace(integer,jsonb) from public,anon,authenticated;
grant execute on function public.migrate_supply_workspace(integer,jsonb),business_hub_private.migrate_supply_workspace(integer,jsonb) to authenticated;
create function public.reset_supply_workspace(expected_revision integer,payload jsonb) returns integer language sql security invoker set search_path='' as $$ select business_hub_private.reset_supply_workspace(expected_revision,payload) $$;
revoke all on function public.reset_supply_workspace(integer,jsonb),business_hub_private.reset_supply_workspace(integer,jsonb) from public,anon,authenticated;
grant execute on function public.reset_supply_workspace(integer,jsonb),business_hub_private.reset_supply_workspace(integer,jsonb) to authenticated;
revoke all on function business_hub_private.seed_supply_catalog(uuid),business_hub_private.seed_tenant_supply(),business_hub_private.read_supply_records(uuid),business_hub_private.write_supply_records(integer,jsonb,text),business_hub_private.write_business_compat(integer,jsonb,text) from public,anon,authenticated;
notify pgrst,'reload schema';
