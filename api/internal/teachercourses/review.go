package teachercourses

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	// qualityTab is the Trust & Safety tab a course waits on for its quality check.
	qualityTab = "Subject Quality"
	// caseLock keeps two new cases from taking the same CQ- number.
	caseLock = "command-trust-case-refs"
)

var errInReview = refusal{http.StatusConflict, "in_review", "This course is already waiting for its quality check."}

// sendForReview opens the course's quality-check case on Trust & Safety, or reopens the one it had, and marks the
// course as waiting.
func sendForReview(ctx context.Context, tx pgx.Tx, c courseJSON) error {
	var name, country string
	if err := tx.QueryRow(ctx, `SELECT full_name, upper(country_code) FROM accounts_user u JOIN teacher_courses c ON c.teacher_id = u.id WHERE c.id = $1`,
		c.ID).Scan(&name, &country); err != nil {
		return fmt.Errorf("the course's teacher: %w", err)
	}
	if len(country) != 2 {
		country = "UG"
	}
	if name == "" {
		name = "Maple teacher"
	}
	signal := fmt.Sprintf("New subject, %d lessons: waiting for its quality check", c.Checks.Lessons)
	if c.Status == "published" {
		signal = fmt.Sprintf("Changed after it was approved, %d lessons: its details need checking again", c.Checks.Lessons)
	}
	var reopened bool
	err := tx.QueryRow(ctx, `UPDATE command_trust_cases k SET title = $2, owner = $3, signal = $4, status = 'Needs Review', reported_at = now()
		FROM teacher_courses c WHERE c.id = $1 AND k.id = c.case_id AND k.status IN ('Open', 'Needs Review', 'Under Investigation') RETURNING true`,
		c.ID, c.Title, clip(name, 120), signal).Scan(&reopened)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("reopen the quality check: %w", err)
	}
	if !reopened {
		if err := openCase(ctx, tx, c.ID, c.Title, clip(name, 120), country, signal); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(ctx, `UPDATE teacher_courses SET status = 'review', review_note = '' WHERE id = $1`, c.ID); err != nil {
		return fmt.Errorf("send the course for review: %w", err)
	}
	return nil
}

// openCase adds a Subject Quality case for the course, first on the tab, with the next CQ- number.
func openCase(ctx context.Context, tx pgx.Tx, course int64, title, owner, country, signal string) error {
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, caseLock); err != nil {
		return fmt.Errorf("lock the case numbers: %w", err)
	}
	var id int64
	if err := tx.QueryRow(ctx, `INSERT INTO command_trust_cases (ref, tab, title, owner, flag, signal, risk, reported_at, status, position)
		SELECT 'CQ-' || (COALESCE(max(substring(ref FROM 4)::int), 1000) + 1), $1, $2, $3, $4, $5, 'Low', now(), 'Needs Review',
		  (SELECT COALESCE(min(position), 0) - 1 FROM command_trust_cases WHERE tab = $1)
		FROM command_trust_cases WHERE ref ~ '^CQ-[0-9]{3,6}$'
		RETURNING id`, qualityTab, title, owner, country, signal).Scan(&id); err != nil {
		return fmt.Errorf("open the quality check: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE teacher_courses SET case_id = $2 WHERE id = $1`, course, id); err != nil {
		return fmt.Errorf("link the quality check: %w", err)
	}
	return nil
}

// Reviewed carries a Trust & Safety decision on a quality-check case over to its course, in the decision's
// transaction: resolving or dismissing the case lists the course; a fix or removal brings it back to its teacher's
// draft with the reviewer's note, and a removal also takes it out of the catalogue. Cases that aren't a course's are
// left alone.
func Reviewed(ctx context.Context, tx pgx.Tx, caseID int64, action, note string) error {
	var id int64
	var teacher int64
	var title string
	err := tx.QueryRow(ctx, `SELECT id, teacher_id, title FROM teacher_courses WHERE case_id = $1 FOR UPDATE`, caseID).Scan(&id, &teacher, &title)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("the reviewed course: %w", err)
	}
	switch action {
	case "resolve", "dismiss":
		c, err := load(ctx, tx, id)
		if err != nil {
			return err
		}
		item, err := catalogue(ctx, tx, c)
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `UPDATE teacher_courses SET status = 'published', review_note = '', approved = NULL, item_id = $2,
			published_at = COALESCE(published_at, now()) WHERE id = $1`, id, item)
		if err != nil {
			return fmt.Errorf("publish the course: %w", err)
		}
		return tellTeacher(ctx, tx, teacher, "Approved: "+title, "Your course passed its quality check and is published.")
	case "fix", "remove":
		// A course already published stays so on a fix, with the words that passed, while its teacher corrects the new ones.
		if _, err := tx.Exec(ctx, `UPDATE teacher_courses SET review_note = $2,
			status = CASE WHEN $3 AND approved IS NOT NULL THEN 'published' ELSE 'draft' END,
			approved = CASE WHEN $3 THEN approved END WHERE id = $1`, id, clip(note, 500), action == "fix"); err != nil {
			return fmt.Errorf("return the course: %w", err)
		}
		if action == "fix" {
			return tellTeacher(ctx, tx, teacher, "Changes asked for: "+title, "Your course came back from its quality check: "+clip(note, 500))
		}
		if _, err := tx.Exec(ctx, `UPDATE catalogue_items SET published = false WHERE id = (SELECT item_id FROM teacher_courses WHERE id = $1)`, id); err != nil {
			return fmt.Errorf("take the course down: %w", err)
		}
		return tellTeacher(ctx, tx, teacher, "Taken down: "+title, "Your course is no longer in the catalogue: "+clip(note, 500))
	}
	return nil
}

// tellTeacher tells the course's teacher the decision, and opens the course where its note is shown.
func tellTeacher(ctx context.Context, tx pgx.Tx, teacher int64, title, body string) error {
	return inbox.Notify(ctx, dbgen.New(tx), teacher, inbox.Note{Kind: "course", Title: title, Body: body, Link: "/teach/course-editor"})
}

func clip(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n])
}
