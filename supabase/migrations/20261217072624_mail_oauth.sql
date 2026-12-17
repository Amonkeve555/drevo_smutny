-- Microsoft (Outlook / Microsoft 365) mailboxes sign in with OAuth: the sealed secret holds a
-- refresh token, which is longer than an app password and is rotated by Microsoft on use.
alter table business_hub_private.mail_credentials drop constraint mail_credentials_secret_check;
alter table business_hub_private.mail_credentials add constraint mail_credentials_secret_check
 check(secret ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' and length(secret)<=12000);

-- Saves a rotated secret during sync/send (owner or operator). Compare-and-swap on the previous
-- sealed value, so an older token never overwrites a newer one; nothing else changes.
create function business_hub_private.update_mail_secret(expected_tenant uuid,expected_selection integer,mailbox text,previous text,secret text) returns boolean language plpgsql security definer set search_path='' as $$
declare tenant uuid; changed integer; begin
 tenant:=business_hub_private.mail_scope(expected_tenant,expected_selection,array['owner','operator']);
 update business_hub_private.mail_credentials c set secret=update_mail_secret.secret
 where c.tenant_id=tenant and c.mailbox_id=mailbox and c.secret=previous;
 get diagnostics changed=row_count;
 return changed=1;
end $$;
create function public.update_mail_secret(expected_tenant uuid,expected_selection integer,mailbox text,previous text,secret text) returns boolean language sql security invoker set search_path='' as $$select business_hub_private.update_mail_secret($1,$2,$3,$4,$5)$$;
revoke all on function public.update_mail_secret(uuid,integer,text,text,text),business_hub_private.update_mail_secret(uuid,integer,text,text,text) from public,anon,authenticated;
grant execute on function public.update_mail_secret(uuid,integer,text,text,text),business_hub_private.update_mail_secret(uuid,integer,text,text,text) to authenticated;
notify pgrst,'reload schema';
