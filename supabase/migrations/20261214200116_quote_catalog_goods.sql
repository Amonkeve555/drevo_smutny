-- Quote lines may use any good of the tenant's catalog, not only the six seeded fixture items.
-- The line unit must equal the product unit: a composite FK enforces it and also stops a unit
-- change of goods that any quote line or approved revision still uses.
alter table public.bh_quote_lines drop constraint bh_quote_lines_product_id_check, drop constraint bh_quote_lines_check;
alter table public.bh_quote_revision_lines drop constraint bh_quote_revision_lines_product_id_check, drop constraint bh_quote_revision_lines_check;
alter table public.bh_quote_lines add constraint bh_quote_lines_unit_check check (unit in ('ks','m','m²','m³','bal','kg','km'));
alter table public.bh_quote_revision_lines add constraint bh_quote_revision_lines_unit_check check (unit in ('ks','m','m²','m³','bal','kg','km'));
alter table public.bh_products add constraint bh_products_tenant_id_id_unit_key unique(tenant_id,id,unit);
alter table public.bh_quote_lines add constraint bh_quote_lines_product_unit_fk foreign key(tenant_id,product_id,unit) references public.bh_products(tenant_id,id,unit) deferrable initially deferred;
alter table public.bh_quote_revision_lines add constraint bh_quote_revision_lines_product_unit_fk foreign key(tenant_id,product_id,unit) references public.bh_products(tenant_id,id,unit) deferrable initially deferred;
-- Approved revisions render the live product name, so goods they use keep their name.
do $$ declare definition text; original text; marker text:=' then raise check_violation using message=''Invalid catalog change''; end if;'; begin
 select pg_get_functiondef('business_hub_private.write_supply_records(integer,jsonb,text)'::regprocedure) into definition;
 original:=definition;
 if position(marker in definition)=0 then raise check_violation using message='Unexpected supply writer'; end if;
 definition:=replace(definition,marker,
 '
 or (mode<>''reset'' and exists(select 1 from public.bh_products p join jsonb_populate_recordset(null::public.bh_products,payload->''products'') x on x.id=p.id
  where p.tenant_id=tenant and x.name is distinct from p.name
  and exists(select 1 from public.bh_quote_revision_lines l where l.tenant_id=tenant and l.product_id=p.id)))
'||marker);
 if definition=original then raise check_violation using message='Unexpected supply writer'; end if;
 execute definition;
end $$;
