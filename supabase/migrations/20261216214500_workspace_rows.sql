-- Row-level workspace saves: for large record sections (mail messages, reply drafts,
-- orders, ...) the application sends only the rows that changed plus the key order;
-- unchanged rows are taken from the stored records in the same transaction. The full
-- payload then goes through the existing writer, so every validation still sees the
-- whole state. Additive: no existing function or table changes.
create function business_hub_private.save_team_workspace_rows(expected_tenant uuid,expected_selection integer,expected_revision integer,changes jsonb,rows jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare
 tenant uuid; current_revision integer; stored jsonb; section text; spec jsonb; merged jsonb; merged_count integer;
 sections constant text[]:=array['remainder','quotes','lines','revisions','revision_lines','orders',
  'suppliers','supplier_contacts','products','purchases','purchase_items','stock_movements',
  'delivery_plan','delivery_stops','mailboxes','messages','reply_drafts','conversation','turns'];
 row_sections constant text[]:=array['quotes','lines','revisions','revision_lines','orders',
  'suppliers','supplier_contacts','products','purchases','purchase_items','stock_movements',
  'delivery_stops','mailboxes','messages','reply_drafts','turns'];
begin
 if jsonb_typeof(changes) is distinct from 'object' or jsonb_typeof(rows) is distinct from 'object'
  or octet_length(changes::text)+octet_length(rows::text)>2097152
  or exists(select 1 from jsonb_object_keys(changes) k where k<>all(sections))
  or exists(select 1 from jsonb_object_keys(rows) k where k<>all(row_sections) or changes ? k)
  or exists(select 1 from jsonb_each(rows) r where jsonb_typeof(r.value) is distinct from 'object'
   or (r.value->>'key') is distinct from 'id' and (r.value->>'key') is distinct from 'mail_id'
   or jsonb_typeof(r.value->'order') is distinct from 'array' or jsonb_typeof(r.value->'upsert') is distinct from 'array')
  then raise check_violation using message='Invalid workspace changes'; end if;
 tenant:=business_hub_private.check_team_scope(expected_tenant,expected_selection);
 perform business_hub_private.workspace_tenant(true);
 -- Lock first so the stored rows we merge belong to exactly expected_revision.
 select revision into strict current_revision from public.bh_demo_snapshots where tenant_id=tenant for update;
 if current_revision is distinct from expected_revision then return null; end if;
 if not exists(select 1 from public.bh_record_workspaces where tenant_id=tenant and assistant_version=1)
  then raise check_violation using message='Assistant migration required'; end if;
 stored:=business_hub_private.read_assistant_records(tenant);
 for section,spec in select key,value from jsonb_each(rows) loop
  if (select count(distinct k) from jsonb_array_elements_text(spec->'order') k)<>jsonb_array_length(spec->'order')
   or exists(select 1 from jsonb_array_elements(spec->'upsert') e where jsonb_typeof(e) is distinct from 'object'
    or not (spec->'order') ? (e->>(spec->>'key')))
   or (select count(distinct e->>(spec->>'key')) from jsonb_array_elements(spec->'upsert') e)<>jsonb_array_length(spec->'upsert')
   then raise check_violation using message='Invalid workspace rows'; end if;
  select coalesce(jsonb_agg(coalesce(u.item,s.item) order by o.ord),'[]'::jsonb),count(coalesce(u.item,s.item))
   into merged,merged_count
   from jsonb_array_elements_text(spec->'order') with ordinality o(k,ord)
   left join (select e item,e->>(spec->>'key') k from jsonb_array_elements(spec->'upsert') e) u on u.k=o.k
   left join (select e item,e->>(spec->>'key') k from jsonb_array_elements(coalesce(stored->section,'[]'::jsonb)) e) s on s.k=o.k;
  -- Every kept row must exist either in the request or in the stored section.
  if merged_count<>jsonb_array_length(spec->'order') then raise check_violation using message='Unknown workspace row'; end if;
  stored:=stored||jsonb_build_object(section,merged);
 end loop;
 return business_hub_private.write_team_workspace(expected_tenant,expected_selection,expected_revision,stored||changes,'save');
end $$;
create function public.save_team_workspace_rows(expected_tenant uuid,expected_selection integer,expected_revision integer,changes jsonb,rows jsonb)
returns integer language sql security invoker set search_path='' as $$ select business_hub_private.save_team_workspace_rows($1,$2,$3,$4,$5) $$;
revoke all on function public.save_team_workspace_rows(uuid,integer,integer,jsonb,jsonb),business_hub_private.save_team_workspace_rows(uuid,integer,integer,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.save_team_workspace_rows(uuid,integer,integer,jsonb,jsonb),business_hub_private.save_team_workspace_rows(uuid,integer,integer,jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
