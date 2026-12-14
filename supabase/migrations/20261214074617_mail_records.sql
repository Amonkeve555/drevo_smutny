-- Fictional inbox persistence only: no connector credentials, synchronization or real sends.
alter table public.bh_record_workspaces add column mail_version integer not null default 0 check(mail_version in (0,1));
-- Same practical address syntax as the installed Zod email validator; no provider/domain allowlist.
create function business_hub_private.valid_mail_address(value text) returns boolean language sql immutable set search_path='' as $fn$
 select length(value) between 3 and 320 and value ~ $pattern$^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$$pattern$;
$fn$;
revoke all on function business_hub_private.valid_mail_address(text) from public,anon,authenticated;
create table public.bh_mailboxes (
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
 id text not null check(id ~ '^[A-Za-z0-9_-]{1,100}$'), position integer not null check(position>=0),
 label text not null check(length(btrim(label)) between 1 and 200),
 address text not null check(business_hub_private.valid_mail_address(address)),
 provider text not null check(length(btrim(provider)) between 1 and 120),
 connection text not null check(connection='disconnected'),
 primary key(tenant_id,id), unique(tenant_id,position) deferrable initially deferred
);
create table public.bh_mail_messages (
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
 id text not null check(id ~ '^[A-Za-z0-9_-]{1,100}$'),
 position integer not null check(position>=0), sender text not null,
 provider text not null check(length(btrim(provider)) between 1 and 120), mailbox_id text, recipient_address text check(recipient_address is null or business_hub_private.valid_mail_address(recipient_address)),
 subject text not null, body text not null, legacy_order_flag boolean,
 extras jsonb not null check(jsonb_typeof(extras)='object' and not extras ?| array['id','from','provider','subject','body','draft','sent','order','mailboxId','recipientAddress']),
 primary key(tenant_id,id), unique(tenant_id,position) deferrable initially deferred,
 foreign key(tenant_id,mailbox_id) references public.bh_mailboxes(tenant_id,id)
);
create index bh_mail_messages_mailbox on public.bh_mail_messages(tenant_id,mailbox_id);
create table public.bh_mail_reply_drafts (
 tenant_id uuid not null, mail_id text not null, body text not null,
 simulated_approved boolean not null, approved_body text,
 primary key(tenant_id,mail_id),
 foreign key(tenant_id,mail_id) references public.bh_mail_messages(tenant_id,id) on delete cascade,
 check((simulated_approved and length(btrim(body, E' \t\n\r'))>0 and approved_body is not null and approved_body=body) or (not simulated_approved and approved_body is null))
);
-- Nullable until the tenant converts, so old deployments still work before cutover.
-- mail_id is the compatibility mirror; the new FK is mandatory for converted tenants.
alter table public.bh_quotes add column source_message_id text;
alter table public.bh_quotes add constraint bh_quotes_source_message_same check(source_message_id is null or source_message_id=mail_id);
alter table public.bh_quotes add constraint bh_quotes_source_message_fk foreign key(tenant_id,source_message_id) references public.bh_mail_messages(tenant_id,id) deferrable initially deferred;
create index bh_quotes_source_message on public.bh_quotes(tenant_id,source_message_id);
create function business_hub_private.check_quote_message() returns trigger language plpgsql set search_path='' as $$ begin
 if exists(select 1 from public.bh_quotes q join public.bh_record_workspaces w on w.tenant_id=q.tenant_id where q.tenant_id=new.tenant_id and q.id=new.id and w.mail_version=1 and q.source_message_id is null) then raise check_violation using message='Normalized source message required'; end if;
 return null;
end $$;
create constraint trigger bh_quote_message_required after insert or update on public.bh_quotes deferrable initially deferred for each row execute function business_hub_private.check_quote_message();
do $$ declare name text; begin
 foreach name in array array['bh_mailboxes','bh_mail_messages','bh_mail_reply_drafts'] loop
  execute format('alter table public.%I enable row level security',name);
  execute format('revoke all on public.%I from anon,authenticated',name);
  execute format('grant select on public.%I to authenticated',name);
  execute format('create policy members_read on public.%I for select to authenticated using (not coalesce(((select auth.jwt())->>''is_anonymous'')::boolean,false) and exists(select 1 from public.bh_memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',name,name);
 end loop;
end $$;

-- Keep older typed record contracts unchanged by the nullable FK column.
create or replace function business_hub_private.read_records(tenant uuid) returns jsonb
language sql stable set search_path = '' as $$
select jsonb_build_object(
 'remainder',s.state,
 'quotes',coalesce((select jsonb_agg(to_jsonb(q)-'tenant_id'-'source_message_id' order by q.position) from public.bh_quotes q where q.tenant_id=tenant),'[]'),
 'lines',coalesce((select jsonb_agg((to_jsonb(l)-'tenant_id') || jsonb_build_object('quantity',l.quantity::text,'cost',l.cost::text,'price',l.price::text) order by l.quote_id,l.position) from public.bh_quote_lines l where l.tenant_id=tenant),'[]'),
 'revisions',coalesce((select jsonb_agg((to_jsonb(r)-'tenant_id'-'recorded_by') || jsonb_build_object('tax_rate',r.tax_rate::text) order by r.quote_id,r.version) from public.bh_quote_revisions r where r.tenant_id=tenant),'[]'),
 'revision_lines',coalesce((select jsonb_agg((to_jsonb(l)-'tenant_id') || jsonb_build_object('quantity',l.quantity::text,'cost',l.cost::text,'price',l.price::text) order by l.quote_id,l.version,l.position) from public.bh_quote_revision_lines l where l.tenant_id=tenant),'[]'),
 'orders',coalesce((select jsonb_agg(to_jsonb(o)-'tenant_id' order by o.position) from public.bh_orders o where o.tenant_id=tenant),'[]')
) from public.bh_demo_snapshots s where s.tenant_id=tenant;
$$;

create function business_hub_private.read_mail_records(tenant uuid) returns jsonb language sql stable set search_path='' as $$
 select business_hub_private.read_delivery_records(tenant) || jsonb_build_object(
 'mailboxes',coalesce((select jsonb_agg(to_jsonb(b)-'tenant_id' order by position) from public.bh_mailboxes b where tenant_id=tenant),'[]'),
 'messages',coalesce((select jsonb_agg(to_jsonb(m)-'tenant_id' order by position) from public.bh_mail_messages m where tenant_id=tenant),'[]'),
 'reply_drafts',coalesce((select jsonb_agg(to_jsonb(d)-'tenant_id' order by mail_id) from public.bh_mail_reply_drafts d where tenant_id=tenant),'[]'));
$$;
create function business_hub_private.get_mail_workspace() returns jsonb language plpgsql security definer set search_path='' as $$
declare workspace jsonb; tenant uuid;
begin
 workspace:=business_hub_private.get_delivery_workspace(); tenant:=(workspace->>'tenantId')::uuid;
 if exists(select 1 from public.bh_record_workspaces where tenant_id=tenant and mail_version=1) then
  return (workspace-'deliveryRecords'-'supplyRecords'-'records'-'legacyState') || jsonb_build_object('mailRecords',business_hub_private.read_mail_records(tenant));
 end if;
 return workspace;
end $$;

create function business_hub_private.write_mail_records(expected_revision integer,payload jsonb,mode text) returns integer language plpgsql set search_path='' as $$
declare tenant uuid; snapshot public.bh_demo_snapshots; current_version integer; delivery integer; saved integer; core_payload jsonb;
begin
 tenant:=business_hub_private.workspace_tenant(true);
 select * into strict snapshot from public.bh_demo_snapshots where tenant_id=tenant for update;
 select mail_version,delivery_version into current_version,delivery from public.bh_record_workspaces where tenant_id=tenant;
 if mode='migrate' and current_version=1 then return snapshot.revision; end if;
 if snapshot.revision is distinct from expected_revision then return null; end if;
 if mode not in ('migrate','save','reset') or (mode<>'migrate' and current_version is distinct from 1) then raise check_violation using message='Mail migration required'; end if;
 if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>2097152
  or jsonb_typeof(payload->'remainder') is distinct from 'object' or (payload->'remainder') ?| array['mails','mailboxes']
  or jsonb_typeof(payload->'mailboxes') is distinct from 'array'
  or jsonb_typeof(payload->'messages') is distinct from 'array' or jsonb_typeof(payload->'reply_drafts') is distinct from 'array'
  then raise check_violation using message='Invalid mail payload'; end if;
 if jsonb_array_length(payload->'messages')<>jsonb_array_length(payload->'reply_drafts')
  or exists(select 1 from jsonb_populate_recordset(null::public.bh_mail_messages,payload->'messages') group by id having count(*)>1)
  or exists(select 1 from jsonb_populate_recordset(null::public.bh_mail_reply_drafts,payload->'reply_drafts') group by mail_id having count(*)>1)
  or exists(select 1 from jsonb_populate_recordset(null::public.bh_mail_messages,payload->'messages') m where not exists(select 1 from jsonb_populate_recordset(null::public.bh_mail_reply_drafts,payload->'reply_drafts') d where d.mail_id=m.id))
  then raise check_violation using message='Each message needs one distinct reply draft'; end if;
 -- A stale approved flag cannot carry over to edited content. Approval remains a simulation.
 if mode<>'reset' and exists(
  select 1 from public.bh_mail_reply_drafts old join jsonb_populate_recordset(null::public.bh_mail_reply_drafts,payload->'reply_drafts') next on next.mail_id=old.mail_id
  where old.tenant_id=tenant and old.simulated_approved and next.simulated_approved and old.body is distinct from next.body
 ) then raise check_violation using message='Edited reply requires new review'; end if;
 -- Existing lower writers validate quote sources via remainder.mails. Supply only IDs
 -- inside this transaction, then remove them before commit; message content never returns to residual JSON.
 core_payload:=jsonb_set(payload,'{remainder,mails}',coalesce((select jsonb_agg(jsonb_build_object('id',m->>'id')) from jsonb_array_elements(payload->'messages') m),'[]'::jsonb));
 update public.bh_quotes set source_message_id=null where tenant_id=tenant;
 saved:=business_hub_private.write_delivery_records(expected_revision,core_payload,
  case when delivery is distinct from 1 then 'migrate' when mode='migrate' then 'save' else mode end);
 if saved is null then raise serialization_failure using message='Workspace changed'; end if;
 delete from public.bh_mail_reply_drafts where tenant_id=tenant;
 delete from public.bh_mail_messages m where tenant_id=tenant and not exists(select 1 from jsonb_array_elements(payload->'messages') x where x->>'id'=m.id);
 insert into public.bh_mailboxes(tenant_id,id,position,label,address,provider,connection)
 select tenant,id,position,label,address,provider,connection from jsonb_populate_recordset(null::public.bh_mailboxes,payload->'mailboxes')
 on conflict(tenant_id,id) do update set position=excluded.position,label=excluded.label,address=excluded.address,provider=excluded.provider,connection=excluded.connection;
 insert into public.bh_mail_messages(tenant_id,id,position,sender,provider,mailbox_id,recipient_address,subject,body,legacy_order_flag,extras)
 select tenant,id,position,sender,provider,mailbox_id,recipient_address,subject,body,legacy_order_flag,extras from jsonb_populate_recordset(null::public.bh_mail_messages,payload->'messages')
 on conflict(tenant_id,id) do update set position=excluded.position,sender=excluded.sender,provider=excluded.provider,mailbox_id=excluded.mailbox_id,recipient_address=excluded.recipient_address,subject=excluded.subject,body=excluded.body,legacy_order_flag=excluded.legacy_order_flag,extras=excluded.extras;
 delete from public.bh_mailboxes b where tenant_id=tenant and not exists(select 1 from jsonb_array_elements(payload->'mailboxes') x where x->>'id'=b.id);
 insert into public.bh_mail_reply_drafts(tenant_id,mail_id,body,simulated_approved,approved_body)
 select tenant,mail_id,body,simulated_approved,approved_body from jsonb_populate_recordset(null::public.bh_mail_reply_drafts,payload->'reply_drafts');
 update public.bh_quotes set source_message_id=mail_id where tenant_id=tenant;
 update public.bh_demo_snapshots set state=state-'mails' where tenant_id=tenant;
 update public.bh_record_workspaces set mail_version=1 where tenant_id=tenant;
 return saved;
end $$;

-- All publicly reachable older delivery writers fail closed after mail conversion.
create function business_hub_private.write_delivery_compat(expected_revision integer,payload jsonb,mode text) returns integer language plpgsql set search_path='' as $$
declare tenant uuid;
begin
 tenant:=business_hub_private.workspace_tenant(true);
 perform 1 from public.bh_demo_snapshots where tenant_id=tenant for update;
 if exists(select 1 from public.bh_record_workspaces where tenant_id=tenant and mail_version=1) then raise check_violation using message='Mail migrated; update the application'; end if;
 return business_hub_private.write_delivery_records(expected_revision,payload,mode);
end $$;
create or replace function business_hub_private.save_delivery_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_delivery_compat(expected_revision,payload,'save') $$;
create or replace function business_hub_private.migrate_delivery_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_delivery_compat(expected_revision,payload,'migrate') $$;
create or replace function business_hub_private.reset_delivery_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_delivery_compat(expected_revision,payload,'reset') $$;
create function business_hub_private.save_mail_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_mail_records(expected_revision,payload,'save') $$;
create function business_hub_private.migrate_mail_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_mail_records(expected_revision,payload,'migrate') $$;
create function business_hub_private.reset_mail_workspace(expected_revision integer,payload jsonb) returns integer language sql security definer set search_path='' as $$ select business_hub_private.write_mail_records(expected_revision,payload,'reset') $$;
create function public.get_mail_workspace() returns jsonb language sql security invoker set search_path='' as $$ select business_hub_private.get_mail_workspace() $$;
create function public.save_mail_workspace(expected_revision integer,payload jsonb) returns integer language sql security invoker set search_path='' as $$ select business_hub_private.save_mail_workspace(expected_revision,payload) $$;
create function public.migrate_mail_workspace(expected_revision integer,payload jsonb) returns integer language sql security invoker set search_path='' as $$ select business_hub_private.migrate_mail_workspace(expected_revision,payload) $$;
create function public.reset_mail_workspace(expected_revision integer,payload jsonb) returns integer language sql security invoker set search_path='' as $$ select business_hub_private.reset_mail_workspace(expected_revision,payload) $$;
revoke all on function business_hub_private.check_quote_message(),business_hub_private.read_mail_records(uuid),business_hub_private.write_mail_records(integer,jsonb,text),business_hub_private.write_delivery_compat(integer,jsonb,text) from public,anon,authenticated;
revoke all on function public.get_mail_workspace(),business_hub_private.get_mail_workspace(),public.save_mail_workspace(integer,jsonb),business_hub_private.save_mail_workspace(integer,jsonb),public.migrate_mail_workspace(integer,jsonb),business_hub_private.migrate_mail_workspace(integer,jsonb),public.reset_mail_workspace(integer,jsonb),business_hub_private.reset_mail_workspace(integer,jsonb) from public,anon,authenticated;
grant execute on function public.get_mail_workspace(),business_hub_private.get_mail_workspace(),public.save_mail_workspace(integer,jsonb),business_hub_private.save_mail_workspace(integer,jsonb),public.migrate_mail_workspace(integer,jsonb),business_hub_private.migrate_mail_workspace(integer,jsonb),public.reset_mail_workspace(integer,jsonb),business_hub_private.reset_mail_workspace(integer,jsonb) to authenticated;
notify pgrst,'reload schema';
