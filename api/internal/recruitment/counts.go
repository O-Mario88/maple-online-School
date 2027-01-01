package recruitment

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/network"
)

// Querier is a pool or a transaction.
type Querier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// Counts is what happened between a school and the learners looking for one, over some days.
type Counts struct {
	// Engaged learners asked the school something or sent it an exam application.
	Engaged int64
	// Applied, Offered and Declined follow the admission applications; Enrolled confirmed joins, of which
	// Independent came from independent learning.
	Applied, Offered, Declined, Enrolled, Independent int64
}

func (c Counts) plus(o Counts) Counts {
	return Counts{Engaged: c.Engaged + o.Engaged, Applied: c.Applied + o.Applied, Offered: c.Offered + o.Offered,
		Declined: c.Declined + o.Declined, Enrolled: c.Enrolled + o.Enrolled, Independent: c.Independent + o.Independent}
}

// RecordCounts is what Maple's own records hold after from and up to to.
func RecordCounts(ctx context.Context, q Querier, school int64, from, to time.Time) (Counts, error) {
	var c Counts
	err := q.QueryRow(ctx, `SELECT
		(SELECT count(*) FROM school_inquiries WHERE school_id = $1 AND created_at > $2 AND created_at <= $3)
		  + (SELECT count(DISTINCT learner_id) FROM exam_registration_applications WHERE school_id = $1 AND submitted_at > $2 AND submitted_at <= $3),
		(SELECT count(*) FROM network_applications WHERE school_id = $1 AND status <> 'started' AND submitted_at > $2 AND submitted_at <= $3),
		(SELECT count(*) FROM network_applications WHERE school_id = $1 AND status IN ('admitted', 'enrolled') AND decided_at > $2 AND decided_at <= $3),
		(SELECT count(*) FROM network_applications WHERE school_id = $1 AND status = 'declined' AND decided_at > $2 AND decided_at <= $3),
		(SELECT count(*) FROM learner_transitions WHERE school_id = $1 AND confirmed_at > $2 AND confirmed_at <= $3),
		(SELECT count(*) FROM learner_transitions WHERE school_id = $1 AND from_kind = 'independent' AND confirmed_at > $2 AND confirmed_at <= $3)`,
		school, from, to).Scan(&c.Engaged, &c.Applied, &c.Offered, &c.Declined, &c.Enrolled, &c.Independent)
	if err != nil {
		return c, fmt.Errorf("records: %w", err)
	}
	return c, nil
}

// counts adds what the school counted before Maple held its records.
func counts(ctx context.Context, q Querier, school int64, from, to time.Time) (Counts, error) {
	c, err := RecordCounts(ctx, q, school, from, to)
	if err != nil {
		return c, err
	}
	var b Counts
	err = q.QueryRow(ctx, `SELECT COALESCE(sum(engaged), 0), COALESCE(sum(applied), 0), COALESCE(sum(offered), 0), COALESCE(sum(declined), 0),
		COALESCE(sum(enrolled), 0), COALESCE(sum(independent), 0)
		FROM school_recruitment_brought_forward WHERE school_id = $1 AND day > ($2::timestamptz AT TIME ZONE 'Africa/Kampala')::date AND day <= ($3::timestamptz AT TIME ZONE 'Africa/Kampala')::date`,
		school, from, to).Scan(&b.Engaged, &b.Applied, &b.Offered, &b.Declined, &b.Enrolled, &b.Independent)
	if err != nil {
		return c, fmt.Errorf("brought forward: %w", err)
	}
	return c.plus(b), nil
}

// views is the visits to the school's public profile over the same days.
func views(ctx context.Context, q Querier, school int64, from, to time.Time) (int64, error) {
	var n int64
	err := q.QueryRow(ctx, `SELECT COALESCE(sum(views), 0) FROM network_profile_views
		WHERE school_id = $1 AND day > ($2::timestamptz AT TIME ZONE 'Africa/Kampala')::date AND day <= ($3::timestamptz AT TIME ZONE 'Africa/Kampala')::date`, school, from, to).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("profile views: %w", err)
	}
	return n, nil
}

// standing is how many had applied and not yet enrolled, and how many learners the school had, at a moment.
func standing(ctx context.Context, q Querier, school int64, at time.Time) (open, learners int64, err error) {
	var bfOpen, bfLearners int64
	err = q.QueryRow(ctx, `SELECT
		(SELECT count(*) FROM network_applications WHERE school_id = $1 AND status <> 'started' AND submitted_at <= $2
		   AND NOT (status = 'declined' AND decided_at <= $2) AND NOT (status = 'enrolled' AND enrolled_at <= $2)),
		(SELECT count(*) FROM institutions_institutionmembership WHERE institution_id = $1 AND role = 'student' AND status = 'active' AND joined_at <= $2),
		(SELECT COALESCE(sum(applied - declined - enrolled), 0) FROM school_recruitment_brought_forward WHERE school_id = $1 AND day <= ($2::timestamptz AT TIME ZONE 'Africa/Kampala')::date),
		(SELECT COALESCE(sum(learners), 0) FROM school_recruitment_brought_forward WHERE school_id = $1 AND day <= ($2::timestamptz AT TIME ZONE 'Africa/Kampala')::date)`,
		school, at).Scan(&open, &learners, &bfOpen, &bfLearners)
	if err != nil {
		return 0, 0, fmt.Errorf("standing: %w", err)
	}
	return max(open+bfOpen, 0), max(learners+bfLearners, 0), nil
}

func cohort(n int64) *int64 {
	if n < network.MinCohort {
		return nil
	}
	return &n
}
