package learning

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/setpapers"
	"github.com/O-Mario88/maple-online-School/api/internal/worknotes"
)

// Changing work after it is saved: a draft is finished or thrown away, and set work is corrected or withdrawn. Work a
// learner has handed in keeps what it is marked by, so no mark can come to mean something else.

var (
	errHandedIn      = errors.New("learners have handed the work in")
	errPastDue       = errors.New("the due time has passed")
	errStillSet      = errors.New("set work is withdrawn, never made a draft or deleted")
	errNotSet        = errors.New("the work is not set for anybody")
	errWithLearner   = errors.New("the work is back with the learner")
	errDeleteBlocked = errors.New("something else uses the work")
)

// standing is where saved work stands before it changes.
type standing struct {
	published, withdrawn bool
	due                  *time.Time
	handedIn             int64
}

func hold(ctx context.Context, tx pgx.Tx, author, id int64) (standing, error) {
	var s standing
	err := tx.QueryRow(ctx, `SELECT is_published, withdrawn_at IS NOT NULL, due_at, (SELECT count(*) FROM assessments_submission s WHERE s.assessment_id = a.id AND s.status <> 'in_progress')
		FROM assessments_assessment a WHERE id = $1 AND created_by_id = $2 FOR UPDATE`, id, author).Scan(&s.published, &s.withdrawn, &s.due, &s.handedIn)
	if errors.Is(err, pgx.ErrNoRows) {
		return s, ErrNotFound
	}
	if err != nil {
		return s, fmt.Errorf("read the work: %w", err)
	}
	return s, nil
}

// lateToSet says whether a due time that has passed would be given now. Work already set keeps the one it has.
func (s standing) lateToSet(in NewAssessment, now time.Time) bool {
	if in.DueAt == nil || !in.DueAt.Before(now.Add(-dueGrace)) {
		return false
	}
	unchanged := s.due != nil && s.due.Equal(*in.DueAt)
	return !unchanged || (in.IsPublished && !s.published)
}

// UpdateAssessment saves the author's changes to their own work. Publishing it now tells its learners as setting it does;
// a change to work already set tells those who haven't handed it in, and learners it newly reaches are told it is set.
func (s *PostgresStore) UpdateAssessment(ctx context.Context, id int64, in NewAssessment) (Assessment, error) {
	var out Assessment
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		was, err := hold(ctx, tx, in.CreatedBy, id)
		if err != nil {
			return err
		}
		if was.published && !in.IsPublished {
			return errStillSet
		}
		if was.lateToSet(in, time.Now()) {
			return errPastDue
		}
		if err := mayUse(ctx, tx, q, in); err != nil {
			return err
		}
		if err := setpapers.MayChange(ctx, tx, id, in.Paper, in.DueAt); err != nil {
			return err
		}
		if in, err = forPaper(ctx, tx, in); err != nil {
			return err
		}
		if was.handedIn > 0 {
			if err := keepsMarking(ctx, tx, id, in); err != nil {
				return err
			}
		}
		had, err := reached(ctx, tx, id)
		if err != nil {
			return err
		}
		said, err := says(ctx, tx, id, in)
		if err != nil {
			return err
		}
		if err := rewrite(ctx, tx, q, id, in, was.handedIn > 0); err != nil {
			return err
		}
		if err := keepChoices(ctx, tx, id, in); err != nil {
			return err
		}
		if in.IsPublished {
			if err := tellOfChange(ctx, tx, q, id, was, had, said); err != nil {
				return err
			}
		}
		row, err := q.GetOwnAssessment(ctx, dbgen.GetOwnAssessmentParams{ID: id, Author: pgtype.Int8{Int64: in.CreatedBy, Valid: true}})
		if err != nil {
			return fmt.Errorf("read the work back: %w", err)
		}
		out = toAssessment(dbgen.ListVisibleAssessmentsRow(row))
		if in.IsPublished {
			now, err := reached(ctx, tx, id)
			if err != nil {
				return err
			}
			total := int64(len(now))
			out.LearnersReached = &total
		}
		return nil
	})
	if err != nil {
		return Assessment{}, err
	}
	list := []Assessment{out}
	if err := s.attachParts(ctx, list, nil, true); err != nil {
		return Assessment{}, err
	}
	return list[0], nil
}

// keepsMarking refuses a change to what handed-in work is marked by: its marks, format, rubric, curriculum and classes.
// More classes can be added.
func keepsMarking(ctx context.Context, tx pgx.Tx, id int64, in NewAssessment) error {
	var changed bool
	if err := tx.QueryRow(ctx, `
		SELECT a.max_score <> $2::numeric OR a.type <> $3
		       OR COALESCE(a.builder_config -> 'format', $4::jsonb -> 'format', 'null') <> COALESCE($4::jsonb -> 'format', 'null')
		       OR (SELECT COALESCE(jsonb_agg(l - 'id' ORDER BY n), '[]') FROM jsonb_array_elements(COALESCE(NULLIF(a.builder_config -> 'rubric', 'null'), '[]')) WITH ORDINALITY t(l, n))
		          <> (SELECT COALESCE(jsonb_agg(l - 'id' ORDER BY n), '[]') FROM jsonb_array_elements(COALESCE(NULLIF($4::jsonb -> 'rubric', 'null'), '[]')) WITH ORDINALITY t(l, n))
		       OR COALESCE(a.builder_config -> 'curriculum', 'null') <> COALESCE($4::jsonb -> 'curriculum', 'null')
		       OR EXISTS (SELECT 1 FROM assessment_classes c WHERE c.assessment_id = a.id
		                    AND NOT COALESCE(c.space_id = ANY($5::bigint[]), false) AND NOT COALESCE(c.class_id = ANY($6::bigint[]), false))
		FROM assessments_assessment a WHERE a.id = $1`,
		id, in.MaxScore, in.Type, string(in.config()), some(in.Spaces), some(in.SchoolClasses)).Scan(&changed); err != nil {
		return fmt.Errorf("compare the work's marking: %w", err)
	}
	if changed {
		return errHandedIn
	}
	return nil
}

// says reports whether the change is one the work's learners would read: its title, instructions, times, time limit or files.
func says(ctx context.Context, tx pgx.Tx, id int64, in NewAssessment) (bool, error) {
	var changed bool
	var opens *time.Time
	if in.Paper != nil {
		opens = in.Paper.OpensAt
	}
	err := tx.QueryRow(ctx, `SELECT title <> $2 OR opens_at IS DISTINCT FROM $6 OR instructions <> $3 OR due_at IS DISTINCT FROM $4 OR time_limit_minutes IS DISTINCT FROM $7
		OR COALESCE(builder_config -> 'attachments', '[]') <> COALESCE($5::jsonb -> 'attachments', '[]')
		FROM assessments_assessment WHERE id = $1`, id, in.Title, in.Instructions, in.DueAt, string(in.config()), opens, in.TimeLimit).Scan(&changed)
	if err != nil {
		return false, fmt.Errorf("compare what the learners read: %w", err)
	}
	return changed, nil
}

// rewrite saves the work as sent. Once it is handed in, only its classes can grow; its curriculum and rubric stand.
func rewrite(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, id int64, in NewAssessment, handedIn bool) error {
	var paper *int64
	var opens *time.Time
	var timed bool
	if in.Paper != nil {
		paper, opens, timed = &in.Paper.ID, in.Paper.OpensAt, in.Paper.Timed
	}
	if _, err := tx.Exec(ctx, `UPDATE assessments_assessment SET title = $2, instructions = $3, type = $4, max_score = $5, due_at = $6, builder_config = $7::jsonb,
			practice_paper_id = $9, opens_at = $10, paper_timed = $11, is_published = $8, withdrawn_at = CASE WHEN $8 THEN NULL ELSE withdrawn_at END WHERE id = $1`,
		id, in.Title, in.Instructions, in.Type, in.MaxScore, in.DueAt, string(in.config()), in.IsPublished, paper, opens, timed); err != nil {
		return fmt.Errorf("save the work: %w", err)
	}
	if paper != nil {
		if err := setpapers.Retime(ctx, tx, id); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM assessment_classes WHERE assessment_id = $1`, id); err != nil {
		return fmt.Errorf("clear the work's classes: %w", err)
	}
	if err := setClasses(ctx, q, id, in); err != nil {
		return err
	}
	if handedIn {
		return nil
	}
	for _, kept := range []string{`DELETE FROM assessment_rubric_lines WHERE assessment_id = $1`, `DELETE FROM assessment_outcomes WHERE assessment_id = $1`,
		`UPDATE assessments_assessment SET topic_id = NULL, term_id = NULL WHERE id = $1`} {
		if _, err := tx.Exec(ctx, kept, id); err != nil {
			return fmt.Errorf("clear the work's alignment: %w", err)
		}
	}
	_, _, err := align(ctx, q, id, in.Alignment)
	return err
}

func tellOfChange(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, id int64, was standing, had []int64, said bool) error {
	now, err := reached(ctx, tx, id)
	if err != nil {
		return err
	}
	if len(now) == 0 {
		return ErrNobodyReached
	}
	done, err := handedInBy(ctx, tx, id)
	if err != nil {
		return err
	}
	if !was.published {
		return worknotes.SetFor(ctx, q, id, done)
	}
	if err := worknotes.SetFor(ctx, q, id, had); err != nil {
		return err
	}
	if !said {
		return nil
	}
	return worknotes.Changed(ctx, q, id, append(without(now, had), done...))
}

// Withdraw takes set work back. Learners who hadn't handed it in are told why and stop seeing it; the others keep it.
func (s *PostgresStore) Withdraw(ctx context.Context, author, id int64, reason string) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		was, err := hold(ctx, tx, author, id)
		if err != nil {
			return err
		}
		if !was.published {
			return errNotSet
		}
		if _, err := tx.Exec(ctx, `UPDATE assessments_assessment SET is_published = false, withdrawn_at = now() WHERE id = $1`, id); err != nil {
			return fmt.Errorf("withdraw the work: %w", err)
		}
		if err := setpapers.Release(ctx, tx, id); err != nil {
			return err
		}
		done, err := handedInBy(ctx, tx, id)
		if err != nil {
			return err
		}
		return worknotes.Withdrawn(ctx, s.q.WithTx(tx), id, done, reason)
	})
}

// DeleteDraft throws away work that was never set for anybody.
func (s *PostgresStore) DeleteDraft(ctx context.Context, author, id int64) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		was, err := hold(ctx, tx, author, id)
		if err != nil {
			return err
		}
		if was.published || was.withdrawn || was.handedIn > 0 {
			return errStillSet
		}
		var used bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM resources_contentitem WHERE assignment_id = $1)
			OR EXISTS (SELECT 1 FROM intelligence_studytask WHERE linked_assessment_id = $1) OR EXISTS (SELECT 1 FROM assessments_submission WHERE assessment_id = $1)`, id).Scan(&used); err != nil {
			return fmt.Errorf("see what uses the draft: %w", err)
		}
		if used {
			return errDeleteBlocked
		}
		if _, err := tx.Exec(ctx, `DELETE FROM assessments_question WHERE assessment_id = $1`, id); err != nil {
			return fmt.Errorf("delete the draft's questions: %w", err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM assessments_assessment WHERE id = $1`, id); err != nil {
			return fmt.Errorf("delete the draft: %w", err)
		}
		return nil
	})
}

// reached is who the work's classes reach now.
func reached(ctx context.Context, tx pgx.Tx, id int64) ([]int64, error) {
	return people(ctx, tx, `
		SELECT l.student_id FROM assessment_classes t JOIN class_space_learners l ON l.space_id = t.space_id WHERE t.assessment_id = $1
		UNION SELECT e.student_id FROM assessment_classes t JOIN classes_classenrollment e ON e.enrolled_class_id = t.class_id AND e.status = 'active' WHERE t.assessment_id = $1`, id)
}

// handedInBy is who has handed the work in and doesn't have it back for changes.
func handedInBy(ctx context.Context, tx pgx.Tx, id int64) ([]int64, error) {
	return people(ctx, tx, `SELECT DISTINCT student_id FROM assessments_submission WHERE assessment_id = $1 AND status NOT IN ('in_progress', 'returned')`, id)
}

func people(ctx context.Context, tx pgx.Tx, query string, id int64) ([]int64, error) {
	rows, err := tx.Query(ctx, query, id)
	if err != nil {
		return nil, fmt.Errorf("read the work's learners: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, fmt.Errorf("read the work's learners: %w", err)
	}
	return ids, nil
}

// without is those in list who are not in others.
func without(list, others []int64) []int64 {
	seen := make(map[int64]bool, len(others))
	for _, id := range others {
		seen[id] = true
	}
	out := make([]int64, 0, len(list))
	for _, id := range list {
		if !seen[id] {
			out = append(out, id)
		}
	}
	return out
}

// some is a list the database reads as empty, never as null.
func some(ids []int64) []int64 {
	if ids == nil {
		return []int64{}
	}
	return ids
}

// notPaper refuses one mark for a past paper, which has marks for each of its questions.
func notPaper(ctx context.Context, tx pgx.Tx, submission int64) error {
	var paper bool
	if err := tx.QueryRow(ctx, `SELECT a.practice_paper_id IS NOT NULL FROM assessments_submission s JOIN assessments_assessment a ON a.id = s.assessment_id WHERE s.id = $1`, submission).Scan(&paper); err != nil {
		return fmt.Errorf("read what the work is: %w", err)
	}
	if paper {
		return setpapers.ErrPaper
	}
	return nil
}

// notReturned refuses a mark for work that is back with its learner for changes.
func notReturned(ctx context.Context, tx pgx.Tx, submission int64) error {
	var back bool
	if err := tx.QueryRow(ctx, `SELECT status = 'returned' FROM assessments_submission WHERE id = $1`, submission).Scan(&back); err != nil {
		return fmt.Errorf("read where the work stands: %w", err)
	}
	if back {
		return errWithLearner
	}
	return nil
}
