-- Retire study_learning_event_stream_v1.
-- study_learning_event_stream_v2 (20260929235900_m11f3_delivery_evidence_kernel.sql) preserves every v1
-- event family and adds the research families. On 2026-11-22 no edge function, web module, script or
-- database function referenced v1 (checked against pg_proc bodies in production). Service-role only;
-- learners never had execute rights, so no client contract changes.
drop function if exists public.study_learning_event_stream_v1(uuid, integer, timestamp with time zone, text);
