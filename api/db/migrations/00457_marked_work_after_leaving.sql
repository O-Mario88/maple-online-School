-- +goose Up
-- Marked work stays with the school that marked it after the learner has left (acceptance audit A72). Work assessed by
-- the staff of another school is that school's, though the activity is one of Maple's that both use.
-- +goose StatementBegin
CREATE FUNCTION activity_marked_at(attempt bigint, school bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (SELECT 1 FROM activity_attempts at JOIN activity_assessments x ON x.attempt_id = at.id
                   JOIN institutions_institutionmembership m ON m.user_id = x.assessor_id AND m.institution_id = school
                   WHERE at.id = attempt AND at.status = 'assessed')
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION activity_marked_at(bigint, bigint);
