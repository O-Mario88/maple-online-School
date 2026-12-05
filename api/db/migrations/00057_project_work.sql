-- +goose Up
-- Project Work (docs/curriculum-cbc.md, phase 5b; specification §29, 76). A project is an activity of kind 'project':
-- it keeps the activity's class, subject, curriculum mapping, rubric and status, and adds a brief (type, objectives,
-- duration, safety, reflection), milestones, and the teams that carry it out. A team is one learner, or a group a
-- teacher forms; each member keeps an attempt of their own, so the rubric assesses every member individually and a
-- group's success is never every member's achievement. Every teacher review is kept.

ALTER TABLE learning_activities DROP CONSTRAINT learning_activities_kind_check;
ALTER TABLE learning_activities ADD CONSTRAINT learning_activities_kind_check CHECK (kind IN ('integration', 'project'));

ALTER TABLE competency_evidence DROP CONSTRAINT competency_evidence_source_kind_check;
ALTER TABLE competency_evidence ADD CONSTRAINT competency_evidence_source_kind_check
    CHECK (source_kind IN ('activity_of_integration', 'project'));

-- A project's brief. The activity's scenario is its problem statement, supporting information its background,
-- expected output its deliverable and materials its required resources.
CREATE TABLE project_briefs (
    activity_id       bigint   PRIMARY KEY REFERENCES learning_activities(id) ON DELETE CASCADE,
    project_type      text     NOT NULL CHECK (project_type IN ('research', 'community', 'scientific_investigation',
                                   'entrepreneurship', 'agricultural', 'technology_design', 'creative_arts', 'environmental')),
    grouping          text     NOT NULL CHECK (grouping IN ('individual', 'group')),
    group_size        smallint CHECK (group_size IS NULL OR group_size BETWEEN 2 AND 8),
    objectives        text[]   NOT NULL DEFAULT '{}' CHECK (cardinality(objectives) <= 8),
    weeks             smallint CHECK (weeks IS NULL OR weeks BETWEEN 1 AND 40),
    safety            text     NOT NULL DEFAULT '' CHECK (length(safety) <= 2000),
    reflection_prompt text     NOT NULL DEFAULT '' CHECK (length(reflection_prompt) <= 1000),
    proposal_required boolean  NOT NULL DEFAULT true,
    CHECK ((grouping = 'group') = (group_size IS NOT NULL))
);

-- A project's milestones, in order: what the team hands in at each and the kind of evidence it is, in their own
-- words until uploads can be signed (photographs, sketches and video wait for that).
CREATE TABLE project_milestones (
    id            bigserial PRIMARY KEY,
    activity_id   bigint   NOT NULL REFERENCES learning_activities(id) ON DELETE CASCADE,
    position      smallint NOT NULL CHECK (position BETWEEN 1 AND 12),
    title         text     NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
    description   text     NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
    evidence_kind text     NOT NULL CHECK (evidence_kind IN ('research_notes', 'observation_records', 'design_description',
                               'data_calculations', 'progress_report', 'presentation_notes')),
    due_on        date,
    UNIQUE (activity_id, position)
);

-- A team carrying out a project: one learner, or a group a teacher formed. The proposal, the milestones' work and
-- the final report are the team's.
CREATE TABLE project_teams (
    id                    bigserial PRIMARY KEY,
    activity_id           bigint      NOT NULL REFERENCES learning_activities(id) ON DELETE CASCADE,
    name                  text        NOT NULL DEFAULT '' CHECK (length(name) <= 80),
    status                text        NOT NULL CHECK (status IN ('planning', 'proposal_submitted', 'active', 'final_submitted', 'completed')),
    proposal_title        text        NOT NULL DEFAULT '' CHECK (length(proposal_title) <= 200),
    proposal_aim          text        NOT NULL DEFAULT '' CHECK (length(proposal_aim) <= 2000),
    proposal_method       text        NOT NULL DEFAULT '' CHECK (length(proposal_method) <= 4000),
    proposal_resources    text        NOT NULL DEFAULT '' CHECK (length(proposal_resources) <= 2000),
    proposal_submitted_at timestamptz,
    proposal_approved_at  timestamptz,
    final_report          text        NOT NULL DEFAULT '' CHECK (length(final_report) <= 20000),
    final_submitted_at    timestamptz,
    final_submissions     integer     NOT NULL DEFAULT 0,
    created_by            bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now(),
    CHECK (status NOT IN ('final_submitted', 'completed') OR final_submitted_at IS NOT NULL)
);
CREATE INDEX project_teams_activity ON project_teams (activity_id);
CREATE INDEX project_teams_waiting ON project_teams (updated_at) WHERE status IN ('proposal_submitted', 'final_submitted');

-- A team's members. Each has their own attempt (their view of each criterion, their reflection, their assessment),
-- their responsibility, and their own record of what they contributed.
CREATE TABLE project_team_members (
    team_id        bigint      NOT NULL REFERENCES project_teams(id) ON DELETE CASCADE,
    learner_id     bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    attempt_id     bigint      NOT NULL UNIQUE REFERENCES activity_attempts(id) ON DELETE CASCADE,
    responsibility text        NOT NULL DEFAULT '' CHECK (length(responsibility) <= 300),
    contribution   text        NOT NULL DEFAULT '' CHECK (length(contribution) <= 4000),
    joined_at      timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (team_id, learner_id)
);
CREATE INDEX project_team_members_learner ON project_team_members (learner_id);

-- A team's work on a milestone.
CREATE TABLE project_milestone_work (
    team_id      bigint      NOT NULL REFERENCES project_teams(id) ON DELETE CASCADE,
    milestone_id bigint      NOT NULL REFERENCES project_milestones(id) ON DELETE CASCADE,
    status       text        NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'accepted', 'needs_work')),
    evidence     text        NOT NULL DEFAULT '' CHECK (length(evidence) <= 8000),
    saved_by     bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    saved_at     timestamptz NOT NULL DEFAULT now(),
    submitted_at timestamptz,
    PRIMARY KEY (team_id, milestone_id),
    CHECK (status = 'in_progress' OR submitted_at IS NOT NULL)
);
CREATE INDEX project_milestone_work_waiting ON project_milestone_work (submitted_at) WHERE status = 'submitted';

-- A team's project journal: dated entries by its members, read by the team and its teachers.
CREATE TABLE project_journal_entries (
    id         bigserial PRIMARY KEY,
    team_id    bigint      NOT NULL REFERENCES project_teams(id) ON DELETE CASCADE,
    learner_id bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    body       text        NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX project_journal_entries_team ON project_journal_entries (team_id, created_at);

-- Every review a teacher makes of a team's proposal, a milestone or the final report, kept.
CREATE TABLE project_reviews (
    id           bigserial PRIMARY KEY,
    team_id      bigint      NOT NULL REFERENCES project_teams(id) ON DELETE CASCADE,
    stage        text        NOT NULL CHECK (stage IN ('proposal', 'milestone', 'final')),
    milestone_id bigint      REFERENCES project_milestones(id) ON DELETE CASCADE,
    decision     text        NOT NULL CHECK (decision IN ('approved', 'returned', 'accepted', 'needs_work')),
    feedback     text        NOT NULL DEFAULT '' CHECK (length(feedback) <= 5000),
    reviewer_id  bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    reviewed_at  timestamptz NOT NULL DEFAULT now(),
    CHECK ((stage = 'milestone') = (milestone_id IS NOT NULL)),
    CHECK (CASE stage WHEN 'proposal' THEN decision IN ('approved', 'returned')
                      WHEN 'milestone' THEN decision IN ('accepted', 'needs_work')
                      ELSE decision = 'returned' END)
);
CREATE INDEX project_reviews_team ON project_reviews (team_id, reviewed_at);

-- +goose Down
DROP TABLE project_reviews;
DROP TABLE project_journal_entries;
DROP TABLE project_milestone_work;
DROP TABLE project_team_members;
DROP TABLE project_teams;
DROP TABLE project_milestones;
DROP TABLE project_briefs;
DELETE FROM competency_evidence WHERE source_kind = 'project';
ALTER TABLE competency_evidence DROP CONSTRAINT competency_evidence_source_kind_check;
ALTER TABLE competency_evidence ADD CONSTRAINT competency_evidence_source_kind_check CHECK (source_kind IN ('activity_of_integration'));
DELETE FROM learning_activities WHERE kind = 'project';
ALTER TABLE learning_activities DROP CONSTRAINT learning_activities_kind_check;
ALTER TABLE learning_activities ADD CONSTRAINT learning_activities_kind_check CHECK (kind = 'integration');
