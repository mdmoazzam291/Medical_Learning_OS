-- ADR-196: MedMCQA will not be imported (owner 2026-12-10). Drop the private staging tables
-- created by 20261120120000 and 20261120160000. Public dataset rows only; no learner data.
drop table if exists public.dataset_question_concept_matches;
drop table if exists public.dataset_question_staging;
