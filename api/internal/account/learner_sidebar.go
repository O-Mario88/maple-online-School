package account

// The learner sidebar scope and the learner's learning contexts (the learner navigation standard, 18 Dec 2026). Every
// learner has their independent learning on Maple; a school adds a context of its own and never takes that away. A
// school context is named by ?institution_id= and checked on every read and write: an active class enrolment, or an
// active learner place, at an active school. Each context keeps its own menu state, so one school's never answers for
// another or for the learner's independent learning.

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	scopeLearner          = "learner"
	learnerWorkspacesPath = "/api/v1/learner/workspaces/"

	learnerContextIndependent = "independent"
	learnerContextSchool      = "school"
)

// learnerSidebarGroups are the learner menu's collapsible groups: today only More (components/shell/LearnerChrome).
var learnerSidebarGroups = []string{"more"}

var errNotLearningHere = errors.New("account: no learner place at this school")

// LearnerSchool is one school a learner learns at.
type LearnerSchool struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// LearnerPlace is a school a learner learns at with their class level there, "" before they are in a class.
type LearnerPlace struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Level string `json:"level"`
}

// LearnerWorkspaces is GET /api/v1/learner/workspaces/: independent learning is always there; schools come from the
// learner's own active enrolments and learner places. OwnStudy is whether they also set up a class for themselves, so
// that they have own study to switch to.
type LearnerWorkspaces struct {
	Independent bool           `json:"independent"`
	OwnStudy    bool           `json:"own_study"`
	Schools     []LearnerPlace `json:"schools"`
}

// SidebarLearnerContext is the context a learner menu answers for: their independent learning, or one school.
type SidebarLearnerContext struct {
	Kind       string  `json:"kind"`
	SchoolID   *int64  `json:"school_id,omitempty"`
	SchoolName *string `json:"school_name,omitempty"`
}

// learnerSchoolsSQL lists the active schools where $1 has an active class enrolment or an active learner place.
// $2 = 0 lists them all; otherwise only that school.
const learnerSchoolsSQL = `
	SELECT i.id, i.name
	FROM institutions_institution i
	WHERE i.is_active AND ($2::bigint = 0 OR i.id = $2)
	  AND (EXISTS (SELECT 1 FROM classes_classenrollment e
	               JOIN classes_class c ON c.id = e.enrolled_class_id
	               WHERE c.institution_id = i.id AND e.student_id = $1 AND e.status = 'active')
	       OR EXISTS (SELECT 1 FROM institutions_institutionmembership m
	                  WHERE m.institution_id = i.id AND m.user_id = $1 AND m.status = 'active' AND m.role = 'student'))
	ORDER BY i.name, i.id`

// learnerLevelSQL names the class level $1 learns at in school $2: their stream's, else any class of theirs there.
const learnerLevelSQL = `
	SELECT COALESCE((SELECT l.name FROM classes_classenrollment e
	                 JOIN classes_class c ON c.id = e.enrolled_class_id
	                 JOIN curriculum_classlevel l ON l.id = c.class_level_id
	                 WHERE e.student_id = $1 AND c.institution_id = $2 AND e.status = 'active'
	                 ORDER BY c.is_stream DESC, c.id LIMIT 1), '')`

func learnerSchools(ctx context.Context, q rowQuerier, userID, only int64) ([]LearnerSchool, error) {
	rows, err := q.Query(ctx, learnerSchoolsSQL, userID, only)
	if err != nil {
		return nil, fmt.Errorf("list learner schools: %w", err)
	}
	schools, err := pgx.CollectRows(rows, pgx.RowToStructByPos[LearnerSchool])
	if err != nil {
		return nil, fmt.Errorf("read learner schools: %w", err)
	}
	return schools, nil
}

// learnerContext resolves ?institution_id=: none is the independent context, otherwise a school the learner learns at.
func learnerContext(ctx context.Context, q rowQuerier, r *http.Request, userID int64) (*SidebarLearnerContext, int, error) {
	if strings.TrimSpace(r.URL.Query().Get("institution_id")) == "" {
		return &SidebarLearnerContext{Kind: learnerContextIndependent}, http.StatusOK, nil
	}
	school, ok := teacherSidebarSchool(r)
	if !ok {
		return nil, http.StatusBadRequest, nil
	}
	schools, err := learnerSchools(ctx, q, userID, school)
	if err != nil {
		return nil, http.StatusInternalServerError, err
	}
	if len(schools) == 0 {
		return nil, http.StatusForbidden, errNotLearningHere
	}
	return &SidebarLearnerContext{Kind: learnerContextSchool, SchoolID: &schools[0].ID, SchoolName: &schools[0].Name}, http.StatusOK, nil
}

// onlyLearners refuses anyone but a learner account.
func onlyLearners(w http.ResponseWriter, user identity.User) bool {
	if user.Role == learnerRole {
		return true
	}
	httpx.WriteError(w, http.StatusForbidden, "forbidden", "This menu is for learners.")
	return false
}

func (h *Handler) getLearnerWorkspaces(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	user := identity.UserFrom(r.Context())
	if !onlyLearners(w, user) {
		return
	}
	schools, err := learnerSchools(r.Context(), h.pool, user.ID, 0)
	if err != nil {
		writeLearnerMenuError(w, user, err)
		return
	}
	out := LearnerWorkspaces{Independent: true, Schools: make([]LearnerPlace, 0, len(schools))}
	for _, s := range schools {
		place := LearnerPlace{ID: s.ID, Name: s.Name}
		if err := h.pool.QueryRow(r.Context(), learnerLevelSQL, user.ID, s.ID).Scan(&place.Level); err != nil {
			writeLearnerMenuError(w, user, fmt.Errorf("read the learner's class: %w", err))
			return
		}
		out.Schools = append(out.Schools, place)
	}
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM account_setups WHERE account_id = $1)`, user.ID).Scan(&out.OwnStudy); err != nil {
		writeLearnerMenuError(w, user, fmt.Errorf("read the learner's own set-up: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// writeLearnerContextError answers a context that could not be resolved.
func writeLearnerContextError(w http.ResponseWriter, user identity.User, status int, err error) {
	switch status {
	case http.StatusBadRequest:
		httpx.WriteError(w, http.StatusBadRequest, "invalid_context", "Choose one of your schools (institution_id), or none for your own learning.")
	case http.StatusForbidden:
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "You don't learn at that school.")
	default:
		writeLearnerMenuError(w, user, err)
	}
}

func writeLearnerMenuError(w http.ResponseWriter, user identity.User, err error) {
	if !errors.Is(err, context.Canceled) {
		slog.Error("learner menu", "user_id", user.ID, "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not load your menu.")
}

func (h *Handler) getLearnerSidebar(w http.ResponseWriter, r *http.Request, user identity.User) {
	if !onlyLearners(w, user) {
		return
	}
	place, status, err := learnerContext(r.Context(), h.pool, r, user.ID)
	if status != http.StatusOK {
		writeLearnerContextError(w, user, status, err)
		return
	}
	h.writeLearnerSidebar(w, r, user, place)
}

func (h *Handler) putLearnerSidebar(w http.ResponseWriter, r *http.Request, user identity.User) {
	ctx := r.Context()
	if !onlyLearners(w, user) {
		return
	}
	revision, ok := ifMatchRevision(r)
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "revision_required", "Send the revision you last read in If-Match.")
		return
	}
	in, msg := decodeMenuState(w, r, learnerSidebarGroups)
	if msg != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", msg)
		return
	}
	tx, err := h.pool.Begin(ctx)
	if err != nil {
		writeLearnerMenuError(w, user, fmt.Errorf("begin: %w", err))
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// Only menu state is written, so the place is checked in the same transaction without holding the enrolment rows.
	place, status, err := learnerContext(ctx, tx, r, user.ID)
	if status != http.StatusOK {
		writeLearnerContextError(w, user, status, err)
		return
	}
	saved, err := saveLearnerSidebar(ctx, tx, user.ID, place.SchoolID, revision, *in.Collapsed, *in.ExpandedGroups)
	if err != nil {
		writeLearnerMenuError(w, user, err)
		return
	}
	if !saved {
		httpx.WriteError(w, http.StatusPreconditionFailed, "stale_revision", "Your menu changed elsewhere. Reload it and try again.")
		return
	}
	if err := tx.Commit(ctx); err != nil {
		writeLearnerMenuError(w, user, fmt.Errorf("commit: %w", err))
		return
	}
	h.writeLearnerSidebar(w, r, user, place)
}

// saveLearnerSidebar writes the context's state only if revision is still the stored one (0 = none stored yet). It
// reports false when another save got there first.
func saveLearnerSidebar(ctx context.Context, tx pgx.Tx, userID int64, school *int64, revision int64, collapsed bool, groups []string) (bool, error) {
	query := `
		UPDATE learner_sidebar_preferences
		SET collapsed = $3, expanded_groups = $4, revision = revision + 1, updated_at = now()
		WHERE user_id = $1 AND institution_id IS NOT DISTINCT FROM $2 AND revision = $5`
	args := []any{userID, school, collapsed, groups, revision}
	if revision == 0 {
		query = `
			INSERT INTO learner_sidebar_preferences (user_id, institution_id, collapsed, expanded_groups, revision, updated_at)
			VALUES ($1, $2, $3, $4, 1, now())
			ON CONFLICT DO NOTHING`
		args = args[:4]
	}
	tag, err := tx.Exec(ctx, query, args...)
	if err != nil {
		return false, fmt.Errorf("save learner sidebar: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (h *Handler) writeLearnerSidebar(w http.ResponseWriter, r *http.Request, user identity.User, place *SidebarLearnerContext) {
	collapsed, groups, revision := false, []string{}, int64(0)
	var updatedAt *time.Time
	var stamp time.Time
	err := h.pool.QueryRow(r.Context(), `
		SELECT collapsed, expanded_groups, revision, updated_at
		FROM learner_sidebar_preferences WHERE user_id = $1 AND institution_id IS NOT DISTINCT FROM $2`,
		user.ID, place.SchoolID).Scan(&collapsed, &groups, &revision, &stamp)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
	case err != nil:
		writeLearnerMenuError(w, user, fmt.Errorf("read learner sidebar: %w", err))
		return
	default:
		updatedAt = &stamp
	}
	if groups == nil {
		groups = []string{}
	}
	w.Header().Set("ETag", fmt.Sprintf(`"%d"`, revision))
	httpx.WriteJSON(w, http.StatusOK, SidebarNavigationResponse{
		Scope:          scopeLearner,
		Collapsed:      collapsed,
		ExpandedGroups: groups,
		UpdatedAt:      updatedAt,
		LearnerContext: place,
		Revision:       &revision,
	})
}
