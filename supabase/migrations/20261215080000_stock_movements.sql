-- Stock ledger: Business Hub is the source of truth for stock (owner decision 2026-12-15).
-- Movements are append-only; a product's balance may change only by the sum of the
-- movements recorded in the same save. Opening balances of newly added goods and the
-- fictional reset are the only exceptions.
create table public.bh_stock_movements (
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
 id text not null check (id ~ '^[A-Za-z0-9_-]{1,160}$'),
 product_id text not null,
 kind text not null check (kind in ('receipt','issue','adjustment')),
 quantity numeric not null check (quantity <> 0 and abs(quantity) <= 1000000000000 and quantity = round(quantity,4)),
 balance numeric not null check (balance between 0 and 1000000000000 and balance = round(balance,4)),
 purchase_id text check (purchase_id is null or char_length(purchase_id) <= 120),
 order_id text check (order_id is null or char_length(order_id) <= 120),
 note text check (note is null or char_length(note) <= 200),
 recorded_at timestamptz not null default now(),
 recorded_by uuid,
 primary key (tenant_id,id),
 -- Goods with only manual adjustments may be deleted with their history; goods with
 -- receipts or issues are protected by the writer below.
 foreign key (tenant_id,product_id) references public.bh_products(tenant_id,id) on delete cascade,
 check ((kind='receipt' and quantity>0 and purchase_id is not null)
     or (kind='issue' and quantity<0 and order_id is not null)
     or (kind='adjustment' and note is not null and char_length(btrim(note))>0))
);
create index bh_stock_movements_recent on public.bh_stock_movements(tenant_id,recorded_at desc,id);
create index bh_stock_movements_product on public.bh_stock_movements(tenant_id,product_id);
alter table public.bh_stock_movements enable row level security;
revoke all on public.bh_stock_movements from anon,authenticated;
grant select on public.bh_stock_movements to authenticated;
create policy members_read on public.bh_stock_movements for select to authenticated using (not coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false) and exists(select 1 from public.bh_memberships m where m.tenant_id=bh_stock_movements.tenant_id and m.user_id=(select auth.uid())));

-- Reader: the 200 most recent movements travel with the workspace.
create or replace function business_hub_private.read_supply_records(tenant uuid) returns jsonb language sql stable set search_path='' as $$
 select business_hub_private.read_records(tenant) || jsonb_build_object(
 'suppliers',coalesce((select jsonb_agg(to_jsonb(s)-'tenant_id' order by position) from public.bh_suppliers s where tenant_id=tenant),'[]'),
 'supplier_contacts',coalesce((select jsonb_agg(to_jsonb(c)-'tenant_id' order by supplier_id,position) from public.bh_supplier_contacts c where tenant_id=tenant),'[]'),
 'products',coalesce((select jsonb_agg((to_jsonb(p)-'tenant_id') || jsonb_build_object('price',price::text,'cost',cost::text,'stock_quantity',stock_quantity::text,'stock_minimum',stock_minimum::text) order by position) from public.bh_products p where tenant_id=tenant),'[]'),
 'purchases',coalesce((select jsonb_agg(to_jsonb(p)-'tenant_id'-'recorded_by' order by position) from public.bh_purchases p where tenant_id=tenant),'[]'),
 'purchase_items',coalesce((select jsonb_agg((to_jsonb(i)-'tenant_id') || jsonb_build_object('quantity',quantity::text) order by purchase_id,position) from public.bh_purchase_items i where tenant_id=tenant),'[]'),
 'stock_movements',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'product_id',m.product_id,'kind',m.kind,'quantity',m.quantity::text,'balance',m.balance::text,'purchase_id',m.purchase_id,'order_id',m.order_id,'note',m.note,'recorded_at',to_char(m.recorded_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) order by m.recorded_at,m.id)
   from (select * from public.bh_stock_movements where tenant_id=tenant order by recorded_at desc,id desc limit 200) m),'[]'));
$$;

do $$ declare definition text; original text; begin
 select pg_get_functiondef('business_hub_private.write_supply_records(integer,jsonb,text)'::regprocedure) into definition;
 original:=definition;
 -- Shape check and reset: the fictional reset clears the ledger before products.
 definition:=replace(definition,
  ' if mode=''reset'' then
  delete from public.bh_supplier_contacts where tenant_id=tenant;',
  ' if payload ? ''stock_movements'' and (jsonb_typeof(payload->''stock_movements'') is distinct from ''array'' or jsonb_array_length(payload->''stock_movements'')>1000) then raise check_violation using message=''Invalid stock movements''; end if;
 if mode=''reset'' then
  delete from public.bh_stock_movements where tenant_id=tenant;
  delete from public.bh_supplier_contacts where tenant_id=tenant;');
 -- Before balances are updated: recorded movements are immutable, new ones are inserted
 -- and every balance change of an existing stocked product must equal their sum.
 definition:=replace(definition,
  ' update public.bh_products p set position=x.position,name=x.name,unit=x.unit',
  ' if mode=''save'' then
  if exists(select 1 from jsonb_populate_recordset(null::public.bh_stock_movements,coalesce(payload->''stock_movements'',''[]'')) x
   join public.bh_stock_movements m on m.tenant_id=tenant and m.id=x.id
   where row(x.product_id,x.kind,x.quantity,x.balance,x.purchase_id,x.order_id,x.note) is distinct from row(m.product_id,m.kind,m.quantity,m.balance,m.purchase_id,m.order_id,m.note))
  or exists(select 1 from jsonb_populate_recordset(null::public.bh_stock_movements,coalesce(payload->''stock_movements'',''[]'')) x group by x.id having count(*)>1)
  then raise check_violation using message=''Stock movements are immutable''; end if;
  if exists(select 1 from public.bh_stock_movements m where m.tenant_id=tenant and m.kind in (''receipt'',''issue'')
   and not exists(select 1 from jsonb_array_elements(payload->''products'') x where x->>''id''=m.product_id))
  then raise check_violation using message=''Goods with receipts or issues cannot be deleted''; end if;
  if exists(select 1 from public.bh_products p join jsonb_populate_recordset(null::public.bh_products,payload->''products'') x on x.id=p.id
   where p.tenant_id=tenant and p.stock_quantity is not null
   and x.stock_quantity is distinct from p.stock_quantity + coalesce((select sum(n.quantity)
     from jsonb_populate_recordset(null::public.bh_stock_movements,coalesce(payload->''stock_movements'',''[]'')) n
     where n.product_id=p.id and not exists(select 1 from public.bh_stock_movements m where m.tenant_id=tenant and m.id=n.id)),0))
  then raise check_violation using message=''Stock balance needs a movement''; end if;
  insert into public.bh_stock_movements(tenant_id,id,product_id,kind,quantity,balance,purchase_id,order_id,note,recorded_at,recorded_by)
  select tenant,x.id,x.product_id,x.kind,x.quantity,x.balance,x.purchase_id,x.order_id,nullif(btrim(x.note),''''),clock_timestamp(),auth.uid()
  from jsonb_array_elements(coalesce(payload->''stock_movements'',''[]'')) with ordinality e(value,n),
   lateral jsonb_populate_record(null::public.bh_stock_movements,e.value) x
  where not exists(select 1 from public.bh_stock_movements m where m.tenant_id=tenant and m.id=x.id)
  order by e.n;
 end if;
 update public.bh_products p set position=x.position,name=x.name,unit=x.unit');
 if definition=original or (length(definition)-length(original))<1500 then raise check_violation using message='Unexpected supply writer'; end if;
 execute definition;
end $$;
