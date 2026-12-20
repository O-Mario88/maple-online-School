package account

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

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	sidebarNavPath = "/api/v1/navigation/sidebar/{scope}/"
	scopeCommand   = "command"
	scopeSchool    = "school"
	// scopeInstitutionTeacher is a school teacher's menu at one school (teacher_sidebar.go).
	scopeInstitutionTeacher = "institution_teacher"
)

var validSidebarGroups = map[string][]string{
	scopeCommand: {
		"users-growth",
		"institutions",
		"learning-academic",
		"commerce",
		"finance",
		"operations",
		"security",
		"trust-safety",
		"communications",
	},
	scopeSchool: {
		"people-admissions",
		"academics",
		"finance",
		"accounting",
		"school-management",
		"administration",
	},
}

var schoolStaffSidebarRoles = map[string]bool{
	"director":         true,
	"headteacher":      true,
	"deputy":           true,
	"registrar":        true,
	"dos":              true,
	"class_teacher":    true,
	"subject_teacher":  true,
	"librarian":        true,
	"counselor":        true,
	"exam_officer":     true,
	"ict_admin":        true,
	"bursar":           true,
	"assistant_bursar": true,
	"accounts_clerk":   true,
	"accountant":       true,
}

// SidebarHealth is real telemetry-backed platform health computed from command_ops_* tables.
type SidebarHealth struct {
	Status            string     `json:"status"`
	Summary           string     `json:"summary"`
	OpenIncidents     int64      `json:"open_incidents"`
	CriticalIncidents int64      `json:"critical_incidents"`
	LastReadingAt     *time.Time `json:"last_reading_at,omitempty"`
}

// SidebarSchoolContext identifies the active institution membership for school-scoped navigation.
type SidebarSchoolContext struct {
	SchoolID   int64  `json:"school_id"`
	SchoolName string `json:"school_name"`
	Role       string `json:"role"`
	// Roles are all the person's roles at the school (the institution_teacher scope only).
	Roles []string `json:"roles,omitempty"`
}

// SidebarNavigationResponse is returned by GET and PUT /api/v1/navigation/sidebar/{scope}/.
type SidebarNavigationResponse struct {
	Scope          string                `json:"scope"`
	Collapsed      bool                  `json:"collapsed"`
	ExpandedGroups []string              `json:"expanded_groups"`
	UpdatedAt      *time.Time            `json:"updated_at,omitempty"`
	Health         *SidebarHealth        `json:"health,omitempty"`
	Badges         map[string]int64      `json:"badges,omitempty"`
	SchoolContext  *SidebarSchoolContext `json:"school_context,omitempty"`
	// Capabilities belong to the institution_teacher scope only; Revision to it and the learner and parent scopes.
	Capabilities []string `json:"capabilities,omitempty"`
	Revision     *int64   `json:"revision,omitempty"`
	// LearnerContext belongs to the learner scope only (learner_sidebar.go).
	LearnerContext *SidebarLearnerContext `json:"learner_context,omitempty"`
	// ParentContext belongs to the parent scope only (parent_sidebar.go): the chosen child.
	ParentContext *SidebarParentContext `json:"parent_context,omitempty"`
}

type sidebarPreferenceInput struct {
	Collapsed      bool     `json:"collapsed"`
	ExpandedGroups []string `json:"expanded_groups"`
}

func (h *Handler) mountSidebarNavigation(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(sidebarNavPath, h.getSidebarNavigation)
		r.Put(sidebarNavPath, h.putSidebarNavigation)
		r.Get(learnerWorkspacesPath, h.getLearnerWorkspaces)
		r.Get(parentWorkspacesPath, h.getParentWorkspaces)
	})
}

func requestedSidebarSchoolID(r *http.Request) int64 {
	raw := strings.TrimSpace(r.URL.Query().Get("school"))
	if raw == "" {
		raw = strings.TrimSpace(r.Header.Get("X-Maple-School"))
	}
	if raw == "" {
		return 0
	}
	id, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || id <= 0 {
		return 0
	}
	return id
}

func (h *Handler) authorizeSidebarScope(ctx context.Context, user identity.User, scope string, schoolID int64) (*SidebarSchoolContext, int, string, string) {
	switch scope {
	case scopeCommand:
		if user.Role != "admin" {
			return nil, http.StatusForbidden, "forbidden", "Only Maple platform administrators can access Maple Command navigation."
		}
		return nil, http.StatusOK, "", ""
	case scopeSchool:
		schoolCtx, err := h.lookupSchoolContext(ctx, user.ID, schoolID)
		if err != nil {
			slog.Error("sidebar school context lookup failed", "user_id", user.ID, "err", err)
			return nil, http.StatusInternalServerError, "server_error", "Could not verify school navigation access."
		}
		if schoolID > 0 && schoolCtx == nil && user.Role != "admin" {
			return nil, http.StatusForbidden, "forbidden", "You do not have an active staff membership in the requested school."
		}
		if user.Role == "admin" || user.Role == "institution" {
			return schoolCtx, http.StatusOK, "", ""
		}
		if schoolCtx != nil && schoolStaffSidebarRoles[schoolCtx.Role] {
			return schoolCtx, http.StatusOK, "", ""
		}
		return nil, http.StatusForbidden, "forbidden", "Only institution staff can access School Admin navigation."
	default:
		return nil, http.StatusBadRequest, "invalid_scope", "Sidebar scope must be 'command', 'school', 'institution_teacher', 'learner' or 'parent'."
	}
}

func (h *Handler) lookupSchoolContext(ctx context.Context, userID int64, requestedSchoolID int64) (*SidebarSchoolContext, error) {
	var out SidebarSchoolContext
	var err error
	if requestedSchoolID > 0 {
		err = h.pool.QueryRow(ctx, `
			SELECT m.institution_id, i.name, m.role
			FROM institutions_institutionmembership m
			JOIN institutions_institution i ON i.id = m.institution_id
			WHERE m.user_id = $1 AND m.institution_id = $2 AND m.status = 'active' AND i.is_active
			LIMIT 1
		`, userID, requestedSchoolID).Scan(&out.SchoolID, &out.SchoolName, &out.Role)
	} else {
		err = h.pool.QueryRow(ctx, `
			SELECT m.institution_id, i.name, m.role
			FROM institutions_institutionmembership m
			JOIN institutions_institution i ON i.id = m.institution_id
			WHERE m.user_id = $1 AND m.status = 'active' AND i.is_active
			ORDER BY
				CASE m.role
					WHEN 'director' THEN 1
					WHEN 'headteacher' THEN 2
					WHEN 'deputy' THEN 3
					WHEN 'registrar' THEN 4
					WHEN 'dos' THEN 5
					WHEN 'ict_admin' THEN 6
					WHEN 'bursar' THEN 7
					WHEN 'assistant_bursar' THEN 8
					WHEN 'accounts_clerk' THEN 9
					WHEN 'accountant' THEN 10
					ELSE 20
				END,
				m.joined_at ASC
			LIMIT 1
		`, userID).Scan(&out.SchoolID, &out.SchoolName, &out.Role)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &out, nil
}

func (h *Handler) readSidebarPreference(ctx context.Context, userID int64, scope string) (bool, []string, *time.Time, error) {
	var collapsed bool
	var groups []string
	var updatedAt time.Time
	err := h.pool.QueryRow(ctx, `
		SELECT collapsed, expanded_groups, updated_at
		FROM user_sidebar_preferences
		WHERE user_id = $1 AND scope = $2
	`, userID, scope).Scan(&collapsed, &groups, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, []string{}, nil, nil
	}
	if err != nil {
		return false, nil, nil, err
	}
	if groups == nil {
		groups = []string{}
	}
	return collapsed, groups, &updatedAt, nil
}

func (h *Handler) computeCommandTelemetry(ctx context.Context) (*SidebarHealth, map[string]int64, error) {
	var openIncidents, criticalIncidents int64
	if err := h.pool.QueryRow(ctx, `
		SELECT
			COUNT(*) FILTER (WHERE status <> 'Resolved'),
			COUNT(*) FILTER (WHERE status <> 'Resolved' AND severity = 'Critical')
		FROM command_ops_incidents
	`).Scan(&openIncidents, &criticalIncidents); err != nil {
		return nil, nil, fmt.Errorf("count command ops incidents: %w", err)
	}

	var readingsCount int64
	var lastReadingAt *time.Time
	var errorRate float64
	if err := h.pool.QueryRow(ctx, `
		SELECT
			COUNT(*),
			MAX(read_at),
			COALESCE(MAX(value) FILTER (WHERE measure = 'error_rate'), 0)
		FROM command_ops_readings
	`).Scan(&readingsCount, &lastReadingAt, &errorRate); err != nil {
		return nil, nil, fmt.Errorf("read command ops readings: %w", err)
	}

	health := &SidebarHealth{
		OpenIncidents:     openIncidents,
		CriticalIncidents: criticalIncidents,
		LastReadingAt:     lastReadingAt,
	}
	switch {
	case readingsCount == 0 && openIncidents == 0:
		health.Status = "unavailable"
		health.Summary = "Telemetry unavailable"
	case criticalIncidents > 0:
		health.Status = "degraded"
		if criticalIncidents == 1 {
			health.Summary = "1 critical incident open"
		} else {
			health.Summary = fmt.Sprintf("%d critical incidents open", criticalIncidents)
		}
	case openIncidents > 0 || errorRate >= 2.0:
		health.Status = "degraded"
		if openIncidents == 1 {
			health.Summary = "1 active incident"
		} else if openIncidents > 1 {
			health.Summary = fmt.Sprintf("%d active incidents", openIncidents)
		} else {
			health.Summary = "Elevated error rate detected"
		}
	default:
		health.Status = "healthy"
		health.Summary = "All monitored services operational"
	}

	badges := map[string]int64{}
	var verificationPending, supportOpen, privacyOpen, pipelineActive int64
	if err := h.pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM command_teacher_screenings
		WHERE status NOT IN ('approved', 'rejected', 'blocked')
	`).Scan(&verificationPending); err == nil && verificationPending > 0 {
		badges["verification-queue"] = verificationPending
	}
	if err := h.pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM command_support_tickets
		WHERE status <> 'Resolved'
	`).Scan(&supportOpen); err == nil && supportOpen > 0 {
		badges["support-escalations"] = supportOpen
	}
	if err := h.pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM command_privacy_requests
		WHERE status NOT IN ('Completed', 'Rejected')
	`).Scan(&privacyOpen); err == nil && privacyOpen > 0 {
		badges["data-requests"] = privacyOpen
	}
	if err := h.pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM command_school_pipeline
		WHERE stage <> 'Active Tenant'
	`).Scan(&pipelineActive); err == nil && pipelineActive > 0 {
		badges["institutional-onboarding"] = pipelineActive
	}

	return health, badges, nil
}

func (h *Handler) buildSidebarResponse(ctx context.Context, user identity.User, scope string, schoolCtx *SidebarSchoolContext) (SidebarNavigationResponse, error) {
	collapsed, expandedGroups, updatedAt, err := h.readSidebarPreference(ctx, user.ID, scope)
	if err != nil {
		return SidebarNavigationResponse{}, err
	}
	resp := SidebarNavigationResponse{
		Scope:          scope,
		Collapsed:      collapsed,
		ExpandedGroups: expandedGroups,
		UpdatedAt:      updatedAt,
	}
	if scope == scopeCommand {
		health, badges, err := h.computeCommandTelemetry(ctx)
		if err != nil {
			return SidebarNavigationResponse{}, err
		}
		resp.Health = health
		resp.Badges = badges
	} else if scope == scopeSchool {
		resp.SchoolContext = schoolCtx
	}
	return resp, nil
}

func (h *Handler) getSidebarNavigation(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	scope := strings.TrimSpace(chi.URLParam(r, "scope"))
	user := identity.UserFrom(r.Context())
	switch scope {
	case scopeInstitutionTeacher:
		h.getTeacherSidebar(w, r, user)
		return
	case scopeLearner:
		h.getLearnerSidebar(w, r, user)
		return
	case scopeParent:
		h.getParentSidebar(w, r, user)
		return
	}

	schoolCtx, status, code, msg := h.authorizeSidebarScope(r.Context(), user, scope, requestedSidebarSchoolID(r))
	if status != http.StatusOK {
		httpx.WriteError(w, status, code, msg)
		return
	}

	resp, err := h.buildSidebarResponse(r.Context(), user, scope, schoolCtx)
	if err != nil {
		slog.Error("get sidebar navigation failed", "user_id", user.ID, "scope", scope, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not load sidebar navigation state.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) putSidebarNavigation(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	scope := strings.TrimSpace(chi.URLParam(r, "scope"))
	user := identity.UserFrom(r.Context())
	switch scope {
	case scopeInstitutionTeacher:
		h.putTeacherSidebar(w, r, user)
		return
	case scopeLearner:
		h.putLearnerSidebar(w, r, user)
		return
	case scopeParent:
		h.putParentSidebar(w, r, user)
		return
	}

	schoolCtx, status, code, msg := h.authorizeSidebarScope(r.Context(), user, scope, requestedSidebarSchoolID(r))
	if status != http.StatusOK {
		httpx.WriteError(w, status, code, msg)
		return
	}

	var in sidebarPreferenceInput
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16*1024)).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Invalid sidebar preferences payload.")
		return
	}

	allowed := validSidebarGroups[scope]
	cleanGroups := make([]string, 0, len(in.ExpandedGroups))
	for _, g := range in.ExpandedGroups {
		g = strings.TrimSpace(g)
		if !slices.Contains(allowed, g) {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_group", fmt.Sprintf("Unknown navigation group %q for scope %q.", g, scope))
			return
		}
		if !slices.Contains(cleanGroups, g) {
			cleanGroups = append(cleanGroups, g)
		}
	}

	_, err := h.pool.Exec(r.Context(), `
		INSERT INTO user_sidebar_preferences (user_id, scope, collapsed, expanded_groups, updated_at)
		VALUES ($1, $2, $3, $4, now())
		ON CONFLICT (user_id, scope) DO UPDATE
		SET collapsed = EXCLUDED.collapsed,
		    expanded_groups = EXCLUDED.expanded_groups,
		    updated_at = now()
	`, user.ID, scope, in.Collapsed, cleanGroups)
	if err != nil {
		slog.Error("save sidebar navigation failed", "user_id", user.ID, "scope", scope, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not save sidebar preferences.")
		return
	}

	resp, err := h.buildSidebarResponse(r.Context(), user, scope, schoolCtx)
	if err != nil {
		slog.Error("reload sidebar navigation failed", "user_id", user.ID, "scope", scope, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload sidebar preferences.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, resp)
}
