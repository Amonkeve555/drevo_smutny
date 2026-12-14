-- Private company documents and order attachments. Content lives only in a private table that application
-- roles cannot read directly; every read/write goes through scoped definer RPCs that recheck selection and role.
-- Uploaded bytes are untrusted: type is allowlisted and checked against magic bytes, downloads are attachment-only.
create function business_hub_private.valid_document_name(value text) returns boolean language sql immutable set search_path='' as $$
 select coalesce(value=normalize(value,NFC) and char_length(value) between 1 and 160 and value=btrim(value)
  and value !~ '[\x01-\x1f\x7f/\\:*?"<>|]' and value !~ '^\.' and value ~ '\.[A-Za-z0-9]{1,8}$',false);
$$;
create function business_hub_private.document_extension_matches(file_name text,media_type text) returns boolean language sql immutable set search_path='' as $$
 select coalesce(case media_type
  when 'application/pdf' then lower(file_name) ~ '\.pdf$'
  when 'image/png' then lower(file_name) ~ '\.png$'
  when 'image/jpeg' then lower(file_name) ~ '\.(jpg|jpeg)$'
  when 'text/plain' then lower(file_name) ~ '\.txt$'
  when 'text/csv' then lower(file_name) ~ '\.csv$'
  when 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' then lower(file_name) ~ '\.docx$'
  when 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' then lower(file_name) ~ '\.xlsx$'
  else false end,false);
$$;
create function business_hub_private.document_content_matches(content bytea,media_type text) returns boolean language plpgsql immutable set search_path='' as $$
begin
 if media_type='application/pdf' then return substring(content from 1 for 5)='\x255044462d'::bytea; end if;
 if media_type='image/png' then return substring(content from 1 for 8)='\x89504e470d0a1a0a'::bytea; end if;
 if media_type='image/jpeg' then return substring(content from 1 for 3)='\xffd8ff'::bytea; end if;
 if media_type in ('application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') then return substring(content from 1 for 4)='\x504b0304'::bytea; end if;
 if media_type in ('text/plain','text/csv') then
  if position('\x00'::bytea in content)>0 then return false; end if;
  perform convert_from(content,'UTF8'); return true;
 end if;
 return false;
exception when others then return false;
end $$;

create table public.bh_documents (
 tenant_id uuid not null references public.bh_tenants(id) on delete cascade,
 id uuid not null,
 file_name text not null check(business_hub_private.valid_document_name(file_name)),
 media_type text not null check(business_hub_private.document_extension_matches(file_name,media_type)),
 size_bytes integer not null check(size_bytes between 1 and 3145728),
 sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 visibility text not null check(visibility in ('members','owners')),
 order_id text,
 revision integer not null default 1 check(revision between 1 and 1000),
 uploaded_by uuid not null, uploaded_at timestamptz not null default clock_timestamp(),
 deleted_by uuid, deleted_at timestamptz,
 primary key(tenant_id,id),
 -- Fictional reset/removal of an order keeps the document and only drops the link.
 foreign key(tenant_id,order_id) references public.bh_orders(tenant_id,id) on delete set null (order_id),
 check((deleted_at is null)=(deleted_by is null)),
 check(deleted_at is null or order_id is null)
);
create table public.bh_document_contents (
 tenant_id uuid not null, document_id uuid not null, content bytea not null check(octet_length(content) between 1 and 3145728),
 primary key(tenant_id,document_id),
 foreign key(tenant_id,document_id) references public.bh_documents(tenant_id,id) on delete cascade
);
create table public.bh_document_events (
 tenant_id uuid not null, id bigint generated always as identity, document_id uuid not null,
 actor_id uuid not null, kind text not null check(kind in ('uploaded','updated','downloaded','deleted')),
 recorded_at timestamptz not null default clock_timestamp(), primary key(tenant_id,id),
 foreign key(tenant_id,document_id) references public.bh_documents(tenant_id,id) on delete cascade
);
create index bh_documents_listing on public.bh_documents(tenant_id,uploaded_at desc,id desc) where deleted_at is null;
create index bh_documents_order on public.bh_documents(tenant_id,order_id) where order_id is not null;
create index bh_document_events_document on public.bh_document_events(tenant_id,document_id);

alter table public.bh_documents enable row level security;
alter table public.bh_document_contents enable row level security;
alter table public.bh_document_events enable row level security;
revoke all on public.bh_documents,public.bh_document_contents,public.bh_document_events from anon,authenticated;
grant select on public.bh_documents,public.bh_document_events to authenticated;
-- Owner-only documents are invisible to operators/viewers even through direct table reads.
create policy members_read on public.bh_documents for select to authenticated using(not coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false) and deleted_at is null and exists(select 1 from public.bh_memberships m where m.tenant_id=bh_documents.tenant_id and m.user_id=(select auth.uid()) and (bh_documents.visibility='members' or m.role='owner')));
create policy owners_read on public.bh_document_events for select to authenticated using(not coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false) and exists(select 1 from public.bh_memberships m where m.tenant_id=bh_document_events.tenant_id and m.user_id=(select auth.uid()) and m.role='owner'));

create function business_hub_private.document_role(tenant uuid) returns text language sql stable set search_path='' as $$
 select role from public.bh_memberships where tenant_id=tenant and user_id=auth.uid();
$$;
create function business_hub_private.read_document(tenant uuid,document uuid,role text) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',d.id,'fileName',d.file_name,'mediaType',d.media_type,'size',d.size_bytes,'sha256',d.sha256,'visibility',d.visibility,
  'orderId',d.order_id,'revision',d.revision,'uploadedAt',d.uploaded_at,'uploadedByMe',d.uploaded_by=auth.uid(),
  'canManage',coalesce(role='owner' or (role='operator' and d.uploaded_by=auth.uid() and d.visibility='members'),false))
 from public.bh_documents d where d.tenant_id=tenant and d.id=document and d.deleted_at is null and (d.visibility='members' or role='owner');
$$;
create function business_hub_private.list_documents(expected_tenant uuid,expected_selection integer,order_filter text,before_id uuid,page_size integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; role text; cursor_row public.bh_documents; ids uuid[]; items jsonb; activity jsonb:='[]'; used bigint; begin
 tenant:=business_hub_private.check_team_scope($1,$2);role:=business_hub_private.document_role(tenant);
 if page_size is null or page_size not between 1 and 50 then raise check_violation using message='Invalid page';end if;
 if order_filter is not null and order_filter !~ '^[A-Za-z0-9_-]{1,120}$' then raise check_violation using message='Invalid order';end if;
 if before_id is not null then
  select * into cursor_row from public.bh_documents where tenant_id=tenant and id=before_id and deleted_at is null and (visibility='members' or role='owner');
  if not found then raise check_violation using message='Invalid cursor';end if;
 end if;
 select array_agg(id order by uploaded_at desc,id desc) into ids from (select id,uploaded_at from public.bh_documents
  where tenant_id=tenant and deleted_at is null and (visibility='members' or role='owner') and (order_filter is null or order_id=order_filter)
  and (before_id is null or (uploaded_at,id)<(cursor_row.uploaded_at,cursor_row.id)) order by uploaded_at desc,id desc limit page_size+1) p;
 select coalesce(jsonb_agg(business_hub_private.read_document(tenant,i,role) order by o),'[]') into items from unnest(coalesce(ids[1:page_size],'{}')) with ordinality as x(i,o);
 select coalesce(sum(size_bytes),0) into used from public.bh_documents where tenant_id=tenant and deleted_at is null;
 if role='owner' then
  select coalesce(jsonb_agg(jsonb_build_object('id',e.id::text,'documentId',e.document_id,'fileName',d.file_name,'kind',e.kind,'actorEmail',u.email,'recordedAt',e.recorded_at) order by e.id desc),'[]') into activity
  from (select * from public.bh_document_events where tenant_id=tenant order by id desc limit 20) e join public.bh_documents d on (d.tenant_id,d.id)=(e.tenant_id,e.document_id) left join auth.users u on u.id=e.actor_id;
 end if;
 return jsonb_build_object('items',items,'nextBeforeId',case when cardinality(ids)>page_size then ids[page_size] else null end,
  'role',role,'usedBytes',used,'quotaBytes',52428800,'activity',activity);
end $$;
create function business_hub_private.download_document(expected_tenant uuid,expected_selection integer,document uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; role text; meta jsonb; body bytea; begin
 tenant:=business_hub_private.check_team_scope($1,$2);role:=business_hub_private.document_role(tenant);
 meta:=business_hub_private.read_document(tenant,document,role);
 if meta is null then raise insufficient_privilege using message='Document unavailable';end if;
 select content into strict body from public.bh_document_contents where tenant_id=tenant and document_id=document;
 insert into public.bh_document_events(tenant_id,document_id,actor_id,kind) values(tenant,document,business_hub_private.team_actor(),'downloaded');
 return meta||jsonb_build_object('content',translate(encode(body,'base64'),E'\n',''));
end $$;
create function business_hub_private.mutate_document(expected_tenant uuid,expected_selection integer,command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare tenant uuid; actor uuid:=business_hub_private.team_actor(); role text; kind text:=command->>'kind'; document uuid; d public.bh_documents; body bytea; allowed text[]; used bigint; changed boolean; begin
 tenant:=business_hub_private.check_team_scope($1,$2);
 perform 1 from public.bh_memberships where tenant_id=tenant and user_id=actor for share;
 role:=business_hub_private.document_role(tenant);
 if coalesce(role,'') not in ('owner','operator') then raise insufficient_privilege using message='Write role required';end if;
 if jsonb_typeof(command) is distinct from 'object' then raise check_violation using message='Invalid command';end if;
 allowed:=case kind when 'upload' then array['kind','id','fileName','mediaType','visibility','orderId','content']
  when 'update' then array['kind','id','expectedRevision','visibility','orderId'] when 'delete' then array['kind','id','expectedRevision','confirmed'] else null end;
 if allowed is null or command-allowed<>'{}'::jsonb or jsonb_typeof(command->'id') is distinct from 'string' then raise check_violation using message='Invalid command';end if;
 document:=(command->>'id')::uuid;
 if kind in ('upload','update') then
  if coalesce(jsonb_typeof(command->'orderId'),'missing') not in ('string','null') or coalesce(command->>'visibility','') not in ('members','owners') then raise check_violation using message='Invalid command';end if;
  if command->>'visibility'='owners' and role<>'owner' then raise insufficient_privilege using message='Owner visibility requires owner';end if;
 end if;
 if kind='upload' then
  if jsonb_typeof(command->'content') is distinct from 'string' or jsonb_typeof(command->'fileName') is distinct from 'string' or jsonb_typeof(command->'mediaType') is distinct from 'string'
   or command->>'content' !~ '^[A-Za-z0-9+/]+={0,2}$' or length(command->>'content')>4194304 then raise check_violation using message='Invalid content';end if;
  body:=decode(command->>'content','base64');
  if octet_length(body) not between 1 and 3145728 or not business_hub_private.document_content_matches(body,command->>'mediaType') then raise check_violation using message='Unsupported file';end if;
  -- Serialize quota checks per company.
  perform 1 from public.bh_tenants where id=tenant for update;
  select * into d from public.bh_documents where tenant_id=tenant and id=document;
  if found then
   -- Exact request replay returns the stored result; any other reuse of the id fails.
   if d.uploaded_by<>actor or d.sha256<>encode(sha256(body),'hex') or d.file_name<>command->>'fileName' or d.media_type<>command->>'mediaType' then raise check_violation using message='Upload request changed';end if;
   if d.deleted_at is not null then raise insufficient_privilege using message='Document unavailable';end if;
   return business_hub_private.read_document(tenant,document,role);
  end if;
  select coalesce(sum(size_bytes),0) into used from public.bh_documents where tenant_id=tenant and deleted_at is null;
  if used+octet_length(body)>52428800 then raise check_violation using message='Company storage quota exceeded';end if;
  insert into public.bh_documents(tenant_id,id,file_name,media_type,size_bytes,sha256,visibility,order_id,uploaded_by)
   values(tenant,document,command->>'fileName',command->>'mediaType',octet_length(body),encode(sha256(body),'hex'),command->>'visibility',command->>'orderId',actor);
  insert into public.bh_document_contents(tenant_id,document_id,content) values(tenant,document,body);
  insert into public.bh_document_events(tenant_id,document_id,actor_id,kind) values(tenant,document,actor,'uploaded');
  return business_hub_private.read_document(tenant,document,role);
 end if;
 select * into d from public.bh_documents where tenant_id=tenant and id=document for update;
 if not found or d.deleted_at is not null or (d.visibility='owners' and role<>'owner') then raise insufficient_privilege using message='Document unavailable';end if;
 if role<>'owner' and (d.uploaded_by<>actor or d.visibility<>'members') then raise insufficient_privilege using message='Document owner or uploader required';end if;
 if jsonb_typeof(command->'expectedRevision') is distinct from 'number' or d.revision<>(command->>'expectedRevision')::integer then raise serialization_failure using message='Document changed';end if;
 if kind='update' then
  changed:=d.visibility is distinct from command->>'visibility' or d.order_id is distinct from command->>'orderId';
  if not changed then return business_hub_private.read_document(tenant,document,role);end if;
  update public.bh_documents set visibility=command->>'visibility',order_id=command->>'orderId',revision=revision+1 where tenant_id=tenant and id=document;
  insert into public.bh_document_events(tenant_id,document_id,actor_id,kind) values(tenant,document,actor,'updated');
  return business_hub_private.read_document(tenant,document,role);
 end if;
 if command->'confirmed' is distinct from 'true'::jsonb then raise check_violation using message='Confirmation required';end if;
 -- Content is removed immediately; a metadata tombstone keeps the access history reviewable.
 delete from public.bh_document_contents where tenant_id=tenant and document_id=document;
 update public.bh_documents set deleted_at=clock_timestamp(),deleted_by=actor,order_id=null,revision=revision+1 where tenant_id=tenant and id=document;
 insert into public.bh_document_events(tenant_id,document_id,actor_id,kind) values(tenant,document,actor,'deleted');
 return jsonb_build_object('id',document,'deleted',true);
end $$;

create function public.list_documents(expected_tenant uuid,expected_selection integer,order_filter text,before_id uuid,page_size integer) returns jsonb language sql security invoker set search_path='' as $$select business_hub_private.list_documents($1,$2,$3,$4,$5)$$;
create function public.download_document(expected_tenant uuid,expected_selection integer,document uuid) returns jsonb language sql security invoker set search_path='' as $$select business_hub_private.download_document($1,$2,$3)$$;
create function public.mutate_document(expected_tenant uuid,expected_selection integer,command jsonb) returns jsonb language sql security invoker set search_path='' as $$select business_hub_private.mutate_document($1,$2,$3)$$;
revoke all on function business_hub_private.valid_document_name(text),business_hub_private.document_extension_matches(text,text),business_hub_private.document_content_matches(bytea,text),
 business_hub_private.document_role(uuid),business_hub_private.read_document(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.list_documents(uuid,integer,text,uuid,integer),public.download_document(uuid,integer,uuid),public.mutate_document(uuid,integer,jsonb),
 business_hub_private.list_documents(uuid,integer,text,uuid,integer),business_hub_private.download_document(uuid,integer,uuid),business_hub_private.mutate_document(uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.list_documents(uuid,integer,text,uuid,integer),public.download_document(uuid,integer,uuid),public.mutate_document(uuid,integer,jsonb),
 business_hub_private.list_documents(uuid,integer,text,uuid,integer),business_hub_private.download_document(uuid,integer,uuid),business_hub_private.mutate_document(uuid,integer,jsonb) to authenticated;
notify pgrst,'reload schema';
