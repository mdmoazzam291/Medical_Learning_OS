-- Only for a verified owner, using server-derived editor identity and exact validated raw source.
INSERT INTO private_owner_decisions(id,lane,question_id,source_ref,source_digest,revision,digest,actor,authority,scope,
 operation_id,fingerprint,previous,event,category,reason)
SELECT (SELECT coalesce(max(id),0)+1 FROM private_owner_decisions),:lane,:qid,:src,:base,:rev,:digest,:actor,'owner','private_text_only',:op,:fp,:prev,:event,:category,:reason
WHERE NOT EXISTS(SELECT 1 FROM catalog_questions WHERE question_id=:qid)
 AND NOT EXISTS(SELECT 1 FROM content_library_imports i,json_each(i.manifest,'$.questions') j
 WHERE i.status='draft' AND (:lane='held' OR i.import_id<>:src) AND json_extract(j.value,'$.questionId')=:qid)
 AND ((:lane='held' AND EXISTS(SELECT 1 FROM content_recalled_question_drafts
    WHERE question_id=:qid AND document=:raw AND practice_eligible=0))
 OR (:lane='original' AND NOT EXISTS(SELECT 1 FROM content_recalled_question_drafts WHERE question_id=:qid)
 AND EXISTS(SELECT 1 FROM content_library_imports i,json_each(i.manifest,'$.questions') j
    WHERE i.import_id=:src AND i.status='draft' AND i.digest=:base AND i.manifest=:raw
    AND json_extract(j.value,'$.questionId')=:qid AND json_array_length(j.value,'$.origins')=0)))
RETURNING id,recorded_at;
