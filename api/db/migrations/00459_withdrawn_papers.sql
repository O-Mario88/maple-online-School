-- +goose Up
-- The day a practice paper was withdrawn, so a learner who sat it reads why it can't be sat again (acceptance audit A45).
ALTER TABLE practice_papers ADD COLUMN withdrawn_at timestamptz;

-- +goose StatementBegin
CREATE FUNCTION practice_paper_withdrawn() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.withdrawn_at := CASE WHEN NEW.published THEN NULL ELSE now() END;
    RETURN NEW;
END $$;
-- +goose StatementEnd

CREATE TRIGGER practice_papers_withdrawn BEFORE UPDATE OF published ON practice_papers
    FOR EACH ROW WHEN (OLD.published IS DISTINCT FROM NEW.published) EXECUTE FUNCTION practice_paper_withdrawn();

-- +goose Down
DROP TRIGGER practice_papers_withdrawn ON practice_papers;
DROP FUNCTION practice_paper_withdrawn();
ALTER TABLE practice_papers DROP COLUMN withdrawn_at;
