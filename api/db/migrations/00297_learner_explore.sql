-- +goose Up
-- What a signed-in learner's Explore & Learn page shows of Maple's catalogue (internal/catalogue, LearnerItems): each
-- item's class and the stage of the curriculum it belongs to, how big it is, the learners who took it before Maple
-- kept their records, the day it was added and practice sets; a learner's own progress through an item and the items
-- their teachers set them; and the learner's goals for the day (internal/learnerhome).

-- A stage's name as a learner chooses between stages on Explore ("Lower Secondary (S1–S4)"); empty uses its name.
ALTER TABLE curriculum_educationlevel ADD COLUMN learner_label text NOT NULL DEFAULT '' CHECK (length(learner_label) <= 80);
UPDATE curriculum_educationlevel l SET learner_label = s.label
FROM curriculum_curriculumtrack t,
     (VALUES ('Primary', 'Primary (P4–P7 · Maple CBC)'), ('Lower Secondary', 'Lower Secondary (S1–S4)'),
             ('Advanced Secondary', 'Advanced Secondary (S5–S6)')) AS s(name, label)
WHERE t.id = l.track_id AND t.name = 'NCDC' AND l.name = s.name;

ALTER TABLE catalogue_items DROP CONSTRAINT catalogue_items_kind_check;
ALTER TABLE catalogue_items
    ADD CONSTRAINT catalogue_items_kind_check CHECK (kind IN ('course', 'live', 'paper', 'bootcamp', 'short', 'practice')),
    -- The stage and the one class an item is for (S3); an item for a whole stage or for none has no class.
    ADD COLUMN education_level_id bigint REFERENCES curriculum_educationlevel(id),
    ADD COLUMN class_level        text NOT NULL DEFAULT '' CHECK (length(class_level) <= 20),
    -- How many lessons, papers, sessions or questions it has, where Maple counts them.
    ADD COLUMN size_count         integer CHECK (size_count > 0),
    -- Learners who took it before Maple kept their records; the API adds those it has.
    ADD COLUMN learners_before    integer NOT NULL DEFAULT 0 CHECK (learners_before >= 0),
    ADD COLUMN added_on           date,
    -- Where it is listed: everywhere, only the public catalogue, or only signed-in learners' Explore.
    ADD COLUMN listing            text NOT NULL DEFAULT 'everywhere' CHECK (listing IN ('everywhere', 'public', 'learners'));

-- How far a learner is through an item, 0 to 1.
CREATE TABLE catalogue_progress (
    learner_id bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    item_id    bigint      NOT NULL REFERENCES catalogue_items(id) ON DELETE CASCADE,
    progress   numeric(4,3) NOT NULL CHECK (progress >= 0 AND progress <= 1),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (learner_id, item_id)
);
CREATE INDEX catalogue_progress_item ON catalogue_progress (item_id);

-- An item a teacher set a learner, by the teacher's name as the learner sees it.
CREATE TABLE catalogue_assignments (
    learner_id  bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    item_id     bigint      NOT NULL REFERENCES catalogue_items(id) ON DELETE CASCADE,
    teacher_id  bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    assigned_by text        NOT NULL CHECK (assigned_by <> '' AND length(assigned_by) <= 120),
    assigned_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (learner_id, item_id)
);

-- A learner's goals for one day, in order, each ticked off by them.
CREATE TABLE learner_day_goals (
    id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    learner_id bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    day        date        NOT NULL,
    position   smallint    NOT NULL CHECK (position BETWEEN 1 AND 20),
    label      text        NOT NULL CHECK (label <> '' AND length(label) <= 120),
    done       boolean     NOT NULL DEFAULT false,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (learner_id, day, position)
);

-- +goose Down
DROP TABLE learner_day_goals;
DROP TABLE catalogue_assignments;
DROP TABLE catalogue_progress;
DELETE FROM catalogue_items WHERE kind = 'practice';
ALTER TABLE catalogue_items DROP CONSTRAINT catalogue_items_kind_check;
ALTER TABLE catalogue_items
    ADD CONSTRAINT catalogue_items_kind_check CHECK (kind IN ('course', 'live', 'paper', 'bootcamp', 'short')),
    DROP COLUMN education_level_id, DROP COLUMN class_level, DROP COLUMN size_count, DROP COLUMN learners_before,
    DROP COLUMN added_on, DROP COLUMN listing;
ALTER TABLE curriculum_educationlevel DROP COLUMN learner_label;
