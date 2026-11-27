// The whole repo migration chain (supabase/migrations, in file order) in PGlite, for parity
// checks of functions that touch many tables (ADR-169). Platform parts PGlite lacks get small
// stand-ins: auth.* tables and auth.uid()/jwt()/role(), extensions.digest (sha256 only),
// extensions.gen_random_bytes, vault secrets, net.http_post (no network) and cron.* (no jobs run).
// Three one-time migrations act on production data that a fresh database does not have; only
// that data step is skipped (named below), their DDL still runs. Every other file runs unchanged.
// Use: const pg = await migratedPg(PGlite) — throws if any migration fails.
import { readFile, readdir } from 'node:fs/promises';

const PLATFORM = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema extensions;
create function extensions.digest(bytea,text) returns bytea language sql immutable as $$select sha256($1)$$;
create function extensions.digest(text,text) returns bytea language sql immutable as $$select sha256(convert_to($1,'UTF8'))$$;
create function extensions.gen_random_bytes(int) returns bytea language sql volatile as
  $$select decode(substr(md5(random()::text)||md5(random()::text)||md5(random()::text)||md5(random()::text),1,$1*2),'hex')$$;
create schema auth;
create table auth.users(id uuid primary key, email text, created_at timestamptz default now(), last_sign_in_at timestamptz,
  banned_until timestamptz, raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}', is_anonymous boolean default false,
  deleted_at timestamptz, email_confirmed_at timestamptz, phone text, confirmed_at timestamptz, updated_at timestamptz);
create table auth.sessions(id uuid primary key, user_id uuid, aal text, created_at timestamptz default now(), updated_at timestamptz,
  not_after timestamptz, ip inet, user_agent text);
create table auth.mfa_factors(id uuid primary key, user_id uuid, status text, factor_type text, created_at timestamptz default now());
create table auth.identities(id uuid primary key, user_id uuid, provider text, created_at timestamptz default now());
create table auth.audit_log_entries(id uuid primary key, payload json, created_at timestamptz, ip_address text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
create function auth.role() returns text language sql stable as $$ select current_setting('request.jwt.claim.role',true) $$;
create schema storage;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, metadata jsonb, created_at timestamptz default now());
create schema vault;
create table vault.secrets(id uuid primary key default gen_random_uuid(), name text unique, secret text, description text);
create view vault.decrypted_secrets as select id, name, secret as decrypted_secret, description from vault.secrets;
create function vault.create_secret(text,text,text) returns uuid language sql as $$ insert into vault.secrets(secret,name,description) values ($1,$2,$3) returning id $$;
create schema net;
create function net.http_post(url text, headers jsonb default '{}', body jsonb default '{}', params jsonb default '{}', timeout_milliseconds int default 1000)
  returns bigint language sql as $$ select 1::bigint $$;
create schema cron;
create table cron.job(jobid bigserial primary key, schedule text, command text, jobname text, active boolean default true, database text, username text);
create function cron.schedule(text,text,text) returns bigint language sql as $$ insert into cron.job(jobname,schedule,command) values ($1,$2,$3) returning jobid $$;
create function cron.unschedule(text) returns boolean language sql as $$ delete from cron.job where jobname=$1 returning true $$;
create function cron.alter_job(job_id bigint, schedule text default null, command text default null, database text default null,
  username text default null, active boolean default null) returns void language sql as $$ select $$;
grant usage on schema public, auth, extensions to anon, authenticated, service_role;`;

// Production-data steps a fresh database cannot run (each raises on purpose when its data is absent).
function withoutProductionDataSteps(file, text) {
  let t = text;
  if (file.endsWith('_m10b_canonical_visual_interaction_profile.sql')) t = t.replace(/select public\.content_register_visual_interaction_v1\([\s\S]*?\);\s*$/, '');
  if (file.endsWith('_m02b_retire_duplicate_candidate.sql')) t = t.replace(/do \$correction\$[\s\S]*\$correction\$;\s*$/, '');
  if (file.endsWith('_owner_monitor_cron_timeout_v2.sql')) t = t.replace("raise exception 'infrastructure_monitor_cron_missing';", 'return;');
  return t.replace(/create extension if not exists pg_cron;/g, '').replace(/create extension if not exists pg_net with schema extensions;/g, '');
}

export async function migratedPg(PGlite) {
  const pg = new PGlite();
  await pg.exec(PLATFORM);
  const root = new URL('../../supabase/migrations/', import.meta.url);
  const files = (await readdir(root)).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    try { await pg.exec(withoutProductionDataSteps(file, await readFile(new URL(file, root), 'utf8'))); } catch (error) {
      throw new Error(`migration ${file} failed: ${error.message}`);
    }
  }
  return pg;
}
