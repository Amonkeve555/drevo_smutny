-- Suppliers and goods become editable and deletable. Integrity comes from tenant keys, FKs,
-- immutable approved purchases, the supply link check and the fixed quotation catalog rules below.
alter table public.bh_products drop constraint bh_products_tenant_id_stock_slot_key;
alter table public.bh_products add constraint bh_products_tenant_id_stock_slot_key unique(tenant_id,stock_slot) deferrable initially deferred;
do $$ declare definition text; original text; head integer; tail integer; tail_marker text:='then raise check_violation using message=''Catalog metadata is read-only''; end if;'; begin
 select pg_get_functiondef('business_hub_private.write_supply_records(integer,jsonb,text)'::regprocedure) into definition;
 original:=definition;
 head:=position(' -- Directory/catalog metadata is read-only in this slice.' in definition);
 tail:=position(tail_marker in definition);
 if head=0 or tail<head then raise check_violation using message='Unexpected supply writer'; end if;
 definition:=overlay(definition placing
 ' -- Directory/catalog rows are editable. Quotation lines use the fixed fixture catalog, so those
 -- items cannot disappear or change name, unit or service flag; every other item is a stocked good.
 if jsonb_array_length(payload->''suppliers'')>200 or jsonb_array_length(payload->''products'')>500
 or exists(select 1 from jsonb_populate_recordset(null::public.bh_suppliers,payload->''suppliers'') x
  where char_length(btrim(x.name)) not between 1 and 200 or char_length(x.description)>1000 or char_length(x.focus)>200)
 or exists(select 1 from public.bh_products p where p.tenant_id=tenant and p.id in (''larch-decking'',''kvh-120-160'',''osb-18'',''spruce-panelling'',''screw-pack'',''delivery'')
  and not exists(select 1 from jsonb_populate_recordset(null::public.bh_products,payload->''products'') x where x.id=p.id and x.name=p.name and x.unit=p.unit and x.service=p.service
   and (x.stock_slot is null)=(p.stock_slot is null)))
 or exists(select 1 from jsonb_populate_recordset(null::public.bh_products,payload->''products'') x
  where x.id not in (''larch-decking'',''kvh-120-160'',''osb-18'',''spruce-panelling'',''screw-pack'',''delivery'')
  and (char_length(btrim(x.name)) not between 1 and 200 or x.unit not in (''ks'',''m'',''m²'',''m³'',''bal'',''kg'') or x.service or x.stock_slot is null or x.stock_name is distinct from x.name))
 '||tail_marker
 from head for tail+length(tail_marker)-head);
 definition:=replace(definition,'message=''Catalog metadata is read-only''','message=''Invalid catalog change''');
 -- Apply edits to existing rows.
 definition:=replace(definition,
  'update public.bh_products p set position=x.position,stock_name=x.stock_name,stock_quantity=x.stock_quantity,stock_minimum=x.stock_minimum',
  'update public.bh_suppliers s set position=x.position,name=x.name,description=x.description,focus=x.focus
 from jsonb_populate_recordset(null::public.bh_suppliers,payload->''suppliers'') x where s.tenant_id=tenant and s.id=x.id;
 update public.bh_products p set position=x.position,name=x.name,unit=x.unit,price=x.price,cost=x.cost,supplier_id=x.supplier_id,stock_slot=x.stock_slot,stock_name=x.stock_name,stock_quantity=x.stock_quantity,stock_minimum=x.stock_minimum');
 -- Remove deleted entries once purchases point at their new targets; FKs reject anything still referenced.
 definition:=replace(definition,
  ' insert into public.bh_purchase_items(tenant_id,purchase_id,id,position,',
  ' delete from public.bh_products p where p.tenant_id=tenant and not exists(select 1 from jsonb_array_elements(payload->''products'') x where x->>''id''=p.id);
 delete from public.bh_suppliers s where s.tenant_id=tenant and not exists(select 1 from jsonb_array_elements(payload->''suppliers'') x where x->>''id''=s.id);
 insert into public.bh_purchase_items(tenant_id,purchase_id,id,position,');
 if definition=original or position('update public.bh_suppliers s set' in definition)=0 or position('delete from public.bh_suppliers s where s.tenant_id=tenant and not exists' in definition)=0
 then raise check_violation using message='Unexpected supply writer'; end if;
 execute definition;
end $$;
