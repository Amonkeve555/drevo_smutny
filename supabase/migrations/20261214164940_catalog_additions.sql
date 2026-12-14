-- Allow owners/operators to append fictional suppliers and stocked catalog items.
-- Existing directory/catalog rows stay immutable; balances remain snapshots, not a stock ledger.
alter table public.bh_products drop constraint bh_products_stock_slot_check;
alter table public.bh_products add constraint bh_products_stock_slot_check check(stock_slot between 0 and 999);
do $$ declare definition text; original text; begin
 select pg_get_functiondef('business_hub_private.write_supply_records(integer,jsonb,text)'::regprocedure) into definition;
 original:=definition;
 -- Payload rows for existing IDs must match; rows with new IDs are additions.
 definition:=replace(definition,
  '(select id,position,name,description,focus from jsonb_populate_recordset(null::public.bh_suppliers,payload->''suppliers'') except',
  '(select id,position,name,description,focus from jsonb_populate_recordset(null::public.bh_suppliers,payload->''suppliers'') x where exists(select 1 from public.bh_suppliers s where s.tenant_id=tenant and s.id=x.id) except');
 definition:=replace(definition,
  'jsonb_array_length(payload->''suppliers'')<>(select count(*) from public.bh_suppliers where tenant_id=tenant)',
  'jsonb_array_length(payload->''suppliers'')<(select count(*) from public.bh_suppliers where tenant_id=tenant) or jsonb_array_length(payload->''suppliers'')>200');
 definition:=replace(definition,
  '(select id,name,unit,price,cost,supplier_id,service,stock_slot from jsonb_populate_recordset(null::public.bh_products,payload->''products'') except',
  '(select id,name,unit,price,cost,supplier_id,service,stock_slot from jsonb_populate_recordset(null::public.bh_products,payload->''products'') x where exists(select 1 from public.bh_products p where p.tenant_id=tenant and p.id=x.id) except');
 definition:=replace(definition,
  'jsonb_array_length(payload->''products'')<>(select count(*) from public.bh_products where tenant_id=tenant)',
  'jsonb_array_length(payload->''products'')<(select count(*) from public.bh_products where tenant_id=tenant) or jsonb_array_length(payload->''products'')>500');
 -- A fictional reset returns to the seeded catalog: drop dependent proposals first, then added entries.
 definition:=replace(definition,
  ' -- Directory/catalog metadata is read-only in this slice.',
  ' if mode=''reset'' then
  delete from public.bh_purchase_items where tenant_id=tenant;
  delete from public.bh_purchases where tenant_id=tenant;
  delete from public.bh_products p where p.tenant_id=tenant and not exists(select 1 from jsonb_array_elements(payload->''products'') x where x->>''id''=p.id);
  delete from public.bh_suppliers s where s.tenant_id=tenant and not exists(select 1 from jsonb_array_elements(payload->''suppliers'') x where x->>''id''=s.id);
 end if;
 -- Added entries: bounded text, distinct supplier names, physical goods with known units only.
 if exists(select 1 from jsonb_populate_recordset(null::public.bh_suppliers,payload->''suppliers'') x group by lower(btrim(x.name)) having count(*)>1)
 or exists(select 1 from jsonb_populate_recordset(null::public.bh_suppliers,payload->''suppliers'') x where not exists(select 1 from public.bh_suppliers s where s.tenant_id=tenant and s.id=x.id)
  and (char_length(btrim(x.name)) not between 1 and 200 or char_length(x.description)>1000 or char_length(x.focus)>200))
 or exists(select 1 from jsonb_populate_recordset(null::public.bh_products,payload->''products'') x where not exists(select 1 from public.bh_products p where p.tenant_id=tenant and p.id=x.id)
  and (char_length(btrim(x.name)) not between 1 and 200 or x.unit not in (''ks'',''m'',''m²'',''m³'',''bal'',''kg'') or x.service or x.stock_slot is null or x.stock_name is distinct from x.name)) then raise check_violation using message=''Invalid catalog addition''; end if;
 -- Directory/catalog metadata is read-only in this slice.');
 definition:=replace(definition,
  ' saved:=business_hub_private.write_records(',
  ' insert into public.bh_suppliers(tenant_id,id,position,name,description,focus)
 select tenant,id,position,name,description,focus from jsonb_populate_recordset(null::public.bh_suppliers,payload->''suppliers'') on conflict(tenant_id,id) do nothing;
 insert into public.bh_products(tenant_id,id,position,name,unit,price,cost,supplier_id,service,stock_slot,stock_name,stock_quantity,stock_minimum)
 select tenant,id,position,name,unit,price,cost,supplier_id,service,stock_slot,stock_name,stock_quantity,stock_minimum from jsonb_populate_recordset(null::public.bh_products,payload->''products'') on conflict(tenant_id,id) do nothing;
 saved:=business_hub_private.write_records(');
 if definition=original or (length(definition)-length(original))<1500 then raise check_violation using message='Unexpected supply writer'; end if;
 execute definition;
end $$;
