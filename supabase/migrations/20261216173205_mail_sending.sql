-- Real email (v0.13), sending: replies go out over the company's own SMTP server only after a
-- person reviewed the exact recipient, subject and text. Every send is recorded first, so a
-- reply is never sent twice and an unconfirmed outcome must be resolved by a person.
alter table business_hub_private.mail_credentials
 add column smtp_host text check(smtp_host ~ '^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$'),
 add column smtp_port integer check(smtp_port in (465,587)),
 add constraint mail_credentials_smtp_pair check((smtp_host is null)=(smtp_port is null));

create table business_hub_private.mail_sends (
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
 id bigint generated always as identity,
 mail_id text not null check(mail_id ~ '^[A-Za-z0-9_-]{1,100}$'),
 mailbox_id text not null,
 payload_hash text not null check(payload_hash ~ '^[0-9a-f]{64}$'),
 recipient text not null check(business_hub_private.valid_mail_address(recipient)),
 subject text not null check(length(subject)<=400),
 status text not null check(status in ('sending','sent','failed','uncertain')),
 actor_id uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 completed_at timestamptz,
 resolved_by uuid,
 provider_message_id text check(provider_message_id is null or length(provider_message_id)<=300),
 error text check(error is null or length(error)<=300),
 primary key(tenant_id,id)
);
-- One reply per message: at most one send that went (or may have gone) out.
create unique index mail_sends_one_active on business_hub_private.mail_sends(tenant_id,mail_id) where status in ('sending','sent','uncertain');
create index mail_sends_tenant_time on business_hub_private.mail_sends(tenant_id,created_at);
alter table business_hub_private.mail_sends enable row level security;
revoke all on business_hub_private.mail_sends from public,anon,authenticated;

create or replace function business_hub_private.save_mail_credential(expected_tenant uuid,expected_selection integer,mailbox text,settings jsonb) returns void language plpgsql security definer set search_path='' as $$
declare tenant uuid; begin
 tenant:=business_hub_private.mail_scope(expected_tenant,expected_selection,array['owner']);
 if jsonb_typeof(settings) is distinct from 'object' or exists(select 1 from jsonb_object_keys(settings) k where k not in ('imapHost','imapPort','smtpHost','smtpPort','username','secret')) then raise check_violation using message='Invalid mailbox settings'; end if;
 if not exists(select 1 from public.bh_mailboxes where tenant_id=tenant and id=mailbox and connection='connected') then raise check_violation using message='Mailbox is not connected'; end if;
 insert into business_hub_private.mail_credentials(tenant_id,mailbox_id,imap_host,imap_port,smtp_host,smtp_port,username,secret,connected_by)
 values(tenant,mailbox,lower(settings->>'imapHost'),(settings->>'imapPort')::integer,lower(settings->>'smtpHost'),(settings->>'smtpPort')::integer,settings->>'username',settings->>'secret',business_hub_private.team_actor())
 on conflict(tenant_id,mailbox_id) do update set imap_host=excluded.imap_host,imap_port=excluded.imap_port,smtp_host=excluded.smtp_host,smtp_port=excluded.smtp_port,username=excluded.username,secret=excluded.secret,connected_by=excluded.connected_by,connected_at=clock_timestamp(),last_sync_at=null,last_error=null;
end $$;

create or replace function business_hub_private.read_mail_credentials(expected_tenant uuid,expected_selection integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; begin
 tenant:=business_hub_private.mail_scope(expected_tenant,expected_selection,array['owner','operator']);
 return coalesce((select jsonb_agg(jsonb_build_object('mailboxId',c.mailbox_id,'imapHost',c.imap_host,'imapPort',c.imap_port,'smtpHost',c.smtp_host,'smtpPort',c.smtp_port,'username',c.username,'secret',c.secret) order by c.mailbox_id)
  from business_hub_private.mail_credentials c join public.bh_mailboxes b on b.tenant_id=c.tenant_id and b.id=c.mailbox_id
  where c.tenant_id=tenant and b.connection='connected'),'[]');
end $$;

create or replace function business_hub_private.mail_connection_status(expected_tenant uuid,expected_selection integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; begin
 tenant:=business_hub_private.mail_scope(expected_tenant,expected_selection,array['owner','operator','viewer']);
 return coalesce((select jsonb_agg(jsonb_build_object('mailboxId',mailbox_id,'imapHost',imap_host,'smtpHost',smtp_host,'username',username,'connectedAt',connected_at,'lastSyncAt',last_sync_at,'lastError',last_error) order by mailbox_id)
  from business_hub_private.mail_credentials where tenant_id=tenant),'[]');
end $$;

-- Reserve the send before talking to the server. Fixed safety cap: 100 sends per company per day.
create function business_hub_private.begin_mail_send(expected_tenant uuid,expected_selection integer,mail text,mailbox text,payload_hash text,recipient text,subject text) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; actor uuid:=business_hub_private.team_actor(); existing business_hub_private.mail_sends; new_id bigint; begin
 tenant:=business_hub_private.mail_scope(expected_tenant,expected_selection,array['owner','operator']);
 perform pg_advisory_xact_lock(hashtextextended('bh_mail_send:'||tenant::text,0));
 if not exists(select 1 from business_hub_private.mail_credentials c join public.bh_mailboxes b on b.tenant_id=c.tenant_id and b.id=c.mailbox_id where c.tenant_id=tenant and c.mailbox_id=mailbox and b.connection='connected' and c.smtp_host is not null) then raise check_violation using message='Mailbox cannot send'; end if;
 if not exists(select 1 from public.bh_mail_messages where tenant_id=tenant and id=mail and mailbox_id=mailbox) then raise check_violation using message='Message not in mailbox'; end if;
 select * into existing from business_hub_private.mail_sends s where s.tenant_id=tenant and s.mail_id=mail and s.status in ('sending','sent','uncertain') for update;
 if found then
  -- A claim nobody completed within two minutes may or may not have been delivered.
  if existing.status='sending' and existing.created_at<clock_timestamp()-interval '2 minutes' then
   update business_hub_private.mail_sends set status='uncertain',completed_at=clock_timestamp() where tenant_id=tenant and id=existing.id;
   existing.status:='uncertain';
  end if;
  return jsonb_build_object('status',existing.status,'id',existing.id,'sameContent',existing.payload_hash=$5);
 end if;
 if (select count(*) from business_hub_private.mail_sends s where s.tenant_id=tenant and s.created_at>clock_timestamp()-interval '1 day')>=100 then
  return jsonb_build_object('status','limit');
 end if;
 insert into business_hub_private.mail_sends(tenant_id,mail_id,mailbox_id,payload_hash,recipient,subject,status,actor_id)
 values(tenant,mail,mailbox,$5,$6,$7,'sending',actor) returning id into new_id;
 return jsonb_build_object('status','new','id',new_id);
end $$;

create function business_hub_private.complete_mail_send(expected_tenant uuid,expected_selection integer,send_id bigint,outcome text,provider_message_id text,error text) returns void language plpgsql security definer set search_path='' as $$
declare tenant uuid; begin
 tenant:=business_hub_private.mail_scope(expected_tenant,expected_selection,array['owner','operator']);
 if outcome not in ('sent','failed','uncertain') then raise check_violation using message='Invalid outcome'; end if;
 update business_hub_private.mail_sends s set status=outcome,completed_at=clock_timestamp(),provider_message_id=left($5,300),error=left($6,300)
 where s.tenant_id=tenant and s.id=send_id and s.status='sending' and s.actor_id=business_hub_private.team_actor();
 if not found then raise check_violation using message='Send is not pending'; end if;
end $$;

-- After checking the Sent folder, an owner records what actually happened.
create function business_hub_private.resolve_mail_send(expected_tenant uuid,expected_selection integer,mail text,outcome text) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; sent_row business_hub_private.mail_sends; begin
 tenant:=business_hub_private.mail_scope(expected_tenant,expected_selection,array['owner']);
 if outcome not in ('sent','failed') then raise check_violation using message='Invalid outcome'; end if;
 select * into sent_row from business_hub_private.mail_sends s where s.tenant_id=tenant and s.mail_id=mail and (s.status='uncertain' or (s.status='sending' and s.created_at<clock_timestamp()-interval '2 minutes')) for update;
 if not found then raise check_violation using message='Nothing to resolve'; end if;
 update business_hub_private.mail_sends s set status=outcome,completed_at=clock_timestamp(),resolved_by=business_hub_private.team_actor() where s.tenant_id=tenant and s.id=sent_row.id;
 return jsonb_build_object('status',outcome,'payloadHash',sent_row.payload_hash);
end $$;

create function business_hub_private.list_mail_sends(expected_tenant uuid,expected_selection integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; begin
 tenant:=business_hub_private.mail_scope(expected_tenant,expected_selection,array['owner','operator','viewer']);
 return coalesce((select jsonb_agg(jsonb_build_object('mailId',s.mail_id,'status',s.status,'recipient',s.recipient,'createdAt',s.created_at,'completedAt',s.completed_at,'error',s.error) order by s.id desc)
  from (select * from business_hub_private.mail_sends where tenant_id=tenant order by id desc limit 200) s),'[]');
end $$;

create function public.begin_mail_send(expected_tenant uuid,expected_selection integer,mail text,mailbox text,payload_hash text,recipient text,subject text) returns jsonb language sql security invoker set search_path='' as $$select business_hub_private.begin_mail_send($1,$2,$3,$4,$5,$6,$7)$$;
create function public.complete_mail_send(expected_tenant uuid,expected_selection integer,send_id bigint,outcome text,provider_message_id text,error text) returns void language sql security invoker set search_path='' as $$select business_hub_private.complete_mail_send($1,$2,$3,$4,$5,$6)$$;
create function public.resolve_mail_send(expected_tenant uuid,expected_selection integer,mail text,outcome text) returns jsonb language sql security invoker set search_path='' as $$select business_hub_private.resolve_mail_send($1,$2,$3,$4)$$;
create function public.list_mail_sends(expected_tenant uuid,expected_selection integer) returns jsonb language sql security invoker set search_path='' as $$select business_hub_private.list_mail_sends($1,$2)$$;

revoke all on function
 public.begin_mail_send(uuid,integer,text,text,text,text,text),business_hub_private.begin_mail_send(uuid,integer,text,text,text,text,text),
 public.complete_mail_send(uuid,integer,bigint,text,text,text),business_hub_private.complete_mail_send(uuid,integer,bigint,text,text,text),
 public.resolve_mail_send(uuid,integer,text,text),business_hub_private.resolve_mail_send(uuid,integer,text,text),
 public.list_mail_sends(uuid,integer),business_hub_private.list_mail_sends(uuid,integer)
 from public,anon,authenticated;
grant execute on function
 public.begin_mail_send(uuid,integer,text,text,text,text,text),business_hub_private.begin_mail_send(uuid,integer,text,text,text,text,text),
 public.complete_mail_send(uuid,integer,bigint,text,text,text),business_hub_private.complete_mail_send(uuid,integer,bigint,text,text,text),
 public.resolve_mail_send(uuid,integer,text,text),business_hub_private.resolve_mail_send(uuid,integer,text,text),
 public.list_mail_sends(uuid,integer),business_hub_private.list_mail_sends(uuid,integer)
 to authenticated;
notify pgrst,'reload schema';
