-- ADR-158 on D1: keep 30 days of failed alert-delivery records (owner 2026-11-22 21:36 IST).
-- 'sent' rows stay permanent; UPDATE stays blocked; a 'failed' row may be deleted only once older than 30 days.
DROP TRIGGER IF EXISTS owner_infrastructure_notification_delivery_events_no_delete;
CREATE TRIGGER owner_infrastructure_notification_delivery_events_no_delete BEFORE DELETE ON owner_infrastructure_notification_delivery_events
  WHEN NOT (old.outcome = 'failed' AND old.recorded_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days'))
  BEGIN SELECT RAISE(ABORT, 'owner_infrastructure_delivery_event_immutable'); END;
