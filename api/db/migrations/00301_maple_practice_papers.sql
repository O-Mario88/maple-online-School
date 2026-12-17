-- +goose Up
-- Maple writes its own practice papers based on other boards' papers (Edwin, 17 Dec 2026: multiple choice with
-- solutions, labelled as Maple practice based on each board's paper, never as UNEB). A practice paper may carry its
-- own label; one without keeps the label its sitting's past paper was given. The boards Maple's own papers are
-- based on stand for Uganda's curriculum.
ALTER TABLE practice_papers ADD COLUMN label text
    CHECK (label IS NULL OR label IN ('unclassified', 'cbc', 'legacy', 'topic_practice', 'school', 'maple_practice', 'official_uneb'));
INSERT INTO curriculum_board_links (board, track_id)
SELECT b, t.id FROM curriculum_curriculumtrack t, unnest(ARRAY['maple-mebu', 'maple-uneb', 'maple-mercy-kamtec', 'maple-ktec']) AS b
WHERE t.code = 'UG_CBC'
ON CONFLICT (board) DO NOTHING;
UPDATE practice_papers SET board = board WHERE board LIKE 'maple-%';

-- +goose Down
DELETE FROM curriculum_board_links WHERE board IN ('maple-mebu', 'maple-uneb', 'maple-mercy-kamtec', 'maple-ktec');
ALTER TABLE practice_papers DROP COLUMN label;
