// Package worknotes tells learners and their parents about school work: when a teacher sets it and when it is marked.
// It tells the teacher when work is handed in. Each note opens the work. The callers add them inside the transaction that sets or marks the work.
package worknotes

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// AssignmentEvidence is the source of a level a teacher set while marking an assignment; its id is the submission's.
const AssignmentEvidence = "assignment"

const (
	markKind     = "grade"
	handedInKind = "submission"
	// The teacher's marking page for one piece of work.
	markingLink = "/teach/grading/"
	// The learner's account follows: a parent of several children lands on the child the note is about.
	parentWorkLink = "/family/academics?tab=assignments&learner="
	parentMarkLink = "/family/academics?tab=grades&learner="
)

// eastAfrica is the clock the app's teachers set due times by.
var eastAfrica = time.FixedZone("EAT", 3*60*60)

func workLink(assessment int64) string {
	return "/learn/assignments/" + strconv.FormatInt(assessment, 10)
}

// Set tells every learner the published work reaches, and their approved parents, that it is there to do.
func Set(ctx context.Context, q *dbgen.Queries, assessment int64) error {
	return SetFor(ctx, q, assessment, nil)
}

// SetFor is Set for all but the learners in except, who already have the work.
func SetFor(ctx context.Context, q *dbgen.Queries, assessment int64, except []int64) error {
	d, err := q.WorkSetDetails(ctx, assessment)
	if err != nil {
		return fmt.Errorf("worknotes: read the work: %w", err)
	}
	body := byline(d.Teacher) + " set this work." + when(d.OpensAt, d.DueAt)
	if err := q.AddWorkSetNotifications(ctx, dbgen.AddWorkSetNotificationsParams{
		AssessmentID: assessment, Work: d.Title, Body: body, LearnerLink: workLink(assessment), ParentLink: parentWorkLink,
		ExceptLearners: listed(except),
	}); err != nil {
		return fmt.Errorf("worknotes: tell the learners: %w", err)
	}
	return nil
}

// HandedIn tells the teacher who set the work that a learner handed it in (audit D-25). The caller adds it in the
// transaction that keeps the hand-in, and only for a hand-in that is new, so pressing Submit twice tells them once.
func HandedIn(ctx context.Context, tx pgx.Tx, assessment, learner int64) error {
	var teacher *int64
	var work, name string
	var again bool
	err := tx.QueryRow(ctx, `SELECT a.created_by_id, a.title, u.full_name,
		       EXISTS (SELECT 1 FROM work_returns t JOIN assessments_submission s ON s.id = t.submission_id WHERE s.assessment_id = a.id AND s.student_id = u.id)
		FROM assessments_assessment a, accounts_user u WHERE a.id = $1 AND u.id = $2`, assessment, learner).Scan(&teacher, &work, &name, &again)
	if err != nil {
		return fmt.Errorf("worknotes: read the handed-in work: %w", err)
	}
	if teacher == nil {
		return nil
	}
	title, body := "Handed in: "+work, name+" handed in this work."
	if again {
		title, body = "Handed in again: "+work, name+" handed this work in again after you returned it."
	}
	return inbox.Notify(ctx, dbgen.New(tx), *teacher, inbox.Note{
		Kind: handedInKind, Title: title, Body: body,
		Link: markingLink + strconv.FormatInt(assessment, 10),
	})
}

// MarkBefore is the mark a submission already has, nil when a teacher hasn't marked it. Read it before saving a mark.
func MarkBefore(ctx context.Context, q *dbgen.Queries, submission int64) (*float64, error) {
	score, err := q.SubmissionMark(ctx, submission)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("worknotes: read the mark: %w", err)
	}
	return &score, nil
}

// Marked tells the learner and their approved parents the mark, with why it changed where it did. Saving the same mark
// again tells nobody.
func Marked(ctx context.Context, q *dbgen.Queries, submission int64, before *float64, score float64, reason string) error {
	if before != nil && *before == score {
		return nil
	}
	d, err := q.MarkedWorkDetails(ctx, submission)
	if err != nil {
		return fmt.Errorf("worknotes: read the marked work: %w", err)
	}
	got := " got " + figure(score) + " out of " + figure(d.MaxScore) + "."
	learner, parent := "Marked: "+d.Title, d.Learner+"'s work is marked: "+d.Title
	if before != nil {
		learner, parent = "Mark changed: "+d.Title, d.Learner+"'s mark changed: "+d.Title
		if reason != "" {
			got += " Why it changed: " + reason
		}
	}
	if err := inbox.Notify(ctx, q, d.StudentID, inbox.Note{
		Kind: markKind, Title: learner, Body: "You" + got, Link: workLink(d.AssessmentID) + "/feedback",
	}); err != nil {
		return err
	}
	return inbox.NotifyParents(ctx, q, d.StudentID, inbox.Note{Kind: markKind, Title: parent, Body: d.Learner + got, Link: parentMarkLink + strconv.FormatInt(d.StudentID, 10)})
}

// MarkedAtOnce tells the parents alone about work Maple marked as it was handed in: the learner sees that mark on the page.
func MarkedAtOnce(ctx context.Context, q *dbgen.Queries, submission int64, score float64) error {
	d, err := q.MarkedWorkDetails(ctx, submission)
	if err != nil {
		return fmt.Errorf("worknotes: read the marked work: %w", err)
	}
	return inbox.NotifyParents(ctx, q, d.StudentID, inbox.Note{
		Kind: markKind, Title: d.Learner + "'s work is marked: " + d.Title,
		Body: d.Learner + " got " + figure(score) + " out of " + figure(d.MaxScore) + ".", Link: parentMarkLink + strconv.FormatInt(d.StudentID, 10),
	})
}

// figure writes a mark as people do: 8, or 7.5.
func figure(v float64) string {
	return strconv.FormatFloat(math.Round(v*100)/100, 'f', -1, 64)
}
