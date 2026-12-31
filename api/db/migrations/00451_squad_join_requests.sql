-- +goose Up
-- A learner may ask to join a study squad of their class, and the class's teacher answers (Edwin, 31 December 2026).
-- Asking puts nobody in the squad. One request to a squad is open for a learner at a time.
CREATE TABLE study_squad_join_requests (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    squad_id    bigint NOT NULL REFERENCES study_squads(id) ON DELETE CASCADE,
    learner_id  bigint NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'declined', 'withdrawn')),
    asked_at    timestamptz NOT NULL DEFAULT now(),
    answered_at timestamptz,
    answered_by bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    word        text NOT NULL DEFAULT '' CHECK (length(word) <= 300)
);
CREATE UNIQUE INDEX study_squad_join_requests_open ON study_squad_join_requests (squad_id, learner_id) WHERE status = 'open';
CREATE INDEX study_squad_join_requests_squad ON study_squad_join_requests (squad_id, asked_at DESC);
CREATE INDEX study_squad_join_requests_learner ON study_squad_join_requests (learner_id, asked_at DESC);
CREATE INDEX study_squad_join_requests_by ON study_squad_join_requests (answered_by) WHERE answered_by IS NOT NULL;

-- Whether a learner of the squad's class may ask to join it: 'asked' once they have, 'not_now' for the rest of the day
-- their teacher said so, 'may', or 'no' for one who is in it or invited to it, and for a squad that is full or has no
-- teacher.
-- +goose StatementBegin
CREATE FUNCTION squad_asking(squad bigint, learner bigint) RETURNS text LANGUAGE sql STABLE AS $$
    SELECT CASE
        WHEN EXISTS (SELECT 1 FROM study_squad_standing_members m WHERE m.squad_id = s.id AND m.user_id = learner) THEN 'no'
        WHEN EXISTS (SELECT 1 FROM study_squad_join_requests j WHERE j.squad_id = s.id AND j.learner_id = learner AND j.status = 'open') THEN 'asked'
        WHEN EXISTS (SELECT 1 FROM study_squad_join_requests j WHERE j.squad_id = s.id AND j.learner_id = learner AND j.status = 'declined'
             AND (j.answered_at AT TIME ZONE 'Africa/Kampala')::date = (now() AT TIME ZONE 'Africa/Kampala')::date) THEN 'not_now'
        WHEN EXISTS (SELECT 1 FROM study_squad_invitations i WHERE i.squad_id = s.id AND i.learner_id = learner AND i.status = 'open'
             AND i.respond_by >= (now() AT TIME ZONE 'Africa/Kampala')::date)
          OR (SELECT count(*) FROM study_squad_standing_members m WHERE m.squad_id = s.id) >= s.max_members
          OR NOT EXISTS (SELECT 1 FROM classes_class c WHERE c.id = s.class_id AND c.teacher_id IS NOT NULL) THEN 'no'
        ELSE 'may' END
      FROM study_squads s WHERE s.id = squad
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION squad_asking(bigint, bigint);
DROP TABLE study_squad_join_requests;
