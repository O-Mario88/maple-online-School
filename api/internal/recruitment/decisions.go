package recruitment

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

// learnerLink opens the learner's applications to schools.
const learnerLink = "/learn/applications?tab=admission"

// lockApp locks an application the school received (never one only started) and returns its learner, status and
// the school's name.
func lockApp(ctx context.Context, tx pgx.Tx, school, app int64) (int64, string, string, error) {
	var learner int64
	var status, name string
	err := tx.QueryRow(ctx, `SELECT a.user_id, a.status, i.name FROM network_applications a
		JOIN institutions_institution i ON i.id = a.school_id
		WHERE a.id = $1 AND a.school_id = $2 AND a.status <> 'started' FOR UPDATE OF a`, app, school).Scan(&learner, &status, &name)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, "", "", errNotFound
	}
	if err != nil {
		return 0, "", "", fmt.Errorf("application: %w", err)
	}
	return learner, status, name, nil
}

// tell gives the learner a notice that opens link, and their parents, who can't open the learner's pages, the same one
// opening the school's profile.
func tell(ctx context.Context, tx pgx.Tx, school, learner int64, title, body, link string) error {
	var profile string
	if err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT '/network/schools/' || slug FROM network_profiles WHERE school_id = $1), '/')`, school).Scan(&profile); err != nil {
		return fmt.Errorf("school's profile: %w", err)
	}
	q := dbgen.New(tx)
	if err := inbox.Notify(ctx, q, learner, inbox.Note{Kind: noteKind, Title: title, Body: body, Link: link}); err != nil {
		return err
	}
	return inbox.NotifyParents(ctx, q, learner, inbox.Note{Kind: noteKind, Title: title, Body: body, Link: profile})
}

// decide moves a received application from one of from to to, and tells the learner's family.
func (h *Handler) decide(w http.ResponseWriter, r *http.Request, from []string, to, title, body string) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	text, ok := note(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	app := appID(r)
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		learner, status, name, err := lockApp(ctx, tx, school, app)
		if err != nil {
			return err
		}
		if !slices.Contains(from, status) {
			return errStage
		}
		if _, err := tx.Exec(ctx, `UPDATE network_applications SET status = $2, decided_at = now(), decided_by = $3,
			school_note = CASE WHEN $4 = '' THEN school_note ELSE $4 END WHERE id = $1`, app, to, identity.UserFrom(ctx).ID, text); err != nil {
			return fmt.Errorf("decide: %w", err)
		}
		return tell(ctx, tx, school, learner, fmt.Sprintf(title, name), body+suffix(text), learnerLink)
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": app, "status": to})
}

func suffix(text string) string {
	if text == "" {
		return ""
	}
	return " " + text
}

func (h *Handler) admit(w http.ResponseWriter, r *http.Request) {
	h.decide(w, r, []string{"submitted"}, "admitted", "An offer of a place at %s",
		"The school has offered you a place. It will confirm your enrolment when you join.")
}

func (h *Handler) decline(w http.ResponseWriter, r *http.Request) {
	h.decide(w, r, []string{"submitted", "admitted"}, "declined", "Your application to %s",
		"The school could not offer you a place this time.")
}

// enrol confirms an admitted learner's enrolment: it makes them a student of the school and records their move into
// it once. Confirming again answers with the same move and counts nothing.
func (h *Handler) enrol(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	app := appID(r)
	by := identity.UserFrom(ctx).ID
	var out map[string]any
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		learner, status, name, err := lockApp(ctx, tx, school, app)
		if err != nil {
			return err
		}
		if status == "enrolled" {
			tr, err := transition(ctx, tx, app)
			out = map[string]any{"id": app, "status": status, "counted": false, "transition": tr}
			return err
		}
		if status != "admitted" {
			return errStage
		}
		counted, err := move(ctx, tx, school, learner, app, by)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE network_applications SET status = 'enrolled', enrolled_at = now() WHERE id = $1`, app); err != nil {
			return fmt.Errorf("enrolled: %w", err)
		}
		tr, err := transition(ctx, tx, app)
		if err != nil {
			return err
		}
		out = map[string]any{"id": app, "status": "enrolled", "counted": counted, "transition": tr}
		return tell(ctx, tx, school, learner, "Welcome to "+name, "Your enrolment is confirmed.", learnerLink)
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// move makes the learner an active student of the school and records where they came from, once per intake year.
func move(ctx context.Context, tx pgx.Tx, school, learner, app, by int64) (bool, error) {
	var from *int64
	err := tx.QueryRow(ctx, `SELECT institution_id FROM institutions_institutionmembership
		WHERE user_id = $1 AND role = 'student' AND status = 'active' AND institution_id <> $2
		ORDER BY joined_at DESC, id DESC LIMIT 1`, learner, school).Scan(&from)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return false, fmt.Errorf("previous school: %w", err)
	}
	kind := "independent"
	if from != nil {
		kind = "school"
	}
	if _, err := tx.Exec(ctx, `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		VALUES ('student', 'active', now(), $1, $2)
		ON CONFLICT (user_id, institution_id, role) DO UPDATE SET status = 'active'`, school, learner); err != nil {
		return false, fmt.Errorf("enrol: %w", err)
	}
	tag, err := tx.Exec(ctx, `INSERT INTO learner_transitions (learner_id, school_id, from_kind, from_school_id, application_id, intake_year, confirmed_by)
		VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (learner_id, school_id, intake_year) DO NOTHING`,
		learner, school, kind, from, app, schoolday.Now().Year(), by)
	if err != nil {
		return false, fmt.Errorf("transition: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// transition is the move recorded for the application's learner into its school.
func transition(ctx context.Context, tx pgx.Tx, app int64) (map[string]any, error) {
	var kind string
	var fromSchool *int64
	var year int
	var at time.Time
	err := tx.QueryRow(ctx, `SELECT t.from_kind, t.from_school_id, t.intake_year, t.confirmed_at FROM learner_transitions t
		JOIN network_applications a ON a.user_id = t.learner_id AND a.school_id = t.school_id
		WHERE a.id = $1 ORDER BY t.confirmed_at DESC LIMIT 1`, app).Scan(&kind, &fromSchool, &year, &at)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("transition: %w", err)
	}
	return map[string]any{"from": kind, "from_school": fromSchool, "intake_year": year, "confirmed_at": at}, nil
}
