-- +goose Up
-- Every catalogue item, past paper and practice paper is tied to a curriculum (docs/global-curriculum.md, G4; Edwin,
-- 16 Dec 2026: "everything should be tied to curriculum"). Their boards are free text written by many hands (UNEB,
-- uneb-ple, Uganda CBC, KICD), so one table says which curriculum each board stands for, and a trigger keeps each
-- item's curriculum in step with its board, whoever writes it. A board the table doesn't know leaves the item
-- unmapped, and an unmapped item is never shown in a learner's academic lists. KCSE belongs to Kenya's legacy 8-4-4
-- system, which stays apart from the competency-based curriculum, so it is deliberately left unmapped. An item for
-- any curriculum (board Any) is marked neutral rather than left unmapped.

CREATE TABLE curriculum_board_links (
    board    text PRIMARY KEY CHECK (board = lower(board) AND board <> ''),
    track_id bigint REFERENCES curriculum_curriculumtrack(id) ON DELETE CASCADE,
    neutral  boolean NOT NULL DEFAULT false,
    CONSTRAINT curriculum_board_links_one_meaning CHECK ((track_id IS NULL) = neutral)
);

INSERT INTO curriculum_board_links (board, track_id)
SELECT b, t.id FROM curriculum_curriculumtrack t,
     unnest(ARRAY['uneb', 'uneb-ple', 'uneb-uce', 'uneb-uace', 'uganda cbc', 'ncdc', 'ug_cbc', 'ug_ncdc']) AS b
WHERE t.code = 'UG_CBC';
INSERT INTO curriculum_board_links (board, track_id)
SELECT b, t.id FROM curriculum_curriculumtrack t,
     unnest(ARRAY['kicd', 'kenya cbe', 'ke_kicd_cbe', 'kicd_cbc', 'kpsea', 'kjsea']) AS b
WHERE t.code = 'KE_KICD_CBE';
INSERT INTO curriculum_board_links (board, neutral) VALUES ('any', true);

-- +goose StatementBegin
-- Sets an item's curriculum from the column the trigger names: its board.
CREATE FUNCTION curriculum_from_board() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    label text := lower(btrim(to_jsonb(NEW) ->> TG_ARGV[0]));
    link  curriculum_board_links%ROWTYPE;
BEGIN
    SELECT * INTO link FROM curriculum_board_links WHERE board = label;
    NEW.curriculum_id := link.track_id;
    NEW.curriculum_neutral := COALESCE(link.neutral, false);
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

ALTER TABLE catalogue_items ADD COLUMN curriculum_id bigint REFERENCES curriculum_curriculumtrack(id),
                            ADD COLUMN curriculum_neutral boolean NOT NULL DEFAULT false;
ALTER TABLE past_papers ADD COLUMN curriculum_id bigint REFERENCES curriculum_curriculumtrack(id),
                        ADD COLUMN curriculum_neutral boolean NOT NULL DEFAULT false;
ALTER TABLE practice_papers ADD COLUMN curriculum_id bigint REFERENCES curriculum_curriculumtrack(id),
                            ADD COLUMN curriculum_neutral boolean NOT NULL DEFAULT false;

CREATE TRIGGER catalogue_items_curriculum BEFORE INSERT OR UPDATE OF board ON catalogue_items
    FOR EACH ROW EXECUTE FUNCTION curriculum_from_board('board');
CREATE TRIGGER past_papers_curriculum BEFORE INSERT OR UPDATE OF board ON past_papers
    FOR EACH ROW EXECUTE FUNCTION curriculum_from_board('board');
CREATE TRIGGER practice_papers_curriculum BEFORE INSERT OR UPDATE OF board ON practice_papers
    FOR EACH ROW EXECUTE FUNCTION curriculum_from_board('board');

UPDATE catalogue_items SET board = board;
UPDATE past_papers SET board = board;
UPDATE practice_papers SET board = board;

CREATE INDEX catalogue_items_curriculum_idx ON catalogue_items (curriculum_id) WHERE published;
CREATE INDEX past_papers_curriculum_idx ON past_papers (curriculum_id) WHERE published;
CREATE INDEX practice_papers_curriculum_idx ON practice_papers (curriculum_id) WHERE published;

-- +goose Down
DROP TRIGGER practice_papers_curriculum ON practice_papers;
DROP TRIGGER past_papers_curriculum ON past_papers;
DROP TRIGGER catalogue_items_curriculum ON catalogue_items;
ALTER TABLE practice_papers DROP COLUMN curriculum_neutral, DROP COLUMN curriculum_id;
ALTER TABLE past_papers DROP COLUMN curriculum_neutral, DROP COLUMN curriculum_id;
ALTER TABLE catalogue_items DROP COLUMN curriculum_neutral, DROP COLUMN curriculum_id;
DROP FUNCTION curriculum_from_board();
DROP TABLE curriculum_board_links;
