-- +goose Up
-- A learner's working can run over several pages of a book: one message carries up to six photographs or PDFs.
ALTER TABLE study_squad_message_files
    ADD COLUMN page smallint NOT NULL DEFAULT 1 CHECK (page BETWEEN 1 AND 6),
    DROP CONSTRAINT study_squad_message_files_pkey,
    ADD PRIMARY KEY (message_id, page);

-- Learners may send photographs of their working unless their teacher says no (Edwin, 2 January 2027). Each one still
-- waits for the teacher. A squad whose settings somebody has saved keeps what they chose.
ALTER TABLE study_squads ALTER COLUMN allow_files SET DEFAULT true;
UPDATE study_squads s SET allow_files = true
 WHERE NOT EXISTS (SELECT 1 FROM study_squad_events e WHERE e.squad_id = s.id AND e.kind = 'settings_changed');

-- +goose Down
ALTER TABLE study_squads ALTER COLUMN allow_files SET DEFAULT false;
DELETE FROM study_squad_message_files WHERE page > 1;
ALTER TABLE study_squad_message_files
    DROP CONSTRAINT study_squad_message_files_pkey,
    DROP COLUMN page,
    ADD PRIMARY KEY (message_id);
