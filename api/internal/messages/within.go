package messages

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/safety"
)

// ErrNoParent is a message home for a learner with no confirmed parent on Maple.
var ErrNoParent = errors.New("no confirmed parent")

// WriteHome starts a conversation with the learner's confirmed parents, in the caller's transaction. ErrNotFound is a
// learner the member of staff may not write about; ErrNoParent one with nobody at home to read it.
func WriteHome(ctx context.Context, tx pgx.Tx, staff identity.User, student int64, subject, body string) error {
	q := dbgen.New(tx)
	school, err := canMessage(ctx, q, staff.ID, student)
	if err != nil {
		return fmt.Errorf("check staff: %w", err)
	}
	if school == 0 {
		return ErrNotFound
	}
	var home bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM parent_portal_parentstudentlink l
		JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
		WHERE sp.user_id = $1 AND l.consent_status = 'approved')`, student).Scan(&home); err != nil {
		return fmt.Errorf("the learner's parents: %w", err)
	}
	if !home {
		return ErrNoParent
	}
	_, err = begin(ctx, q, staff.ID, staff.FullName, staff.ID, school, NewThread{Student: student, Subject: subject, Body: body}, nil)
	return err
}

// WriteLearner adds a teacher's message to their conversation with a learner of theirs, starting it if need be, in the
// caller's transaction. The caller has checked that they teach the learner. The learner's parents can read it.
func WriteLearner(ctx context.Context, tx pgx.Tx, teacher identity.User, learner int64, subject, body string) error {
	if reason := safety.Check(body); reason != "" {
		return HeldBack{reason}
	}
	q := dbgen.New(tx)
	id, err := q.CreateDirectThread(ctx, dbgen.CreateDirectThreadParams{Student: learner, Staff: teacher.ID, Subject: subject, CreatedBy: teacher.ID})
	if err != nil {
		return fmt.Errorf("thread: %w", err)
	}
	if err := post(ctx, q, id, teacher.ID, teacher.FullName, body, nil); err != nil {
		return err
	}
	if err := q.MarkThreadRead(ctx, dbgen.MarkThreadReadParams{ThreadID: id, UserID: teacher.ID}); err != nil {
		return fmt.Errorf("mark read: %w", err)
	}
	return nil
}

// TellHome puts a member of staff's words to the learner's confirmed parents in their conversation about the learner
// under that subject, starting it if need be, in the caller's transaction, and sends the parents note with a link to
// it, so they can answer. The caller has checked that the member of staff may write about the learner at the school. A
// learner with no confirmed parent has nobody to tell, and no conversation is started.
func TellHome(ctx context.Context, tx pgx.Tx, staff, school, student int64, subject, body string, note inbox.Note) error {
	var home bool
	var thread *int64
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM parent_portal_parentstudentlink l
		  JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id WHERE sp.user_id = $1 AND l.consent_status = 'approved'),
		(SELECT max(id) FROM msg_threads WHERE kind <> 'direct' AND student_id = $1 AND staff_id = $2 AND school_id = $3 AND subject = $4)`,
		student, staff, school, subject).Scan(&home, &thread); err != nil {
		return fmt.Errorf("the learner's parents: %w", err)
	}
	if !home {
		return nil
	}
	q := dbgen.New(tx)
	if thread == nil {
		id, err := q.CreateThread(ctx, dbgen.CreateThreadParams{SchoolID: pgtype.Int8{Int64: school, Valid: true}, StudentID: student, StaffID: staff,
			Subject: subject, Category: normalizeCategory(""), CreatedBy: staff})
		if err != nil {
			return fmt.Errorf("create thread: %w", err)
		}
		thread = &id
	}
	if _, err := q.AddMessage(ctx, dbgen.AddMessageParams{ThreadID: *thread, AuthorID: staff, Body: body}); err != nil {
		return fmt.Errorf("add message: %w", err)
	}
	if err := q.TouchThread(ctx, *thread); err != nil {
		return fmt.Errorf("touch thread: %w", err)
	}
	if err := q.MarkThreadRead(ctx, dbgen.MarkThreadReadParams{ThreadID: *thread, UserID: staff}); err != nil {
		return fmt.Errorf("mark read: %w", err)
	}
	note.Link = threadLink(*thread)
	return inbox.NotifyParents(ctx, q, student, note)
}
