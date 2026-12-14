-- Multiple contact people per supplier (name, role, phone, e-mail). Fictional data only until the real-data gate.
create table public.bh_supplier_contacts (
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
 supplier_id text not null,
 id text not null check (id ~ '^[A-Za-z0-9_-]{1,120}$'),
 position integer not null check(position between 0 and 19),
 name text not null check(char_length(btrim(name)) between 1 and 200),
 role text not null default '' check(char_length(role)<=100),
 phone text not null default '' check(phone='' or phone ~ '^\+?[0-9 ()/-]{3,40}$'),
 email text not null default '' check(email='' or (char_length(email)<=320 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
 primary key(tenant_id,id), unique(tenant_id,supplier_id,position),
 foreign key(tenant_id,supplier_id) references public.bh_suppliers(tenant_id,id) on delete cascade
);
alter table public.bh_supplier_contacts enable row level security;
revoke all on public.bh_supplier_contacts from anon,authenticated;
grant select on public.bh_supplier_contacts to authenticated;
create policy members_read on public.bh_supplier_contacts for select to authenticated using (not coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false) and exists(select 1 from public.bh_memberships m where m.tenant_id=bh_supplier_contacts.tenant_id and m.user_id=(select auth.uid())));
create or replace function business_hub_private.read_supply_records(tenant uuid) returns jsonb language sql stable set search_path='' as $$
 select business_hub_private.read_records(tenant) || jsonb_build_object(
 'suppliers',coalesce((select jsonb_agg(to_jsonb(s)-'tenant_id' order by position) from public.bh_suppliers s where tenant_id=tenant),'[]'),
 'supplier_contacts',coalesce((select jsonb_agg(to_jsonb(c)-'tenant_id' order by supplier_id,position) from public.bh_supplier_contacts c where tenant_id=tenant),'[]'),
 'products',coalesce((select jsonb_agg((to_jsonb(p)-'tenant_id') || jsonb_build_object('price',price::text,'cost',cost::text,'stock_quantity',stock_quantity::text,'stock_minimum',stock_minimum::text) order by position) from public.bh_products p where tenant_id=tenant),'[]'),
 'purchases',coalesce((select jsonb_agg(to_jsonb(p)-'tenant_id'-'recorded_by' order by position) from public.bh_purchases p where tenant_id=tenant),'[]'),
 'purchase_items',coalesce((select jsonb_agg((to_jsonb(i)-'tenant_id') || jsonb_build_object('quantity',quantity::text) order by purchase_id,position) from public.bh_purchase_items i where tenant_id=tenant),'[]'));
$$;
-- Contacts are editable metadata: a payload carrying supplier_contacts replaces the tenant's contacts.
-- Payloads from older application builds (no key) keep stored contacts untouched.
do $$ declare definition text; original text; begin
 select pg_get_functiondef('business_hub_private.write_supply_records(integer,jsonb,text)'::regprocedure) into definition;
 original:=definition;
 definition:=replace(definition,
  ' if mode=''reset'' then
  delete from public.bh_purchase_items where tenant_id=tenant;',
  ' if payload ? ''supplier_contacts'' and (jsonb_typeof(payload->''supplier_contacts'') is distinct from ''array'' or jsonb_array_length(payload->''supplier_contacts'')>2000) then raise check_violation using message=''Invalid supplier contacts''; end if;
 if mode=''reset'' then
  delete from public.bh_supplier_contacts where tenant_id=tenant;
  delete from public.bh_purchase_items where tenant_id=tenant;');
 definition:=replace(definition,
  ' saved:=business_hub_private.write_records(',
  ' if payload ? ''supplier_contacts'' then
  delete from public.bh_supplier_contacts where tenant_id=tenant;
  insert into public.bh_supplier_contacts(tenant_id,supplier_id,id,position,name,role,phone,email)
  select tenant,supplier_id,id,position,name,coalesce(role,''''),coalesce(phone,''''),coalesce(email,'''') from jsonb_populate_recordset(null::public.bh_supplier_contacts,payload->''supplier_contacts'');
 end if;
 saved:=business_hub_private.write_records(');
 if (length(definition)-length(original))<500 then raise check_violation using message='Unexpected supply writer'; end if;
 execute definition;
end $$;
