-- Alert delivery log retention (ADR-158).
-- owner_infrastructure_notification_delivery_events was append-only. On 2026-11-22 it held 11,279 rows,
-- every one outcome='failed' (alert delivery not configured), none referenced by another table.
-- Owner decision 2026-11-22 21:36 IST: keep 30 days of failed delivery attempts.
-- Rules after this migration:
--   * UPDATE stays blocked for every row.
--   * 'sent' rows stay permanent (evidence that an alert reached the owner).
--   * A 'failed' row may be deleted only when older than 30 days AND only inside the prune function,
--     which sets a transaction-local flag. Ad-hoc deletes still raise the immutability error.

create or replace function public.owner_infrastructure_delivery_event_immutable_v1()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
begin
  if tg_op = 'DELETE'
     and coalesce(current_setting('mlos.alert_log_prune', true), '') = 'on'
     and old.outcome = 'failed'
     and old.recorded_at < now() - interval '30 days' then
    return old;
  end if;
  raise exception 'owner_infrastructure_delivery_event_immutable';
end;
$function$;

create or replace function public.owner_infrastructure_prune_failed_deliveries_v1(p_keep_days integer default 30)
returns integer
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_keep integer := greatest(coalesce(p_keep_days, 30), 30);
  v_deleted integer;
begin
  perform set_config('mlos.alert_log_prune', 'on', true);
  delete from public.owner_infrastructure_notification_delivery_events
   where outcome = 'failed'
     and recorded_at < now() - make_interval(days => v_keep);
  get diagnostics v_deleted = row_count;
  perform set_config('mlos.alert_log_prune', '', true);
  return v_deleted;
end;
$function$;

revoke all on function public.owner_infrastructure_prune_failed_deliveries_v1(integer) from public, anon, authenticated;
grant execute on function public.owner_infrastructure_prune_failed_deliveries_v1(integer) to service_role;

-- Daily at 21:47 UTC (03:17 IST). cron.schedule upserts by job name, so re-applying is idempotent.
select cron.schedule(
  'mlos-alert-delivery-log-retention-v1',
  '47 21 * * *',
  $cron$ select public.owner_infrastructure_prune_failed_deliveries_v1(30); $cron$
);
