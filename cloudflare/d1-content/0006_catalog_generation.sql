-- ADR-185: a change counter for everything readCatalog() reads, so the Worker can keep the
-- rebuilt catalog in memory and re-read it only after a change. Idempotent; safe to re-apply.
CREATE TABLE IF NOT EXISTS mlos_catalog_generation (id INTEGER PRIMARY KEY CHECK (id = 1), gen INTEGER NOT NULL);
INSERT OR IGNORE INTO mlos_catalog_generation (id, gen) VALUES (1, 1);
CREATE TRIGGER IF NOT EXISTS mlos_catgen_catalog_meta_insert AFTER INSERT ON catalog_meta BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_catalog_meta_update AFTER UPDATE ON catalog_meta BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_catalog_meta_delete AFTER DELETE ON catalog_meta BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_catalog_concepts_insert AFTER INSERT ON catalog_concepts BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_catalog_concepts_update AFTER UPDATE ON catalog_concepts BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_catalog_concepts_delete AFTER DELETE ON catalog_concepts BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_catalog_sources_insert AFTER INSERT ON catalog_sources BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_catalog_sources_update AFTER UPDATE ON catalog_sources BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_catalog_sources_delete AFTER DELETE ON catalog_sources BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_catalog_questions_insert AFTER INSERT ON catalog_questions BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_catalog_questions_update AFTER UPDATE ON catalog_questions BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_catalog_questions_delete AFTER DELETE ON catalog_questions BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_catalog_question_concepts_insert AFTER INSERT ON catalog_question_concepts BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_catalog_question_concepts_update AFTER UPDATE ON catalog_question_concepts BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_catalog_question_concepts_delete AFTER DELETE ON catalog_question_concepts BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_catalog_question_sources_insert AFTER INSERT ON catalog_question_sources BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_catalog_question_sources_update AFTER UPDATE ON catalog_question_sources BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_catalog_question_sources_delete AFTER DELETE ON catalog_question_sources BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_content_review_events_insert AFTER INSERT ON content_review_events BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_content_review_events_update AFTER UPDATE ON content_review_events BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
CREATE TRIGGER IF NOT EXISTS mlos_catgen_content_review_events_delete AFTER DELETE ON content_review_events BEGIN UPDATE mlos_catalog_generation SET gen = gen + 1 WHERE id = 1; END;
