package account

// The institution_teacher sidebar scope (Edwin's institution teacher navigation proposal, 15 Dec 2026): a school
// teacher's menu state at one school they teach at, named by the required ?institution_id=. Unlike the school scope it
// never guesses the school from the person's memberships: every read and write checks an active teaching place at
// that active school, so one school's preferences and counts never answer for another.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherscope"
)

// teacherSidebarGroups are the teacher menu's collapsible groups: today only More (components/shell/LearnerChrome).
var teacherSidebarGroups = []string{"more"}

// teacherSidebarInput is the only writable state. Pointers tell a missing field from a false or empty one.
type teacherSidebarInput struct {
	Collapsed      *bool     `json:"collapsed"`
	ExpandedGroups *[]string `json:"expanded_groups"`
}

var errNotTeachingHere = errors.New("account: no teaching place at this school")

// rowQuerier is a pool or a transaction.
type rowQuerier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// teacherSchoolPlace reads the person's active staff roles at one active school. With lock, the membership rows are
// held until the transaction ends, so a revocation can't slip between the check and the write.
func teacherSchoolPlace(ctx context.Context, q rowQuerier, userID, school int64, lock bool) (*SidebarSchoolContext, []string, error) {
	sql := `
		SELECT i.name, m.role
		FROM institutions_institutionmembership m
		JOIN institutions_institution i ON i.id = m.institution_id
		WHERE m.user_id = $1 AND m.institution_id = $2 AND m.status = 'active' AND i.is_active
		  AND m.role = ANY($3::text[])`
	if lock {
		sql += ` FOR SHARE OF m`
	}
	rows, err := q.Query(ctx, sql, userID, school, roles.Staff)
	if err != nil {
		return nil, nil, fmt.Errorf("read teaching place: %w", err)
	}
	defer rows.Close()
	var name string
	var held []string
	for rows.Next() {
		var role string
		if err := rows.Scan(&name, &role); err != nil {
			return nil, nil, fmt.Errorf("scan teaching place: %w", err)
		}
		if !slices.Contains(held, role) {
			held = append(held, role)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, nil, fmt.Errorf("read teaching place: %w", err)
	}
	slices.Sort(held)
	caps := teacherscope.Capabilities(held)
	if len(caps) == 0 {
		return nil, nil, errNotTeachingHere
	}
	return &SidebarSchoolContext{SchoolID: school, SchoolName: name, Role: teacherscope.MainRole(held), Roles: held}, caps, nil
}

// teacherSidebarSchool reads ?institution_id=, which must be a positive id.
func teacherSidebarSchool(r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(strings.TrimSpace(r.URL.Query().Get("institution_id")), 10, 64)
	return id, err == nil && id > 0
}

// ifMatchRevision reads the If-Match revision: 4, "4" or W/"4". Zero means the teacher has never saved here.
func ifMatchRevision(r *http.Request) (int64, bool) {
	raw := strings.TrimSpace(r.Header.Get("If-Match"))
	raw = strings.Trim(strings.TrimPrefix(raw, "W/"), `"`)
	rev, err := strconv.ParseInt(raw, 10, 64)
	return rev, err == nil && rev >= 0
}

// writeTeacherPlaceError answers a failed teaching-place check or save.
func writeTeacherPlaceError(w http.ResponseWriter, user identity.User, school int64, err error) {
	if errors.Is(err, errNotTeachingHere) {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "You don't teach at that school.")
		return
	}
	if !errors.Is(err, context.Canceled) {
		slog.Error("teacher sidebar", "user_id", user.ID, "school_id", school, "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not load your menu for that school.")
}

func (h *Handler) getTeacherSidebar(w http.ResponseWriter, r *http.Request, user identity.User) {
	school, ok := teacherSidebarSchool(r)
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_context", "Choose one of your schools (institution_id).")
		return
	}
	place, caps, err := teacherSchoolPlace(r.Context(), h.pool, user.ID, school, false)
	if err != nil {
		writeTeacherPlaceError(w, user, school, err)
		return
	}
	h.writeTeacherSidebar(w, r, user, place, caps)
}

func (h *Handler) putTeacherSidebar(w http.ResponseWriter, r *http.Request, user identity.User) {
	ctx := r.Context()
	school, ok := teacherSidebarSchool(r)
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_context", "Choose one of your schools (institution_id).")
		return
	}
	revision, ok := ifMatchRevision(r)
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "revision_required", "Send the revision you last read in If-Match.")
		return
	}
	in, msg := decodeMenuState(w, r, teacherSidebarGroups)
	if msg != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", msg)
		return
	}

	tx, err := h.pool.Begin(ctx)
	if err != nil {
		writeTeacherPlaceError(w, user, school, fmt.Errorf("begin: %w", err))
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	place, caps, err := teacherSchoolPlace(ctx, tx, user.ID, school, true)
	if err != nil {
		writeTeacherPlaceError(w, user, school, err)
		return
	}
	saved, err := saveTeacherSidebar(ctx, tx, user.ID, school, revision, *in.Collapsed, *in.ExpandedGroups)
	if err != nil {
		writeTeacherPlaceError(w, user, school, err)
		return
	}
	if !saved {
		httpx.WriteError(w, http.StatusPreconditionFailed, "stale_revision", "Your menu changed elsewhere. Reload it and try again.")
		return
	}
	if err := tx.Commit(ctx); err != nil {
		writeTeacherPlaceError(w, user, school, fmt.Errorf("commit: %w", err))
		return
	}
	h.writeTeacherSidebar(w, r, user, place, caps)
}

// decodeMenuState reads a menu save strictly: only collapsed and expanded_groups, both present, and only the menu's own
// groups (the institution_teacher and learner scopes).
func decodeMenuState(w http.ResponseWriter, r *http.Request, known []string) (teacherSidebarInput, string) {
	var in teacherSidebarInput
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16*1024))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil {
		return in, "Only collapsed and expanded_groups can be saved."
	}
	if in.Collapsed == nil || in.ExpandedGroups == nil {
		return in, "Send both collapsed and expanded_groups."
	}
	clean := []string{}
	for _, g := range *in.ExpandedGroups {
		g = strings.TrimSpace(g)
		if !slices.Contains(known, g) {
			return in, fmt.Sprintf("Unknown navigation group %q.", g)
		}
		if !slices.Contains(clean, g) {
			clean = append(clean, g)
		}
	}
	in.ExpandedGroups = &clean
	return in, ""
}

// saveTeacherSidebar writes the preferences only if revision is still the stored one (0 = none stored yet), bumping
// it in the same statement. It reports false when another save got there first.
func saveTeacherSidebar(ctx context.Context, tx pgx.Tx, userID, school, revision int64, collapsed bool, groups []string) (bool, error) {
	query := `
		UPDATE teacher_sidebar_preferences
		SET collapsed = $3, expanded_groups = $4, revision = revision + 1, updated_at = now()
		WHERE user_id = $1 AND institution_id = $2 AND revision = $5`
	args := []any{userID, school, collapsed, groups, revision}
	if revision == 0 {
		query = `
			INSERT INTO teacher_sidebar_preferences (user_id, institution_id, collapsed, expanded_groups, revision, updated_at)
			VALUES ($1, $2, $3, $4, 1, now())
			ON CONFLICT (user_id, institution_id) DO NOTHING`
		args = args[:4]
	}
	tag, err := tx.Exec(ctx, query, args...)
	if err != nil {
		return false, fmt.Errorf("save teacher sidebar: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// writeTeacherSidebar answers with the stored preferences, the school's capabilities and its marking badge.
func (h *Handler) writeTeacherSidebar(w http.ResponseWriter, r *http.Request, user identity.User, place *SidebarSchoolContext, caps []string) {
	resp, err := h.teacherSidebarResponse(r.Context(), user.ID, place, caps)
	if err != nil {
		writeTeacherPlaceError(w, user, place.SchoolID, err)
		return
	}
	w.Header().Set("ETag", fmt.Sprintf(`"%d"`, *resp.Revision))
	httpx.WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) teacherSidebarResponse(ctx context.Context, userID int64, place *SidebarSchoolContext, caps []string) (SidebarNavigationResponse, error) {
	collapsed, groups, revision := false, []string{}, int64(0)
	var updatedAt *time.Time
	var stamp time.Time
	err := h.pool.QueryRow(ctx, `
		SELECT collapsed, expanded_groups, revision, updated_at
		FROM teacher_sidebar_preferences WHERE user_id = $1 AND institution_id = $2`,
		userID, place.SchoolID).Scan(&collapsed, &groups, &revision, &stamp)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
	case err != nil:
		return SidebarNavigationResponse{}, fmt.Errorf("read teacher sidebar: %w", err)
	default:
		updatedAt = &stamp
	}
	if groups == nil {
		groups = []string{}
	}
	// The same count, with the same workspace filter, as the teacher home and marking in this school's workspace.
	ungraded, err := dbgen.New(h.pool).TeacherUngradedStats(ctx, dbgen.TeacherUngradedStatsParams{
		CreatedByID: pgtype.Int8{Int64: userID, Valid: true}, WorkspaceSchool: place.SchoolID,
	})
	if err != nil {
		return SidebarNavigationResponse{}, fmt.Errorf("count ungraded: %w", err)
	}
	return SidebarNavigationResponse{
		Scope:          scopeInstitutionTeacher,
		Collapsed:      collapsed,
		ExpandedGroups: groups,
		UpdatedAt:      updatedAt,
		Badges:         map[string]int64{"ungraded": int64(ungraded.Total)},
		SchoolContext:  place,
		Capabilities:   caps,
		Revision:       &revision,
	}, nil
}
