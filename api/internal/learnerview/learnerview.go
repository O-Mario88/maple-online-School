// Package learnerview decides who besides a learner may read their progress and Skill Tree (Edwin, 17 Dec 2026):
// a teacher of a class the learner is actively enrolled in, and a parent or guardian whose link to the learner has
// been approved. Nobody else. Every attempt, allowed or not, goes into the academic access audit log.
package learnerview

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// ErrNotYours is a learner the viewer may not read the progress of, or one that doesn't exist.
var ErrNotYours = errors.New("learnerview: not one of your learners")

const auditAction = "view_learner_progress"

// Learner is the learner the viewer may read the progress of, as the progress code expects its signed-in learner.
func Learner(ctx context.Context, pool *pgxpool.Pool, viewer identity.User, learnerID int64, path string) (identity.User, error) {
	allowed, err := mayRead(ctx, pool, viewer, learnerID)
	if err != nil {
		return identity.User{}, err
	}
	outcome := "denied"
	if allowed {
		outcome = "allowed"
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO academic_access_audit_logs (actor_id, actor_role, action, target_learner, resource_path, outcome)
		VALUES ($1, $2, $3, $4, $5, $6)`, viewer.ID, viewer.Role, auditAction, learnerID, path, outcome); err != nil {
		return identity.User{}, fmt.Errorf("audit: %w", err)
	}
	if !allowed {
		return identity.User{}, ErrNotYours
	}
	l := identity.User{ID: learnerID}
	if err := pool.QueryRow(ctx, `SELECT email, full_name, role, country_code, is_active FROM accounts_user WHERE id = $1 AND role = 'student'`,
		learnerID).Scan(&l.Email, &l.FullName, &l.Role, &l.CountryCode, &l.IsActive); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return identity.User{}, ErrNotYours
		}
		return identity.User{}, fmt.Errorf("learner: %w", err)
	}
	return l, nil
}

func mayRead(ctx context.Context, pool *pgxpool.Pool, viewer identity.User, learnerID int64) (bool, error) {
	var query string
	switch viewer.Role {
	case "teacher":
		query = `SELECT EXISTS (
			SELECT 1 FROM classes_classenrollment e
			JOIN classes_class c ON c.id = e.enrolled_class_id
			WHERE e.student_id = $2 AND e.status = 'active' AND c.teacher_id = $1)`
	case "parent", "guardian":
		query = `SELECT EXISTS (
			SELECT 1 FROM parent_portal_parentstudentlink l
			JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
			JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
			WHERE pp.user_id = $1 AND sp.user_id = $2 AND l.consent_status = 'approved')`
	default:
		return false, nil
	}
	var ok bool
	if err := pool.QueryRow(ctx, query, viewer.ID, learnerID).Scan(&ok); err != nil {
		return false, fmt.Errorf("may read: %w", err)
	}
	return ok, nil
}

// FromRequest is the learner the address's {id} names, when the signed-in viewer may read their progress; else it
// writes the answer (404 for a learner that isn't theirs, so it can't be used to find out who exists) and is false.
func FromRequest(w http.ResponseWriter, r *http.Request, pool *pgxpool.Pool) (identity.User, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That learner isn't one of yours.")
		return identity.User{}, false
	}
	l, err := Learner(r.Context(), pool, identity.UserFrom(r.Context()), id, r.URL.Path)
	if errors.Is(err, ErrNotYours) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That learner isn't one of yours.")
		return identity.User{}, false
	}
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
		return identity.User{}, false
	}
	return l, true
}
