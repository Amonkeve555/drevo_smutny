-- Real email (v0.13), read-first: a company connects its own existing mailbox over IMAP.
-- Connection settings live in a private table without any application grants. The password is
-- stored only as AES-256-GCM ciphertext made by the server with a key kept outside the database,
-- bound to the company and mailbox. Message content keeps using the existing inbox records.
alter table public.bh_mailboxes drop constraint bh_mailboxes_connection_check;
alter table public.bh_mailboxes add constraint bh_mailboxes_connection_check check(connection in ('disconnected','connected'));

create table business_hub_private.mail_credentials (
 tenant_id uuid not null,
 mailbox_id text not null,
 imap_host text not null check(imap_host ~ '^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$'),
 imap_port integer not null check(imap_port=993),
 username text not null check(length(username) between 1 and 320),
 secret text not null check(secret ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' and length(secret)<=4000),
 connected_by uuid not null,
 connected_at timestamptz not null default clock_timestamp(),
 last_sync_at timestamptz,
 last_error text check(last_error is null or length(last_error) between 1 and 300),
 primary key(tenant_id,mailbox_id),
 -- Removing the mailbox from the company (or resetting sample data) removes its credentials.
 foreign key(tenant_id,mailbox_id) references public.bh_mailboxes(tenant_id,id) on delete cascade
);
alter table business_hub_private.mail_credentials enable row level security;
revoke all on business_hub_private.mail_credentials from public,anon,authenticated;

create function business_hub_private.mail_scope(expected_tenant uuid,expected_selection integer,roles text[]) returns uuid language plpgsql set search_path='' as $$
declare tenant uuid; begin
 tenant:=business_hub_private.check_team_scope(expected_tenant,expected_selection);
 perform 1 from public.bh_memberships where tenant_id=tenant and user_id=business_hub_private.team_actor() and role=any(roles) for share;
 if not found then raise insufficient_privilege using message='Mailbox permission required'; end if;
 return tenant;
end $$;

-- Owner stores (or replaces) the connection after the server verified the login.
create function business_hub_private.save_mail_credential(expected_tenant uuid,expected_selection integer,mailbox text,settings jsonb) returns void language plpgsql security definer set search_path='' as $$
declare tenant uuid; begin
 tenant:=business_hub_private.mail_scope(expected_tenant,expected_selection,array['owner']);
 if jsonb_typeof(settings) is distinct from 'object' or exists(select 1 from jsonb_object_keys(settings) k where k not in ('imapHost','imapPort','username','secret')) then raise check_violation using message='Invalid mailbox settings'; end if;
 if not exists(select 1 from public.bh_mailboxes where tenant_id=tenant and id=mailbox and connection='connected') then raise check_violation using message='Mailbox is not connected'; end if;
 insert into business_hub_private.mail_credentials(tenant_id,mailbox_id,imap_host,imap_port,username,secret,connected_by)
 values(tenant,mailbox,lower(settings->>'imapHost'),(settings->>'imapPort')::integer,settings->>'username',settings->>'secret',business_hub_private.team_actor())
 on conflict(tenant_id,mailbox_id) do update set imap_host=excluded.imap_host,imap_port=excluded.imap_port,username=excluded.username,secret=excluded.secret,connected_by=excluded.connected_by,connected_at=clock_timestamp(),last_sync_at=null,last_error=null;
end $$;

-- Owners and operators may synchronize; the ciphertext is useless without the server key.
create function business_hub_private.read_mail_credentials(expected_tenant uuid,expected_selection integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; begin
 tenant:=business_hub_private.mail_scope(expected_tenant,expected_selection,array['owner','operator']);
 return coalesce((select jsonb_agg(jsonb_build_object('mailboxId',c.mailbox_id,'imapHost',c.imap_host,'imapPort',c.imap_port,'username',c.username,'secret',c.secret) order by c.mailbox_id)
  from business_hub_private.mail_credentials c join public.bh_mailboxes b on b.tenant_id=c.tenant_id and b.id=c.mailbox_id
  where c.tenant_id=tenant and b.connection='connected'),'[]');
end $$;

-- Status without secrets for every member.
create function business_hub_private.mail_connection_status(expected_tenant uuid,expected_selection integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; begin
 tenant:=business_hub_private.mail_scope(expected_tenant,expected_selection,array['owner','operator','viewer']);
 return coalesce((select jsonb_agg(jsonb_build_object('mailboxId',mailbox_id,'imapHost',imap_host,'username',username,'connectedAt',connected_at,'lastSyncAt',last_sync_at,'lastError',last_error) order by mailbox_id)
  from business_hub_private.mail_credentials where tenant_id=tenant),'[]');
end $$;

create function business_hub_private.record_mail_sync(expected_tenant uuid,expected_selection integer,results jsonb) returns void language plpgsql security definer set search_path='' as $$
declare tenant uuid; item jsonb; begin
 tenant:=business_hub_private.mail_scope(expected_tenant,expected_selection,array['owner','operator']);
 if jsonb_typeof(results) is distinct from 'array' or jsonb_array_length(results)>20 then raise check_violation using message='Invalid sync results'; end if;
 for item in select * from jsonb_array_elements(results) loop
  update business_hub_private.mail_credentials set last_sync_at=clock_timestamp(),last_error=nullif(left(coalesce(item->>'error',''),300),'')
  where tenant_id=tenant and mailbox_id=item->>'mailboxId';
 end loop;
end $$;

create function business_hub_private.delete_mail_credential(expected_tenant uuid,expected_selection integer,mailbox text) returns void language plpgsql security definer set search_path='' as $$
declare tenant uuid; begin
 tenant:=business_hub_private.mail_scope(expected_tenant,expected_selection,array['owner']);
 delete from business_hub_private.mail_credentials where tenant_id=tenant and mailbox_id=mailbox;
end $$;

create function public.save_mail_credential(expected_tenant uuid,expected_selection integer,mailbox text,settings jsonb) returns void language sql security invoker set search_path='' as $$select business_hub_private.save_mail_credential($1,$2,$3,$4)$$;
create function public.read_mail_credentials(expected_tenant uuid,expected_selection integer) returns jsonb language sql security invoker set search_path='' as $$select business_hub_private.read_mail_credentials($1,$2)$$;
create function public.mail_connection_status(expected_tenant uuid,expected_selection integer) returns jsonb language sql security invoker set search_path='' as $$select business_hub_private.mail_connection_status($1,$2)$$;
create function public.record_mail_sync(expected_tenant uuid,expected_selection integer,results jsonb) returns void language sql security invoker set search_path='' as $$select business_hub_private.record_mail_sync($1,$2,$3)$$;
create function public.delete_mail_credential(expected_tenant uuid,expected_selection integer,mailbox text) returns void language sql security invoker set search_path='' as $$select business_hub_private.delete_mail_credential($1,$2,$3)$$;

revoke all on function business_hub_private.mail_scope(uuid,integer,text[]) from public,anon,authenticated;
revoke all on function
 public.save_mail_credential(uuid,integer,text,jsonb),business_hub_private.save_mail_credential(uuid,integer,text,jsonb),
 public.read_mail_credentials(uuid,integer),business_hub_private.read_mail_credentials(uuid,integer),
 public.mail_connection_status(uuid,integer),business_hub_private.mail_connection_status(uuid,integer),
 public.record_mail_sync(uuid,integer,jsonb),business_hub_private.record_mail_sync(uuid,integer,jsonb),
 public.delete_mail_credential(uuid,integer,text),business_hub_private.delete_mail_credential(uuid,integer,text)
 from public,anon,authenticated;
grant execute on function
 public.save_mail_credential(uuid,integer,text,jsonb),business_hub_private.save_mail_credential(uuid,integer,text,jsonb),
 public.read_mail_credentials(uuid,integer),business_hub_private.read_mail_credentials(uuid,integer),
 public.mail_connection_status(uuid,integer),business_hub_private.mail_connection_status(uuid,integer),
 public.record_mail_sync(uuid,integer,jsonb),business_hub_private.record_mail_sync(uuid,integer,jsonb),
 public.delete_mail_credential(uuid,integer,text),business_hub_private.delete_mail_credential(uuid,integer,text)
 to authenticated;
notify pgrst,'reload schema';
