-- +goose Up
-- Teach › Library (Dec 2026): a teacher's Resource Library. Its files are library items
-- (resources_contentitem) the teacher uploaded, with their bytes in library_files; this adds what the
-- page needs around them: folders (the teacher's own, their school department's and their classes'),
-- folders and files shared with colleagues, favourites, co-teaching collections, opens and downloads,
-- and a file's subject, level, tags and preview. Deleting a file archives its item (archived_at), which
-- is the Trash.

-- A teacher's files are worksheets, slides, spreadsheets, pictures and videos as well as PDFs. Only PDFs
-- reach learners: the library refuses to share any other file with a class or school (internal/library).
ALTER TABLE library_files DROP CONSTRAINT library_files_content_type_check;
ALTER TABLE library_files ADD CONSTRAINT library_files_content_type_check CHECK (content_type IN (
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'image/png', 'image/jpeg', 'video/mp4'));
ALTER TABLE library_files DROP CONSTRAINT library_files_size_bytes_check;
ALTER TABLE library_files ADD CONSTRAINT library_files_size_bytes_check CHECK (size_bytes BETWEEN 1 AND 209715200);
-- The name the file was uploaded with ("Algebra Worksheet 1.docx"); empty for files uploaded before.
ALTER TABLE library_files ADD COLUMN file_name text NOT NULL DEFAULT '' CHECK (char_length(file_name) <= 200);

-- A folder. 'mine' folders are the teacher's own; 'department' folders belong to a school department
-- (institution) and every staff member of it sees them; 'class' folders belong to one of the teacher's
-- class spaces. Folders nest. files_brought_forward counts files the folder held before Maple kept its
-- records, so its count can be shown without inventing files.
CREATE TABLE teacher_library_folders (
    id                    bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_id              bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    parent_id             bigint      REFERENCES teacher_library_folders(id) ON DELETE CASCADE,
    section               text        NOT NULL CHECK (section IN ('mine', 'department', 'class')),
    institution_id        bigint      REFERENCES institutions_institution(id) ON DELETE CASCADE,
    class_space_id        bigint      REFERENCES teacher_class_spaces(id) ON DELETE CASCADE,
    name                  text        NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
    -- How the folder is drawn: its colour and the badge on it.
    color                 text        NOT NULL DEFAULT 'yellow' CHECK (color IN ('blue', 'yellow')),
    badge                 text        NOT NULL DEFAULT 'notes' CHECK (badge IN ('notes', 'slides', 'pdf', 'revision')),
    files_brought_forward int         NOT NULL DEFAULT 0 CHECK (files_brought_forward >= 0),
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now(),
    CHECK ((section = 'department') = (institution_id IS NOT NULL)),
    CHECK ((section = 'class') = (class_space_id IS NOT NULL)),
    CHECK (parent_id IS NULL OR parent_id <> id)
);
CREATE INDEX teacher_library_folders_owner ON teacher_library_folders (owner_id, section, parent_id);
CREATE INDEX teacher_library_folders_school ON teacher_library_folders (institution_id) WHERE institution_id IS NOT NULL;

-- The files a folder holds. A file may sit in more than one folder.
CREATE TABLE teacher_library_folder_items (
    folder_id bigint      NOT NULL REFERENCES teacher_library_folders(id) ON DELETE CASCADE,
    item_id   uuid        NOT NULL REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    added_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (folder_id, item_id)
);
CREATE INDEX teacher_library_folder_items_item ON teacher_library_folder_items (item_id);

-- Folders a teacher shared with a colleague ("Shared with Me" on the colleague's page).
CREATE TABLE teacher_library_folder_shares (
    folder_id bigint      NOT NULL REFERENCES teacher_library_folders(id) ON DELETE CASCADE,
    user_id   bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    shared_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (folder_id, user_id)
);
CREATE INDEX teacher_library_folder_shares_user ON teacher_library_folder_shares (user_id);

-- Colleagues a file is shared with (its "Shared with" faces).
CREATE TABLE teacher_library_item_shares (
    item_id   uuid        NOT NULL REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    user_id   bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    shared_by bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    shared_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (item_id, user_id)
);
CREATE INDEX teacher_library_item_shares_user ON teacher_library_item_shares (user_id);

CREATE TABLE teacher_library_favorites (
    user_id    bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    item_id    uuid        NOT NULL REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, item_id)
);

-- A co-teaching collection: resources a group of teachers keep together. resources_brought_forward counts
-- resources it held before Maple kept its records.
CREATE TABLE teacher_library_collections (
    id                        bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_id                  bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    title                     text        NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
    icon                      text        NOT NULL DEFAULT 'people' CHECK (icon IN ('people', 'book', 'upload', 'sparkle')),
    color                     text        NOT NULL DEFAULT 'blue' CHECK (color IN ('blue', 'green', 'amber')),
    resources_brought_forward int         NOT NULL DEFAULT 0 CHECK (resources_brought_forward >= 0),
    created_at                timestamptz NOT NULL DEFAULT now()
);

-- Who is in a collection; its owner is a member too.
CREATE TABLE teacher_library_collection_members (
    collection_id bigint      NOT NULL REFERENCES teacher_library_collections(id) ON DELETE CASCADE,
    user_id       bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    joined_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (collection_id, user_id)
);
CREATE INDEX teacher_library_collection_members_user ON teacher_library_collection_members (user_id);

CREATE TABLE teacher_library_collection_items (
    collection_id bigint      NOT NULL REFERENCES teacher_library_collections(id) ON DELETE CASCADE,
    item_id       uuid        NOT NULL REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    added_by      bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    added_at      timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (collection_id, item_id)
);

-- Each download of a file, for Popular Resources.
-- Each time someone opens or downloads a file: Popular Resources counts downloads, and the page shows
-- the file a teacher opened last.
CREATE TABLE teacher_library_activity (
    id      bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    item_id uuid        NOT NULL REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    user_id bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    kind    text        NOT NULL CHECK (kind IN ('open', 'download')),
    at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX teacher_library_activity_item ON teacher_library_activity (item_id, kind);
CREATE INDEX teacher_library_activity_user ON teacher_library_activity (user_id, at DESC);

-- The folder a teacher was last in, where the page opens next time.
CREATE TABLE teacher_library_last_folder (
    user_id   bigint      PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    folder_id bigint      NOT NULL REFERENCES teacher_library_folders(id) ON DELETE CASCADE,
    at        timestamptz NOT NULL DEFAULT now()
);

-- What the Resource Library shows about a file beyond its library item: its subject and level as the
-- teacher wrote them, its tags, and the first lines of the file for the preview.
CREATE TABLE teacher_library_item_details (
    item_id       uuid   PRIMARY KEY REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    subject       text   NOT NULL DEFAULT '' CHECK (char_length(subject) <= 80),
    level         text   NOT NULL DEFAULT '' CHECK (char_length(level) <= 40),
    tags          text[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 10),
    preview_lines text[] NOT NULL DEFAULT '{}' CHECK (cardinality(preview_lines) <= 8)
);

-- +goose Down
DROP TABLE teacher_library_item_details;
DROP TABLE teacher_library_last_folder;
DROP TABLE teacher_library_activity;
DROP TABLE teacher_library_collection_items;
DROP TABLE teacher_library_collection_members;
DROP TABLE teacher_library_collections;
DROP TABLE teacher_library_favorites;
DROP TABLE teacher_library_item_shares;
DROP TABLE teacher_library_folder_shares;
DROP TABLE teacher_library_folder_items;
DROP TABLE teacher_library_folders;
ALTER TABLE library_files DROP COLUMN file_name;
ALTER TABLE library_files DROP CONSTRAINT library_files_size_bytes_check;
ALTER TABLE library_files ADD CONSTRAINT library_files_size_bytes_check CHECK (size_bytes BETWEEN 1 AND 52428800);
ALTER TABLE library_files DROP CONSTRAINT library_files_content_type_check;
ALTER TABLE library_files ADD CONSTRAINT library_files_content_type_check CHECK (content_type = 'application/pdf');
