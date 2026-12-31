package livesessions

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Who hears that a live class was moved or cancelled: its learners each time, and their parents when it is cancelled.

const (
	learnersLive = "/learn/live"
	parentsLive  = "/family/attendance"
	liveKind     = "live_class"
)

// tellChange tells the class what became of a live class that was still to come, where its learners could see it.
func tellChange(ctx context.Context, tx pgx.Tx, sess Session, d Draft) error {
	if sess.ScheduledStart == nil || d.ScheduledStart == nil || !time.Now().Before(*sess.ScheduledStart) {
		return nil
	}
	was, to := *sess.ScheduledStart, *d.ScheduledStart
	switch {
	case d.Status == "cancelled" && sess.Status == "scheduled":
		return tellCancelled(ctx, tx, sess, d, was)
	case d.Status == "scheduled" && sess.Status == "cancelled":
		return tellLearners(ctx, tx, sess.Lesson, d.ScheduledStart)
	case d.Status == "scheduled" && !to.Equal(was):
		return tellMoved(ctx, tx, sess, d, was, to)
	}
	return nil
}

func tellMoved(ctx context.Context, tx pgx.Tx, sess Session, d Draft, was, to time.Time) error {
	if _, err := tx.Exec(ctx, `UPDATE learner_reminders SET starts_at = $2, send_at = $2::timestamptz - (starts_at - send_at), sent_at = NULL WHERE item = $1`,
		reminderOf(sess.ID), to); err != nil {
		return fmt.Errorf("move the class's reminders: %w", err)
	}
	learners, err := classToTell(ctx, tx, sess.Lesson)
	if err != nil {
		return err
	}
	n := inbox.Note{Kind: liveKind, Link: learnersLive, Title: "Class moved: " + sess.Title,
		Body: withReason(fmt.Sprintf("%s moved it from %s to %s.", d.By, when(was), when(to)), d.Reason)}
	for _, l := range learners {
		if err := inbox.Notify(ctx, dbgen.New(tx), l.id, n); err != nil {
			return err
		}
	}
	return nil
}

func tellCancelled(ctx context.Context, tx pgx.Tx, sess Session, d Draft, was time.Time) error {
	if _, err := tx.Exec(ctx, `DELETE FROM learner_reminders WHERE item = $1 AND sent_at IS NULL`, reminderOf(sess.ID)); err != nil {
		return fmt.Errorf("remove the class's reminders: %w", err)
	}
	learners, err := classToTell(ctx, tx, sess.Lesson)
	if err != nil {
		return err
	}
	title := "Class cancelled: " + sess.Title
	q := dbgen.New(tx)
	for _, l := range learners {
		if err := inbox.Notify(ctx, q, l.id, inbox.Note{Kind: liveKind, Link: learnersLive, Title: title,
			Body: withReason(fmt.Sprintf("%s cancelled the class on %s.", d.By, when(was)), d.Reason)}); err != nil {
			return err
		}
		if err := inbox.NotifyParents(ctx, q, l.id, inbox.Note{Kind: liveKind, Link: parentsLive, Title: title,
			Body: withReason(fmt.Sprintf("%s cancelled %s’s class on %s.", d.By, l.name, when(was)), d.Reason)}); err != nil {
			return err
		}
	}
	return nil
}

func reminderOf(session int64) string { return fmt.Sprintf("live:%d", session) }

func when(t time.Time) string { return t.In(eastAfrica).Format("Mon 2 Jan, 3:04 PM") }

func withReason(what, reason string) string { return strings.TrimSpace(what + " " + reason) }

type classmate struct {
	id   int64
	name string
}

// classToTell are the learners of a lesson's class; nobody while the lesson is a draft.
func classToTell(ctx context.Context, tx pgx.Tx, lesson int64) ([]classmate, error) {
	rows, err := tx.Query(ctx, `SELECT DISTINCT u.id, u.full_name FROM lessons_lesson l
		JOIN classes_classenrollment e ON e.enrolled_class_id = l.parent_class_id AND e.status = 'active'
		JOIN accounts_user u ON u.id = e.student_id
		WHERE l.id = $1 AND l.access_mode <> 'draft' ORDER BY u.id`, lesson)
	if err != nil {
		return nil, fmt.Errorf("who to tell: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (classmate, error) {
		var c classmate
		return c, r.Scan(&c.id, &c.name)
	})
	if err != nil {
		return nil, fmt.Errorf("who to tell: %w", err)
	}
	return out, nil
}
