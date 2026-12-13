-- Fictional demo persistence only. Snapshot format is temporary bridge debt, not the production domain schema.
create table public.bh_tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Ukázková firma',
  created_by uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.bh_memberships (
  tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','operator','viewer')),
  primary key (tenant_id, user_id)
);
create index bh_memberships_user on public.bh_memberships(user_id, tenant_id);
create table public.bh_demo_snapshots (
  tenant_id uuid primary key references public.bh_tenants(id) on delete cascade,
  state jsonb not null check (jsonb_typeof(state) = 'object' and octet_length(state::text) <= 512000),
  revision integer not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid not null references auth.users(id)
);
alter table public.bh_tenants enable row level security;
alter table public.bh_memberships enable row level security;
alter table public.bh_demo_snapshots enable row level security;
revoke all on public.bh_tenants, public.bh_memberships, public.bh_demo_snapshots from anon, authenticated;
grant select on public.bh_tenants, public.bh_memberships, public.bh_demo_snapshots to authenticated;
create policy memberships_self on public.bh_memberships for select to authenticated using (user_id = (select auth.uid()));
create policy tenants_members on public.bh_tenants for select to authenticated using (exists (select 1 from public.bh_memberships m where m.tenant_id = id and m.user_id = (select auth.uid())));
create policy snapshots_members on public.bh_demo_snapshots for select to authenticated using (exists (select 1 from public.bh_memberships m where m.tenant_id = bh_demo_snapshots.tenant_id and m.user_id = (select auth.uid())));

-- Idempotent first-login provisioning. Existing memberships are never recreated after revocation.
create function public.get_demo_workspace() returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); tenant uuid; inserted_tenant uuid; result jsonb;
begin
  if actor is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise insufficient_privilege using message = 'Authentication required'; end if;
  insert into public.bh_tenants(created_by) values (actor) on conflict (created_by) do nothing returning id into inserted_tenant;
  if inserted_tenant is not null then
    tenant := inserted_tenant;
    insert into public.bh_memberships(tenant_id,user_id,role) values (tenant,actor,'owner');
    insert into public.bh_demo_snapshots(tenant_id,state,updated_by) values (tenant,'{"mails": [{"from": "Petr Novák", "provider": "Gmail", "subject": "Poptávka – terasová prkna", "body": "Dobrý den, potřebuji terasová prkna na terasu 5 × 4 m. Můžete připravit nabídku včetně dopravy do Brna?", "draft": "Dobrý den, pane Nováku, děkujeme za poptávku. Prosíme o upřesnění druhu dřeva a rozměrů prken. Poté připravíme nabídku včetně dopravy.", "id": "demo-mail-1"}, {"from": "Stavby Morava s.r.o.", "provider": "Outlook", "subject": "Atypické KVH hranoly", "body": "Potřebujeme 20 kusů KVH hranolů 120 × 160 mm, délka 6 m.", "draft": "Dobrý den, dostupnost atypických hranolů ověříme u dodavatele a následně vám zašleme nabídku.", "id": "demo-mail-2"}, {"from": "Jan Dvořák", "provider": "Seznam", "subject": "Termín rozvozu", "body": "Kdy můžete doručit objednávku do Pozořic?", "draft": "Dobrý den, ověříme nejbližší volný termín rozvozu a budeme vás informovat.", "id": "demo-mail-3"}], "orders": [{"name": "Terasová prkna", "customer": "Petr Novák", "place": "Brno", "status": "Připraveno"}, {"name": "KVH hranoly", "customer": "Stavby Morava", "place": "Šlapanice", "status": "Čeká na sklad"}, {"name": "OSB desky", "customer": "Jan Dvořák", "place": "Pozořice", "status": "Připraveno"}], "stock": [{"name": "Terasové prkno modřín", "qty": 12, "min": 60, "unit": "m²"}, {"name": "KVH 120 × 160", "qty": 8, "min": 30, "unit": "ks"}, {"name": "OSB 18 mm", "qty": 145, "min": 50, "unit": "ks"}, {"name": "Smrkové palubky", "qty": 95, "min": 40, "unit": "m²"}], "purchases": [], "km": 42, "route": [0, 2], "chat": [], "quotes": []}'::jsonb,actor);
  else
    select id into tenant from public.bh_tenants where created_by = actor;
  end if;
  if not exists (select 1 from public.bh_memberships where tenant_id=tenant and user_id=actor) then raise insufficient_privilege using message='Membership required'; end if;
  select jsonb_build_object('tenantId',tenant,'revision',revision,'state',state) into result from public.bh_demo_snapshots where tenant_id=tenant;
  return result;
end $$;

-- Compare-and-swap is atomic. No client-supplied tenant ID, role or owner is trusted.
create function public.save_demo_workspace(expected_revision integer, next_state jsonb) returns integer language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); tenant uuid; saved_revision integer;
begin
  if actor is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise insufficient_privilege using message='Authentication required'; end if;
  select t.id into tenant from public.bh_tenants t join public.bh_memberships m on m.tenant_id=t.id where t.created_by=actor and m.user_id=actor and m.role in ('owner','operator') for share of m;
  if tenant is null then raise insufficient_privilege using message='Write membership required'; end if;
  if jsonb_typeof(next_state) is distinct from 'object' or octet_length(next_state::text)>512000 then raise check_violation using message='Invalid demo snapshot'; end if;
  update public.bh_demo_snapshots set state=next_state, revision=revision+1, updated_at=now(), updated_by=actor where tenant_id=tenant and revision=expected_revision returning revision into saved_revision;
  return saved_revision;
end $$;
revoke all on function public.get_demo_workspace() from public, anon;
revoke all on function public.save_demo_workspace(integer,jsonb) from public, anon;
grant execute on function public.get_demo_workspace() to authenticated;
grant execute on function public.save_demo_workspace(integer,jsonb) to authenticated;
