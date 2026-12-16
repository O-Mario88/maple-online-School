-- +goose Up
-- Open classes are tied to a curriculum too (docs/global-curriculum.md, G4; Edwin, 16 Dec 2026: "everything should
-- be tied to curriculum"). A class with a board the board links know (migration 00288) takes its curriculum from it;
-- one with no board keeps the curriculum it was given, so a teacher's class can name its curriculum directly. Every
-- open class Maple held before Kenya's curriculum arrived (migration 00287) with no board was a Uganda class. A
-- teacher's course built for a class is listed for that class's curriculum.

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION curriculum_from_board() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    label text := lower(btrim(to_jsonb(NEW) ->> TG_ARGV[0]));
    link  curriculum_board_links%ROWTYPE;
BEGIN
    IF label IS NULL OR label = '' THEN
        RETURN NEW;
    END IF;
    SELECT * INTO link FROM curriculum_board_links WHERE board = label;
    NEW.curriculum_id := link.track_id;
    NEW.curriculum_neutral := COALESCE(link.neutral, false);
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

ALTER TABLE open_classes ADD COLUMN curriculum_id bigint REFERENCES curriculum_curriculumtrack(id),
                         ADD COLUMN curriculum_neutral boolean NOT NULL DEFAULT false;
CREATE TRIGGER open_classes_curriculum BEFORE INSERT OR UPDATE OF board ON open_classes
    FOR EACH ROW EXECUTE FUNCTION curriculum_from_board('board');
UPDATE open_classes SET board = board;
UPDATE open_classes SET curriculum_id = (SELECT id FROM curriculum_curriculumtrack WHERE code = 'UG_CBC')
WHERE btrim(board) = '' AND curriculum_id IS NULL;
CREATE INDEX open_classes_curriculum_idx ON open_classes (curriculum_id) WHERE published;

-- A teacher's course built for a class is listed for that class's curriculum, whatever board its teacher wrote.
UPDATE catalogue_items i SET curriculum_id = el.track_id, curriculum_neutral = false
FROM teacher_courses c JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
JOIN curriculum_educationlevel el ON el.id = cl.level_id
WHERE c.item_id = i.id;

-- +goose Down
DROP TRIGGER open_classes_curriculum ON open_classes;
ALTER TABLE open_classes DROP COLUMN curriculum_neutral, DROP COLUMN curriculum_id;
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION curriculum_from_board() RETURNS trigger LANGUAGE plpgsql AS $$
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
