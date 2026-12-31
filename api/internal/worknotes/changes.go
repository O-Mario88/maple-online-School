package worknotes

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	workKind = "assignment"
	// listLink is where a learner goes when the work itself no longer opens.
	listLink = "/learn/assignments"
)

// byline is who did something to the work, for the start of a sentence.
func byline(teacher string) string {
	if teacher == "" {
		return "Your teacher"
	}
	return teacher
}

// Changed tells the learners who still have the work to do, and their parents, that the teacher changed it.
func Changed(ctx context.Context, q *dbgen.Queries, assessment int64, except []int64) error {
	d, err := q.WorkSetDetails(ctx, assessment)
	if err != nil {
		return fmt.Errorf("worknotes: read the changed work: %w", err)
	}
	return tellWork(ctx, q, dbgen.TellWorkLearnersParams{AssessmentID: assessment, ExceptLearners: listed(except), Work: d.Title,
		LearnerTitle: "Work changed: ", ParentTitle: "Work changed for ", Body: byline(d.Teacher) + " changed this work." + when(d.OpensAt, d.DueAt),
		LearnerLink: workLink(assessment), ParentLink: parentWorkLink})
}

// Withdrawn tells the learners who still had the work to do, and their parents, that they no longer need to, and why.
func Withdrawn(ctx context.Context, q *dbgen.Queries, assessment int64, except []int64, reason string) error {
	d, err := q.WorkSetDetails(ctx, assessment)
	if err != nil {
		return fmt.Errorf("worknotes: read the withdrawn work: %w", err)
	}
	return tellWork(ctx, q, dbgen.TellWorkLearnersParams{AssessmentID: assessment, ExceptLearners: listed(except), Work: d.Title,
		LearnerTitle: "Work withdrawn: ", ParentTitle: "Work withdrawn for ",
		Body:        byline(d.Teacher) + " withdrew this work, so there is nothing to hand in. " + reason,
		LearnerLink: listLink, ParentLink: parentWorkLink})
}

func tellWork(ctx context.Context, q *dbgen.Queries, in dbgen.TellWorkLearnersParams) error {
	if err := q.TellWorkLearners(ctx, in); err != nil {
		return fmt.Errorf("worknotes: tell the work's learners: %w", err)
	}
	return nil
}

func listed(ids []int64) []int64 {
	if ids == nil {
		return []int64{}
	}
	return ids
}

// Returned tells a learner their work came back with what to change, and tells their parents that it did. The
// teacher's words go to the learner alone.
func Returned(ctx context.Context, tx pgx.Tx, submission int64, note string, by time.Time) error {
	var learner, assessment int64
	var work, name, teacher string
	if err := tx.QueryRow(ctx, `SELECT s.student_id, a.id, a.title, split_part(u.full_name, ' ', 1), COALESCE(t.full_name, '')
		FROM assessments_submission s JOIN assessments_assessment a ON a.id = s.assessment_id JOIN accounts_user u ON u.id = s.student_id
		LEFT JOIN accounts_user t ON t.id = a.created_by_id WHERE s.id = $1`, submission).Scan(&learner, &assessment, &work, &name, &teacher); err != nil {
		return fmt.Errorf("worknotes: read the returned work: %w", err)
	}
	q, when := dbgen.New(tx), strings.TrimSpace(handInBy(pgtype.Timestamptz{Time: by, Valid: true}))
	if err := inbox.Notify(ctx, q, learner, inbox.Note{Kind: workKind, Title: "Returned for changes: " + work,
		Body: byline(teacher) + " asks: " + note + " " + when, Link: workLink(assessment)}); err != nil {
		return err
	}
	return inbox.NotifyParents(ctx, q, learner, inbox.Note{Kind: workKind, Title: name + "'s work was returned for changes: " + work,
		Body: byline(teacher) + " asked for changes. No mark has been given. " + when, Link: parentWorkLink + strconv.FormatInt(learner, 10)})
}
