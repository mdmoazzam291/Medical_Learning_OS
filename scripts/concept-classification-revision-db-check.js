import assert from 'node:assert/strict';import {readFile,readdir} from 'node:fs/promises';
// ADR-158: body-system/organ/theme tags are append-only revisions kept apart from identity revisions,
// so accepted documents, identity digests, the name index and objective wording revisions never change.
const {PGlite}=await import(process.env.PGLITE_MODULE_URL||'@electric-sql/pglite');const db=new PGlite();
const actor='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const cid='C-0123456789abcdef0123456789abcdef',missing='C-ffffffffffffffffffffffffffffffff';
try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema extensions;
 create function extensions.digest(bytea,text) returns bytea language sql immutable as $$select sha256($1)$$;
 create table content_admin_account(admin_user_id uuid);
 create function is_content_admin(uuid) returns boolean language sql stable as $$select exists(select 1 from public.content_admin_account where admin_user_id=$1)$$;
 create function concept_draft_immutable_v1() returns trigger language plpgsql as $$begin raise exception 'immutable'; end$$;
 create table content_concept_acceptances(concept_id text,revision int,accepted_document jsonb);
 grant usage on schema public,extensions to service_role;grant select on all tables in schema public to service_role;`);
 await db.query('insert into content_admin_account values($1)',[actor]);
 const doc={label:'Synthetic',aliases:[],classification:{subjects:['anatomy'],systems:['general'],organs:[],domains:['structure'],tasks:['recall']}};
 await db.query('insert into content_concept_acceptances values($1,1,$2)',[cid,doc]);
 const files=await readdir(new URL('../supabase/migrations/',import.meta.url));
 await db.exec(await readFile(new URL('../supabase/migrations/'+files.find(x=>x.endsWith('_concept_classification_revisions.sql')),import.meta.url),'utf8'));
 await db.exec('set role service_role');
 const input=(o={})=>({schemaVersion:1,requestId:crypto.randomUUID(),conceptId:cid,systems:['cardiovascular'],organs:['heart','arteries'],themes:[],changeReason:'Synthetic organ tagging check',...o});
 const edit=async(i,user=actor)=>(await db.query('select public.concept_classification_revision_v1($1,$2) r',[user,i])).rows[0].r;
 const first=input();const r1=await edit(first);
 assert.equal(r1.revision,1);assert.equal(r1.learnerPublished,false);
 assert.deepEqual((await edit(first)).revision,1,'same request is idempotent');
 await assert.rejects(edit({...first,organs:['heart']}),/classification_edit_request_conflict/,'same request id, different body');
 await assert.rejects(edit(input()),/classification_edit_no_change/,'identical facets');
 const r2=await edit(input({organs:['heart'],themes:['Synthetic theme']}));assert.equal(r2.revision,2);
 const cur=(await db.query('select * from public.content_concept_current_classifications where concept_id=$1',[cid])).rows[0];
 assert.equal(cur.revision,2);assert.deepEqual(cur.organs,['heart']);assert.deepEqual(cur.themes,['Synthetic theme']);
 await assert.rejects(edit(input({systems:['Not Kebab']})),/classification_edit_invalid/);
 await assert.rejects(edit(input({organs:[1]})),/classification_edit_invalid/);
 await assert.rejects(edit(input({extra:true})),/classification_edit_invalid/);
 await assert.rejects(edit(input({changeReason:'short'})),/classification_edit_invalid/);
 await assert.rejects(edit(input({conceptId:missing})),/classification_edit_not_found/);
 await assert.rejects(edit(input({organs:['lung']}),other),/content_admin_required/);
 await assert.rejects(db.exec(`update public.content_concept_classification_revisions set organs='[]'`),/immutable|permission/);
 await assert.rejects(db.exec(`delete from public.content_concept_classification_revisions`),/immutable|permission/);
 await db.exec('reset role');
 const acc=(await db.query('select accepted_document from content_concept_acceptances where concept_id=$1',[cid])).rows[0].accepted_document;
 assert.deepEqual(acc,doc,'accepted identity document is never changed');
 console.log('concept classification revisions: ok');
}finally{await db.close();}
