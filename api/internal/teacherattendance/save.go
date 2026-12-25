package teacherattendance

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	maxChanges = 500
	maxNotes   = 1000
)

// Change sets one learner's status, with the reason and notes the teacher gave.
type Change struct {
	Student    int64  `json:"student"`
	Status     string `json:"status"`
	ReasonCode string `json:"reason_code"`
	Notes      string `json:"notes"`
}

// save keeps the teacher's changes to the register in one transaction: each changed status with who
// set it, a line in the register's history, and the learner's lesson attendance the rest of Maple reads.
func (h *Handler) save(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	sessionID, err := strconv.ParseInt(chi.URLParam(r, "session"), 10, 64)
	if err != nil || sessionID <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That live class doesn't exist.")
		return
	}
	meta, ok := h.allowedHere(w, r, h.pool, sessionID)
	if !ok {
		return
	}
	var in struct {
		Changes []Change `json:"changes"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "The request body must be JSON with a list of changes.")
		return
	}
	if len(in.Changes) > maxChanges {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", fmt.Sprintf("Save at most %d changes at once.", maxChanges))
		return
	}
	if h.now().Before(meta.start) {
		httpx.WriteError(w, http.StatusConflict, "not_started", "This class hasn't started yet, so there is no register to change.")
		return
	}
	var reg Register
	var refused string
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		// One save at a time per class, so two teachers' changes don't cross.
		if _, err := tx.Exec(ctx, `SELECT 1 FROM live_sessions_livesession WHERE id = $1 FOR UPDATE`, meta.id); err != nil {
			return fmt.Errorf("lock the live class: %w", err)
		}
		before, err := h.rows(ctx, tx, meta)
		if err != nil {
			return err
		}
		if refused = check(in.Changes, before); refused != "" {
			return nil
		}
		user := identity.UserFrom(ctx).ID
		for _, c := range in.Changes {
			if err := apply(ctx, tx, meta, user, c, rowFor(before, c.Student)); err != nil {
				return err
			}
		}
		reg, err = h.load(ctx, tx, meta)
		return err
	})
	if err != nil {
		failed(w, "save the register", err)
		return
	}
	if refused != "" {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", refused)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, reg)
}

// check answers why a change can't be kept, or "" when every change can.
func check(changes []Change, rows []Row) string {
	for _, c := range changes {
		if !slices.Contains(statuses, c.Status) {
			return fmt.Sprintf("%q isn't a register status.", c.Status)
		}
		if c.ReasonCode != "" && !slices.Contains(ReasonCodes, c.ReasonCode) {
			return fmt.Sprintf("%q isn't one of the reasons: %s.", c.ReasonCode, strings.Join(ReasonCodes, ", "))
		}
		if utf8.RuneCountInString(c.Notes) > maxNotes {
			return fmt.Sprintf("Notes may be at most %d letters.", maxNotes)
		}
		if rowFor(rows, c.Student) == nil {
			return "That learner isn't in this class."
		}
	}
	return ""
}

func rowFor(rows []Row, student int64) *Row {
	for i := range rows {
		if rows[i].ID == student {
			return &rows[i]
		}
	}
	return nil
}

func apply(ctx context.Context, tx pgx.Tx, m sessionMeta, user int64, c Change, was *Row) error {
	notes := strings.TrimSpace(c.Notes)
	if was.Status == c.Status && was.ReasonCode == c.ReasonCode && was.Notes == notes {
		return nil
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO live_class_register (session_id, student_id, status, reason_code, notes, set_by, set_at)
		VALUES ($1, $2, $3, $4, $5, $6, now())
		ON CONFLICT (session_id, student_id) DO UPDATE
		SET status = EXCLUDED.status, reason_code = EXCLUDED.reason_code, notes = EXCLUDED.notes,
		    set_by = EXCLUDED.set_by, set_at = EXCLUDED.set_at`, m.id, c.Student, c.Status, c.ReasonCode, notes, user); err != nil {
		return fmt.Errorf("set learner %d's status: %w", c.Student, err)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO live_class_register_changes (session_id, student_id, from_status, to_status, reason_code, notes, changed_by)
		VALUES ($1, $2, $3, $4, $5, $6, $7)`, m.id, c.Student, was.Status, c.Status, c.ReasonCode, notes, user); err != nil {
		return fmt.Errorf("keep learner %d's change: %w", c.Student, err)
	}
	return keepLessonAttendance(ctx, tx, m.lesson, c.Student, lessonStatus(c.Status), was.Minutes)
}

// lessonStatus is the register status as lessons_lessonattendance records it (present, late, absent or excused).
func lessonStatus(status string) string {
	switch status {
	case late:
		return "late"
	case absent, excused:
		return status
	default:
		return "present"
	}
}

func keepLessonAttendance(ctx context.Context, tx pgx.Tx, lesson, student int64, status string, minutes int) error {
	tag, err := tx.Exec(ctx, `UPDATE lessons_lessonattendance SET status = $3, duration_minutes = $4, recorded_at = now(), worked_out = false
		WHERE lesson_id = $1 AND student_id = $2`, lesson, student, status, minutes)
	if err != nil {
		return fmt.Errorf("update learner %d's lesson attendance: %w", student, err)
	}
	if tag.RowsAffected() > 0 {
		return nil
	}
	if _, err := tx.Exec(ctx, `INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id)
		VALUES ($3, $4, now(), $1, $2)`, lesson, student, status, minutes); err != nil {
		return fmt.Errorf("record learner %d's lesson attendance: %w", student, err)
	}
	return nil
}
