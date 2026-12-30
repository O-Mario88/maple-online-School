package studyrecs

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// Planned is study set as part of a teacher's follow-up plan for a piece of assessed work. It is written inside the
// plan's own transaction, so the plan and what it sets stand or fall together.
type Planned struct {
	Tx          pgx.Tx
	Teacher     int64
	TeacherName string
	// Plan is the follow-up plan the study belongs to.
	Plan int64
	// Notify is whether the learner is told.
	Notify bool
	// InPlan is whether the study is in the learner's My Plan; off it, the study is on Page, the page of the work it follows.
	InPlan bool
	Page   string
}

// Refusal is a request the teacher can put right, in the words to show them.
type Refusal string

func (r Refusal) Error() string { return string(r) }

// refused turns this package's own refusals into one the caller can show.
func refused(err error) error {
	var in inputError
	if errors.As(err, &in) {
		return Refusal(in)
	}
	return err
}

// PublishPlanned sets one recommendation of a follow-up plan and answers its id. The rules are the same as for any
// recommendation: only a learner in a class of this teacher's is given study, and not the same study twice.
func PublishPlanned(ctx context.Context, p Planned, key string, in Input) (int64, error) {
	return within(ctx, p.Tx, p.Teacher, p.TeacherName, key, setting{plan: p.Plan, notify: p.Notify, hidden: !p.InPlan, page: p.Page}, in)
}

// SetWithin sets one recommendation of no plan in the caller's transaction, tells its learners, and answers its id.
func SetWithin(ctx context.Context, tx pgx.Tx, teacher int64, teacherName, key string, in Input) (int64, error) {
	return within(ctx, tx, teacher, teacherName, key, setting{notify: true}, in)
}

func within(ctx context.Context, tx pgx.Tx, teacher int64, teacherName, key string, how setting, in Input) (int64, error) {
	if err := in.validate(); err != nil {
		return 0, refused(err)
	}
	out, err := publishIn(ctx, tx, teacher, teacherName, key, how, in)
	switch {
	case errors.Is(err, errNobody):
		if len(out.Excluded) > 0 {
			return 0, Refusal(out.Excluded[0].Reason)
		}
		return 0, Refusal(notInYourClasses)
	case errors.Is(err, errRetried):
		return 0, Refusal("This study is already set. Reload the work.")
	}
	return out.ID, refused(err)
}

// WithdrawPlanned takes a plan's recommendation out of the learner's plan, saying why; what the learner did with it
// stays on record. One already withdrawn is left as it is.
func WithdrawPlanned(ctx context.Context, tx pgx.Tx, id, by int64, reason string) error {
	tag, err := tx.Exec(ctx, `UPDATE study_recommendations SET status = 'withdrawn', withdrawn_reason = $2, version = version + 1,
		updated_at = now() WHERE id = $1 AND status = 'active'`, id, reason)
	if err != nil {
		return fmt.Errorf("withdraw: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return nil
	}
	if err := takeBack(ctx, tx, id); err != nil {
		return err
	}
	return snapshot(ctx, tx, id, by)
}

// MovePlanned gives a plan's recommendation another day to be done by.
func MovePlanned(ctx context.Context, tx pgx.Tx, id, by int64, due time.Time) error {
	tag, err := tx.Exec(ctx, `UPDATE study_recommendations SET due_on = $2::date, version = version + 1, updated_at = now()
		WHERE id = $1 AND status = 'active'`, id, due.Format(time.DateOnly))
	if err != nil {
		return fmt.Errorf("move: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return Refusal("This study is no longer set, so it cannot be moved.")
	}
	return snapshot(ctx, tx, id, by)
}

// Resource is the exact thing to study, for a caller that sets a plan's study.
type Resource = resource
