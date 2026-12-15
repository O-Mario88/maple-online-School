-- +goose Up
-- School admin › Library (docs/school-library.md, L1): the school's own library.
--
-- A school resource is a library item (resources_contentitem) owned by the school, with its file in library_files, as
-- the teacher Resource Library keeps files. It stays private to the school's leaders and librarian until it is shared:
-- with every teacher, a department (its folder in the teacher library), chosen teachers, or classes, whose learners
-- and their parents then see it read-only in their library.

-- The school library's folders. A top-level folder shows how many folders it holds; folders_brought_forward counts
-- those kept before Maple's records.
CREATE TABLE school_library_folders (
    id                      bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id          bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    parent_id               bigint      REFERENCES school_library_folders(id) ON DELETE CASCADE,
    name                    text        NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
    tone                    text        NOT NULL DEFAULT 'blue' CHECK (tone IN ('blue', 'red', 'orange', 'green', 'purple')),
    position                integer     NOT NULL DEFAULT 0,
    folders_brought_forward integer     NOT NULL DEFAULT 0 CHECK (folders_brought_forward >= 0),
    created_by              bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at              timestamptz NOT NULL DEFAULT now(),
    CHECK (parent_id IS NULL OR parent_id <> id)
);
CREATE UNIQUE INDEX school_library_folders_name ON school_library_folders (institution_id, coalesce(parent_id, 0), lower(btrim(name)));

-- A resource in a school's library: what kind it is, the level it is for and the folder it sits in.
CREATE TABLE school_library_items (
    item_id        uuid        PRIMARY KEY REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    institution_id bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    kind           text        NOT NULL CHECK (kind IN ('textbook', 'past_paper', 'lesson_plan', 'scheme_of_work', 'video', 'question_bank')),
    level          text        NOT NULL DEFAULT '' CHECK (level IN ('', 'primary', 'lower_secondary', 'upper_secondary')),
    folder_id      bigint      REFERENCES school_library_folders(id) ON DELETE SET NULL,
    added_by       bigint      NOT NULL REFERENCES accounts_user(id),
    added_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX school_library_items_school ON school_library_items (institution_id, added_at DESC);

-- Who a resource is shared with. target_id is the department's folder, the teacher or the class; 0 for every teacher.
CREATE TABLE school_library_shares (
    item_id   uuid        NOT NULL REFERENCES school_library_items(item_id) ON DELETE CASCADE,
    audience  text        NOT NULL CHECK (audience IN ('all_teachers', 'department', 'teachers', 'classes', 'parents')),
    target_id bigint      NOT NULL DEFAULT 0 CHECK (target_id >= 0),
    shared_by bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    shared_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (item_id, audience, target_id),
    CHECK ((audience = 'all_teachers') = (target_id = 0))
);

-- Counts the library page shows that come from before Maple's records: the school's resources by kind, those shared
-- with departments and teachers, its multimedia, and one person's uploads (user_id; 0 for school-wide figures).
CREATE TABLE school_library_brought_forward (
    institution_id bigint NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    measure        text   NOT NULL CHECK (measure IN ('total', 'textbook', 'past_paper', 'lesson_plan', 'scheme_of_work',
                                                      'department', 'multimedia', 'shared_with_teachers', 'uploads')),
    user_id        bigint NOT NULL DEFAULT 0,
    amount         bigint NOT NULL CHECK (amount >= 0),
    PRIMARY KEY (institution_id, measure, user_id),
    CHECK ((measure = 'uploads') = (user_id > 0))
);

-- +goose Down
DROP TABLE school_library_brought_forward;
DROP TABLE school_library_shares;
DROP TABLE school_library_items;
DROP TABLE school_library_folders;
