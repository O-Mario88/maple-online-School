package schoollearners

import (
	"context"
	"fmt"
	"net/http"
	"slices"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

type classInput struct {
	StreamID       int64   `json:"stream_id"`
	SubjectClasses []int64 `json:"subject_classes"`
}

func (h *Handler) putInClass(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	var in classInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		fail(w, r, invalid("%s", "Send the class and its subject classes, as JSON."))
		return
	}
	learner := pathID(r, "learner")
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		return Place(r.Context(), tx, school, learner, in.StreamID, in.SubjectClasses)
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": learner})
}

// Place puts a school's learner in a stream and the subject classes named, and tells them. They leave the stream they
// were in and any of its subject classes, and the new stream's subject classes that aren't named; the record that they
// were there stays.
func Place(ctx context.Context, tx pgx.Tx, school, learner, stream int64, subjects []int64) error {
	var here bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership
		WHERE institution_id = $1 AND user_id = $2 AND role = 'student' AND status = 'active')`, school, learner).Scan(&here); err != nil {
		return fmt.Errorf("is the learner here: %w", err)
	}
	if !here {
		return errNotHere
	}
	// The lock keeps two people from giving the last place away twice.
	if _, err := tx.Exec(ctx, `SELECT 1 FROM classes_class WHERE id = $1 AND institution_id = $2 FOR UPDATE`, stream, school); err != nil {
		return fmt.Errorf("lock the class: %w", err)
	}
	all, err := Streams(ctx, tx, school)
	if err != nil {
		return err
	}
	at := slices.IndexFunc(all, func(s Stream) bool { return s.ID == stream })
	if at < 0 {
		return invalid("%s", "Choose one of the school's classes.")
	}
	to := all[at]
	for _, id := range subjects {
		if !slices.ContainsFunc(to.SubjectClasses, func(c SubjectClass) bool { return c.ID == id }) {
			return invalid("Choose subject classes of %s.", to.Name)
		}
	}
	var already bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM classes_classenrollment WHERE enrolled_class_id = $1 AND student_id = $2 AND status = 'active')`,
		stream, learner).Scan(&already); err != nil {
		return fmt.Errorf("already in the class: %w", err)
	}
	if !already && to.Capacity != nil && to.Enrolled >= *to.Capacity {
		return refusal{http.StatusConflict, "class_full", fmt.Sprintf("%s is full: all %d places are taken. Add seats on Academic Structure, or choose another class.", to.Name, *to.Capacity)}
	}
	if err := move(ctx, tx, learner, all, append([]int64{stream}, subjects...)); err != nil {
		return err
	}
	if already {
		return nil
	}
	return inbox.Notify(ctx, dbgen.New(tx), learner, inbox.Note{Kind: "class_joined", Title: "You are in " + to.Name,
		Body: "Your school has put you in this class. Its work, timetable and squads are open to you now.", Link: "/learn/subjects"})
}

// move leaves the learner in exactly the classes named, out of every stream of the school and its subject classes.
func move(ctx context.Context, tx pgx.Tx, learner int64, all []Stream, into []int64) error {
	var leave []int64
	for _, s := range all {
		ids := []int64{s.ID}
		for _, c := range s.SubjectClasses {
			ids = append(ids, c.ID)
		}
		for _, id := range ids {
			if !slices.Contains(into, id) {
				leave = append(leave, id)
			}
		}
	}
	if _, err := tx.Exec(ctx, `UPDATE classes_classenrollment SET status = 'suspended'
		WHERE student_id = $1 AND status = 'active' AND enrolled_class_id = ANY($2)`, learner, leave); err != nil {
		return fmt.Errorf("leave the old class: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO classes_classenrollment (enrolled_class_id, student_id, status, enrolled_at)
		SELECT DISTINCT unnest($2::bigint[]), $1::bigint, 'active', now()
		ON CONFLICT (enrolled_class_id, student_id) DO UPDATE SET status = 'active'`, learner, into); err != nil {
		return fmt.Errorf("join the class: %w", err)
	}
	return nil
}
