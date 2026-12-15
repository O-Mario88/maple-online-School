-- +goose Up
-- School Network's shared content (docs/school-network.md): posts, teacher questions and learners'
-- answers, reactions, comments, reports and school follows. Every post has a scope, and the API only
-- shows a post to people its scope allows: a class, one level in one school, one level across Maple,
-- the teacher network, or everyone (a verified school's official posts).

CREATE TABLE net_posts (
    id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    author_id         bigint  NOT NULL REFERENCES accounts_user(id),
    -- Set when the post is a school's official one (posted by its leader or registrar).
    author_school_id  bigint  REFERENCES institutions_institution(id),
    kind              text    NOT NULL CHECK (kind IN ('post', 'question', 'project', 'idea', 'resource', 'event', 'vacancy')),
    scope             text    NOT NULL CHECK (scope IN ('class', 'school_level', 'maple_level', 'teachers', 'public')),
    class_id          bigint  REFERENCES classes_class(id),
    school_id         bigint  REFERENCES institutions_institution(id),
    level_id          bigint  REFERENCES curriculum_classlevel(id),
    subject           text    NOT NULL DEFAULT '' CHECK (length(subject) <= 60),
    title             text    NOT NULL DEFAULT '' CHECK (length(title) <= 160),
    body              text    NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
    -- A question's answers: seen only by the teacher, by those who have answered, or by everyone in scope.
    answers_visible   text    NOT NULL DEFAULT 'after_answer' CHECK (answers_visible IN ('teacher_only', 'after_answer', 'open')),
    due_at            timestamptz,
    images            uuid[]  NOT NULL DEFAULT '{}',
    resource_media    uuid    REFERENCES media_files(id),
    resource_name     text    NOT NULL DEFAULT '',
    resource_size     text    NOT NULL DEFAULT '',
    resource_kind     text    NOT NULL DEFAULT '',
    status            text    NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'pending', 'removed')),
    created_at        timestamptz NOT NULL DEFAULT now(),
    CHECK (scope <> 'class' OR class_id IS NOT NULL),
    CHECK (scope <> 'school_level' OR (school_id IS NOT NULL AND level_id IS NOT NULL)),
    CHECK (scope <> 'maple_level' OR level_id IS NOT NULL),
    CHECK (scope <> 'public' OR author_school_id IS NOT NULL)
);
CREATE INDEX net_posts_recent ON net_posts (created_at DESC) WHERE status = 'published';
CREATE INDEX net_posts_level ON net_posts (level_id) WHERE level_id IS NOT NULL;

-- One answer per learner per question, with the teacher's feedback on it.
CREATE TABLE net_answers (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    post_id      bigint NOT NULL REFERENCES net_posts(id),
    learner_id   bigint NOT NULL REFERENCES accounts_user(id),
    body         text   NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
    helpful      boolean NOT NULL DEFAULT false,
    feedback     text   NOT NULL DEFAULT '' CHECK (length(feedback) <= 2000),
    feedback_at  timestamptz,
    created_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (post_id, learner_id)
);

CREATE TABLE net_reactions (
    post_id    bigint NOT NULL REFERENCES net_posts(id),
    user_id    bigint NOT NULL REFERENCES accounts_user(id),
    kind       text   NOT NULL CHECK (kind IN ('like', 'helpful', 'save')),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (post_id, user_id, kind)
);

CREATE TABLE net_comments (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    post_id    bigint NOT NULL REFERENCES net_posts(id),
    user_id    bigint NOT NULL REFERENCES accounts_user(id),
    body       text   NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
    status     text   NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'pending', 'removed')),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX net_comments_post ON net_comments (post_id, created_at);

-- A report hides the post from its reporter at once and joins the moderation queue.
CREATE TABLE net_reports (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    post_id     bigint NOT NULL REFERENCES net_posts(id),
    reporter_id bigint NOT NULL REFERENCES accounts_user(id),
    reason      text   NOT NULL CHECK (length(reason) BETWEEN 3 AND 200),
    status      text   NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (post_id, reporter_id)
);

CREATE TABLE net_follows (
    user_id    bigint NOT NULL REFERENCES accounts_user(id),
    school_id  bigint NOT NULL REFERENCES institutions_institution(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, school_id)
);

-- +goose Down
DROP TABLE net_follows;
DROP TABLE net_reports;
DROP TABLE net_comments;
DROP TABLE net_reactions;
DROP TABLE net_answers;
DROP TABLE net_posts;
