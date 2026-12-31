package worknotes

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerlink"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	// subjectKey stands in a link for the subject as each learner's own pages name it.
	subjectKey = "{key}"
	// openedBatch is how many learners one pass tells of an independent check; the rest are told on the next.
	openedBatch = 100
	dueFormat   = "Mon 2 Jan, 3:04 PM"
)

// handInBy is when work is due, as a sentence, or nothing for work without a due time.
func handInBy(due pgtype.Timestamptz) string {
	if !due.Valid {
		return ""
	}
	return " Hand it in by " + due.Time.In(eastAfrica).Format(dueFormat) + "."
}

// when is the time the work has: a past paper is open from one time to another, other work is handed in by one.
func when(opens, due pgtype.Timestamptz) string {
	if !opens.Valid || !due.Valid {
		return handInBy(due)
	}
	return " It is open from " + opens.Time.In(eastAfrica).Format(dueFormat) + " until " + due.Time.In(eastAfrica).Format(dueFormat) + "."
}

// activityWord is what a kind of activity is called to the people it is set for.
func activityWord(kind string) string {
	if kind == "project" || kind == "practical" {
		return kind
	}
	return "activity"
}

// ActivitySet tells every learner an activity is set for, and their approved parents, that it is there to do. Each
// learner is told once however often it is saved, and one given to it later is told then. An activity that is a
// draft, or opens on a later day, tells nobody yet.
func ActivitySet(ctx context.Context, q *dbgen.Queries, activity int64) error {
	d, err := q.ActivitySetDetails(ctx, activity)
	if err != nil {
		return fmt.Errorf("worknotes: read the activity: %w", err)
	}
	by := d.Teacher
	if by == "" {
		by = "Your teacher"
	}
	link := learnerlink.Work{Kind: d.Kind, Tasks: d.HasTasks, Subject: subjectKey, Activity: activity}.Link()
	if _, err := q.TellActivitySet(ctx, dbgen.TellActivitySetParams{ActivityID: activity, Work: d.Title,
		Body: by + " set this " + activityWord(d.Kind) + "." + handInBy(d.DueAt), LearnerLink: link, ParentLink: parentWorkLink}); err != nil {
		return fmt.Errorf("worknotes: tell the activity's learners: %w", err)
	}
	return nil
}

// TellOpened tells learners about work that has opened since the last pass: activities whose day has come, and the
// independent checks a teacher scheduled for them. A teacher is told of a second check whose day has come with no task
// set for it. It says how many checks it told of. Each person is told once.
func TellOpened(ctx context.Context, pool *pgxpool.Pool, now time.Time) (int, error) {
	at := pgtype.Timestamptz{Time: now, Valid: true}
	told := 0
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		opened, err := q.ActivitiesJustOpened(ctx, at)
		if err != nil {
			return fmt.Errorf("worknotes: activities that opened: %w", err)
		}
		for _, id := range opened {
			if err := ActivitySet(ctx, q, id); err != nil {
				return err
			}
		}
		checks, err := q.ClaimOpenedFollowUps(ctx, dbgen.ClaimOpenedFollowUpsParams{Now: at, Batch: openedBatch})
		if err != nil {
			return fmt.Errorf("worknotes: independent checks that opened: %w", err)
		}
		for _, c := range checks {
			link := learnerlink.Work{Kind: c.Kind, Tasks: c.HasTasks, Subject: c.SubjectKey, Activity: c.ActivityID}.Link()
			if err := inbox.Notify(ctx, q, c.LearnerID, inbox.Note{Kind: "assignment", Title: "Open now: " + c.Title,
				Body: "Your teacher asked you to do this on your own." + handInBy(c.DueAt), Link: link}); err != nil {
				return err
			}
		}
		days, err := q.ClaimRetentionDays(ctx, dbgen.ClaimRetentionDaysParams{Now: at, Batch: openedBatch})
		if err != nil {
			return fmt.Errorf("worknotes: retention days that came: %w", err)
		}
		for _, d := range days {
			if !d.CreatedBy.Valid {
				continue
			}
			if err := inbox.Notify(ctx, q, d.CreatedBy.Int64, inbox.Note{Kind: "assignment", Title: "Second check due: " + d.LearnerName,
				Body: "You planned to see today whether " + d.LearnerName + " still has the skill from \u201c" + d.Title + "\u201d. Choose a new task for it, or cancel the review.",
				Link: fmt.Sprintf("%sactivity/%d?learner=%d", markingLink, d.ActivityID, d.LearnerID)}); err != nil {
				return err
			}
		}
		told = len(checks) + len(days)
		return nil
	})
	return told, err
}

// Reading is something from the library a teacher shares with a class: required, or recommended.
type Reading struct {
	Item           pgtype.UUID
	Class, Teacher int64
	Type           string
	Due            pgtype.Timestamptz
}

// ReadingSet tells the class's learners, and the parents of those who must do it, that something from the library is
// theirs to read. Call it before assigning the item: sharing it again on the same terms tells nobody.
func ReadingSet(ctx context.Context, q *dbgen.Queries, r Reading) error {
	finish := ""
	if r.Due.Valid {
		finish = " Finish it by " + r.Due.Time.In(eastAfrica).Format(dueFormat) + "."
	}
	if err := q.TellReadingSet(ctx, dbgen.TellReadingSetParams{ClassID: r.Class, ItemID: r.Item, AssignmentType: r.Type,
		DueDate: r.Due, Teacher: r.Teacher, Finish: finish, ParentLink: parentWorkLink}); err != nil {
		return fmt.Errorf("worknotes: tell the class about its reading: %w", err)
	}
	return nil
}
