-- Sign-in lookups for the Cloudflare content Worker (ADR-167, owner decision 2026-11-27 15:46 IST).
-- Supabase keeps sign-in only. These read-only functions return sign-in facts from auth.users,
-- auth.sessions and auth.mfa_factors and nothing else: no public table is read, so learner data
-- (attempts, throttles, beta access, audit) stays in D1 and is joined there.
-- Service role only. NOT YET APPLIED: applied only when the owner lifts the 25 Nov hold.

-- Users by ID (non-deleted only), oldest first.
create or replace function public.signin_users_v1(p_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path='' as $function$
begin
  if p_ids is null or cardinality(p_ids) > 1000 then raise exception 'signin_lookup_invalid'; end if;
  return jsonb_build_object('contractId','signin-users-v1','users',coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',u.id,'email',u.email,'createdAt',u.created_at,'lastSignInAt',u.last_sign_in_at,'emailConfirmedAt',u.email_confirmed_at,
      'providers',coalesce(u.raw_app_meta_data->'providers','[]'::jsonb),'bannedUntil',u.banned_until
    ) order by u.created_at, u.id)
    from auth.users u where u.id = any(p_ids) and u.deleted_at is null),'[]'::jsonb));
end;
$function$;

-- Owner learner search: email contains the query, or the exact user ID (as owner_admin_learner_search_v1).
create or replace function public.signin_user_search_v1(p_query text)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare q text := pg_catalog.btrim(coalesce(p_query,''));
begin
  if pg_catalog.char_length(q) < 2 or pg_catalog.char_length(q) > 160 then
    raise exception using errcode='22023', message='owner_learner_search_query_invalid';
  end if;
  return jsonb_build_object('contractId','signin-user-search-v1','query',q,'users',coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',x.id,'email',x.email,'createdAt',x.created_at,'lastSignInAt',x.last_sign_in_at,'emailConfirmedAt',x.email_confirmed_at,'providers',x.providers,'bannedUntil',x.banned_until
    ) order by x.last_sign_in_at desc nulls last, x.created_at desc)
    from (
      select u.id, u.email, u.created_at, u.last_sign_in_at, u.email_confirmed_at, u.banned_until,
        coalesce(u.raw_app_meta_data->'providers','[]'::jsonb) as providers
      from auth.users u
      where u.deleted_at is null and (u.email ilike '%' || q || '%' or u.id::text = q)
      order by u.last_sign_in_at desc nulls last, u.created_at desc
      limit 25
    ) x),'[]'::jsonb));
end;
$function$;

-- Counts for the owner dashboard (all accounts) and learner funnel (accounts not in p_exclude,
-- i.e. the content Admin, whose list lives in D1). Calendar weeks are Asia/Kolkata, as before.
create or replace function public.signin_overview_v1(p_exclude uuid[])
returns jsonb language sql stable security definer set search_path='' as $function$
  with learners as (
    select u.id, u.created_at, u.email_confirmed_at, u.banned_until
    from auth.users u
    where u.deleted_at is null and not (u.id = any(coalesce(p_exclude,'{}'::uuid[])))
  ), recent_users as (
    select u.id, u.email, u.created_at, u.last_sign_in_at, u.email_confirmed_at,
      coalesce(u.raw_app_meta_data->'providers','[]'::jsonb) as providers
    from auth.users u where u.deleted_at is null order by u.created_at desc limit 12
  )
  select jsonb_build_object(
    'contractId','signin-overview-v1',
    'generatedAt',now(),
    'users',jsonb_build_object(
      'total',(select count(*) from auth.users where deleted_at is null),
      'new7d',(select count(*) from auth.users where deleted_at is null and created_at >= now() - interval '7 days'),
      'signedIn7d',(select count(*) from auth.users where deleted_at is null and last_sign_in_at >= now() - interval '7 days'),
      'signedIn30d',(select count(*) from auth.users where deleted_at is null and last_sign_in_at >= now() - interval '30 days'),
      'recent',coalesce((select jsonb_agg(jsonb_build_object('id',id,'email',email,'createdAt',created_at,'lastSignInAt',last_sign_in_at,
        'emailConfirmedAt',email_confirmed_at,'providers',providers) order by created_at desc) from recent_users),'[]'::jsonb)),
    'learners',jsonb_build_object(
      'accounts',(select count(*) from learners),
      'emailConfirmed',(select count(*) from learners where email_confirmed_at is not null),
      'signups7d',(select count(*) from learners where created_at >= now() - interval '7 days'),
      'signups30d',(select count(*) from learners where created_at >= now() - interval '30 days'),
      'suspended',(select count(*) from learners where banned_until is not null and banned_until > now()),
      'twoFactorEnabled',(select count(distinct f.user_id) from auth.mfa_factors f join learners l on l.id=f.user_id where f.status='verified'),
      'weeklySignups',coalesce((
        select jsonb_agg(jsonb_build_object('weekStart',w,'signups',n) order by w)
        from (select date_trunc('week', created_at at time zone 'Asia/Kolkata')::date as w, count(*) as n
              from learners where created_at >= now() - interval '12 weeks' group by 1) x),'[]'::jsonb)));
$function$;

-- Session signals per non-deleted user over the last p_days days (as owner_access_signals_v1).
create or replace function public.signin_session_signals_v1(p_days integer)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
begin
  if p_days is null or p_days < 1 or p_days > 31 then raise exception 'signin_lookup_invalid'; end if;
  return jsonb_build_object('contractId','signin-session-signals-v1','users',coalesce((
    select jsonb_agg(jsonb_build_object('userId',s.user_id,'sessions',s.sessions,'distinctIps',s.ips,'automationUserAgents',s.automation_agents) order by s.user_id)
    from (
      select user_id, count(*) as sessions, count(distinct host(ip)) as ips,
        count(*) filter (where user_agent ~* '(headless|python|curl|wget|scrapy|selenium|puppeteer|playwright|phantomjs|httpclient|okhttp|go-http|java/|axios|node-fetch|\mbot\M|spider|crawler)') as automation_agents
      from auth.sessions
      where coalesce(updated_at, created_at) >= now() - make_interval(days => p_days)
      group by 1
    ) s
    join auth.users u on u.id = s.user_id and u.deleted_at is null),'[]'::jsonb));
end;
$function$;

revoke all on function public.signin_users_v1(uuid[]) from public, anon, authenticated;
revoke all on function public.signin_user_search_v1(text) from public, anon, authenticated;
revoke all on function public.signin_overview_v1(uuid[]) from public, anon, authenticated;
revoke all on function public.signin_session_signals_v1(integer) from public, anon, authenticated;
grant execute on function public.signin_users_v1(uuid[]) to service_role;
grant execute on function public.signin_user_search_v1(text) to service_role;
grant execute on function public.signin_overview_v1(uuid[]) to service_role;
grant execute on function public.signin_session_signals_v1(integer) to service_role;
