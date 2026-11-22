import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const sql=readFileSync(new URL('../supabase/migrations/20261122160000_alert_delivery_log_retention.sql',import.meta.url),'utf8');
const guard=sql.slice(sql.indexOf('owner_infrastructure_delivery_event_immutable_v1()'),sql.indexOf('owner_infrastructure_prune_failed_deliveries_v1'));
const prune=sql.slice(sql.indexOf('create or replace function public.owner_infrastructure_prune_failed_deliveries_v1'),sql.indexOf('revoke all'));

test('the guard still blocks updates and only lets old failed rows go during a prune',()=>{
  assert.match(guard,/tg_op = 'DELETE'/);
  assert.match(guard,/current_setting\('mlos\.alert_log_prune', true\)/);
  assert.match(guard,/old\.outcome = 'failed'/);
  assert.match(guard,/old\.recorded_at < now\(\) - interval '30 days'/);
  assert.match(guard,/raise exception 'owner_infrastructure_delivery_event_immutable'/);
  assert.doesNotMatch(guard,/tg_op = 'UPDATE'/);
  assert.match(guard,/security definer\s+set search_path=''/);
});

test('the prune keeps sent rows, never keeps fewer than 30 days and clears its flag',()=>{
  assert.match(prune,/greatest\(coalesce\(p_keep_days, 30\), 30\)/);
  assert.match(prune,/where outcome = 'failed'/);
  assert.doesNotMatch(prune,/outcome = 'sent'/);
  assert.match(prune,/set_config\('mlos\.alert_log_prune', 'on', true\)/);
  assert.match(prune,/set_config\('mlos\.alert_log_prune', '', true\)/);
  assert.match(prune,/security definer\s+set search_path=''/);
});

test('only the service role can run the prune, on a named daily schedule',()=>{
  assert.match(sql,/revoke all on function public\.owner_infrastructure_prune_failed_deliveries_v1\(integer\) from public, anon, authenticated/);
  assert.match(sql,/grant execute on function public\.owner_infrastructure_prune_failed_deliveries_v1\(integer\) to service_role/);
  assert.match(sql,/cron\.schedule\(\s*'mlos-alert-delivery-log-retention-v1',\s*'47 21 \* \* \*'/);
});
