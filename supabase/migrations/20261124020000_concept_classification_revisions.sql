-- Body-system, organ and theme tags for accepted private concept identities (ADR-159).
-- Append-only and separate from identity revisions: the accepted document, its digest, the identity
-- revision chain, the name index and objective wording revisions are untouched. Each row records a
-- full replacement of the systems/organs/themes facets for one concept; the latest row is current.
-- Owner/AI editorial tagging only; not medical, faculty or clinical review and not learner release.
create table public.content_concept_classification_revisions (
 concept_id text not null check (concept_id ~ '^C-([a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$'),
 revision integer not null check (revision >= 1),
 systems jsonb not null check (jsonb_typeof(systems)='array' and jsonb_array_length(systems)<=12),
 organs jsonb not null check (jsonb_typeof(organs)='array' and jsonb_array_length(organs)<=24),
 themes jsonb not null check (jsonb_typeof(themes)='array' and jsonb_array_length(themes)<=12),
 change_reason text not null check (char_length(change_reason) between 10 and 2000),
 edited_by uuid not null,
 edited_at timestamptz not null default now(),
 request_id uuid not null unique,
 request_fingerprint text not null,
 primary key (concept_id, revision)
);
alter table public.content_concept_classification_revisions enable row level security;
revoke all on public.content_concept_classification_revisions from public,anon,authenticated,service_role;
grant select,insert on public.content_concept_classification_revisions to service_role;
create trigger content_concept_classification_revisions_immutable before update or delete
 on public.content_concept_classification_revisions for each row execute function public.concept_draft_immutable_v1();

create view public.content_concept_current_classifications with (security_invoker=true) as
 select distinct on (concept_id) concept_id, revision, systems, organs, themes, edited_at
 from public.content_concept_classification_revisions order by concept_id, revision desc;
revoke all on public.content_concept_current_classifications from public,anon,authenticated,service_role;
grant select on public.content_concept_current_classifications to service_role;

create function public.concept_classification_revision_v1(p_actor uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 v_keys text[]; v_request uuid; v_id text; v_reason text; v_fp text; v_rev integer;
 v_done public.content_concept_classification_revisions; v_cur public.content_concept_classification_revisions;
begin
 if public.is_content_admin(p_actor) is not true then raise exception 'content_admin_required'; end if;
 if jsonb_typeof(p_input) is distinct from 'object' or pg_column_size(p_input)>8192 then raise exception 'classification_edit_invalid'; end if;
 select array_agg(k order by k) into v_keys from jsonb_object_keys(p_input) k;
 if v_keys is distinct from array['changeReason','conceptId','organs','requestId','schemaVersion','systems','themes']
    or p_input->'schemaVersion' is distinct from '1'::jsonb
    or p_input->>'conceptId' !~ '^C-([a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$'
    or jsonb_typeof(p_input->'systems') is distinct from 'array' or jsonb_array_length(p_input->'systems')>12
    or jsonb_typeof(p_input->'organs') is distinct from 'array' or jsonb_array_length(p_input->'organs')>24
    or jsonb_typeof(p_input->'themes') is distinct from 'array' or jsonb_array_length(p_input->'themes')>12
    or exists(select 1 from jsonb_array_elements((p_input->'systems')||(p_input->'organs')) v
              where jsonb_typeof(v) is distinct from 'string' or v#>>'{}' !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v#>>'{}')>60)
    or exists(select 1 from jsonb_array_elements(p_input->'themes') v
              where jsonb_typeof(v) is distinct from 'string' or char_length(btrim(v#>>'{}')) not between 2 and 80 or v#>>'{}' ~ '[[:cntrl:]]')
    or jsonb_typeof(p_input->'changeReason') is distinct from 'string'
 then raise exception 'classification_edit_invalid'; end if;
 begin v_request:=(p_input->>'requestId')::uuid; exception when others then raise exception 'classification_edit_invalid'; end;
 v_id:=p_input->>'conceptId'; v_reason:=btrim(p_input->>'changeReason');
 if v_request is null or char_length(v_reason) not between 10 and 2000 or v_reason ~ '[[:cntrl:]]' then raise exception 'classification_edit_invalid'; end if;
 v_fp:=encode(extensions.digest(convert_to(p_input::text,'UTF8'),'sha256'),'hex');
 perform pg_advisory_xact_lock(hashtextextended('concept-classification:'||v_id,0));
 select * into v_done from public.content_concept_classification_revisions where request_id=v_request;
 if found then
  if v_done.request_fingerprint<>v_fp or v_done.edited_by<>p_actor then raise exception 'classification_edit_request_conflict'; end if;
  return jsonb_build_object('conceptId',v_done.concept_id,'revision',v_done.revision,'learnerPublished',false,'status','concept_classification_edited');
 end if;
 if not exists(select 1 from public.content_concept_acceptances where concept_id=v_id) then raise exception 'classification_edit_not_found'; end if;
 select * into v_cur from public.content_concept_classification_revisions where concept_id=v_id order by revision desc limit 1;
 if found and v_cur.systems=p_input->'systems' and v_cur.organs=p_input->'organs' and v_cur.themes=p_input->'themes'
 then raise exception 'classification_edit_no_change'; end if;
 v_rev:=coalesce(v_cur.revision,0)+1;
 insert into public.content_concept_classification_revisions(concept_id,revision,systems,organs,themes,change_reason,edited_by,request_id,request_fingerprint)
 values(v_id,v_rev,p_input->'systems',p_input->'organs',p_input->'themes',v_reason,p_actor,v_request,v_fp);
 return jsonb_build_object('conceptId',v_id,'revision',v_rev,'learnerPublished',false,'status','concept_classification_edited');
end; $$;
revoke all on function public.concept_classification_revision_v1(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.concept_classification_revision_v1(uuid,jsonb) to service_role;
