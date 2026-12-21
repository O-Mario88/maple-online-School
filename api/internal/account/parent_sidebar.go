package account

// The parent sidebar scope and a parent's contexts (the parent navigation standard, 18 Dec 2026). A parent's menu
// answers for one child at a time, the one chosen in the parent top bar: each approved child (and the school each
// learns at, if any) is a context. The chosen child is saved with the menu's own state so every device opens on the
// same child, and it is checked on every read and write: a child no longer linked is never answered for.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/family"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	scopeParent          = "parent"
	parentWorkspacesPath = "/api/v1/parent/workspaces/"
	parentRole           = "parent"
)

// ParentChild is one of a parent's children: the key the parent frame names them by, and the schools they learn at.
type ParentChild struct {
	Key       string          `json:"key"`
	Name      string          `json:"name"`
	LearnerID *int64          `json:"learner_id,omitempty"`
	Schools   []LearnerSchool `json:"schools"`
	// term is the child's current term, which the menu's homework count reads.
	term string
}

// ParentWorkspaces is GET /api/v1/parent/workspaces/.
type ParentWorkspaces struct {
	Children []ParentChild `json:"children"`
}

// The two parents Maple serves (Edwin, 18 Dec 2026): a school learner's parent pays the school; an independent
// learner's parent pays Maple. Each has their own menu.
const (
	parentKindSchool      = "school"
	parentKindIndependent = "independent"
)

// SidebarParentContext is the child a parent's menu answers for, and so which parent's menu it is.
type SidebarParentContext struct {
	Child     string          `json:"child"`
	ChildName string          `json:"child_name"`
	Schools   []LearnerSchool `json:"schools"`
	// Kind is school while the chosen child learns at a school, else independent.
	Kind string `json:"kind"`
}

type parentSidebarInput struct {
	Collapsed      *bool     `json:"collapsed"`
	ExpandedGroups *[]string `json:"expanded_groups"`
	Child          *string   `json:"child"`
}

// parentChildren lists the parent's children with each child's schools (learnerSchoolsSQL on their learner account).
func (h *Handler) parentChildren(ctx context.Context, userID int64) ([]ParentChild, error) {
	listed, err := family.NewPostgresStore(h.pool).Children(ctx, userID)
	if err != nil {
		return nil, err
	}
	children := make([]ParentChild, 0, len(listed))
	for _, c := range listed {
		schools := []LearnerSchool{}
		if c.StudentUserID != nil {
			found, err := learnerSchools(ctx, h.pool, *c.StudentUserID, 0)
			if err != nil {
				return nil, err
			}
			if found != nil {
				schools = found
			}
		}
		children = append(children, ParentChild{Key: c.ID, Name: c.Name, LearnerID: c.StudentUserID, Schools: schools, term: c.ActiveTerm})
	}
	return children, nil
}

// parentAccount loads the children of a parent: an account with the parent role or with children of its own. It
// answers false (having written 403) for anyone else.
func (h *Handler) parentAccount(ctx context.Context, w http.ResponseWriter, user identity.User) ([]ParentChild, bool) {
	children, err := h.parentChildren(ctx, user.ID)
	if err != nil {
		writeParentMenuError(w, user, err)
		return nil, false
	}
	if user.Role != parentRole && len(children) == 0 {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "This menu is for parents.")
		return nil, false
	}
	return children, true
}

func (h *Handler) getParentWorkspaces(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	user := identity.UserFrom(r.Context())
	children, ok := h.parentAccount(r.Context(), w, user)
	if !ok {
		return
	}
	httpx.WriteJSON(w, http.StatusOK, ParentWorkspaces{Children: children})
}

func writeParentMenuError(w http.ResponseWriter, user identity.User, err error) {
	if !errors.Is(err, context.Canceled) {
		slog.Error("parent menu", "user_id", user.ID, "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not load your menu.")
}

func (h *Handler) getParentSidebar(w http.ResponseWriter, r *http.Request, user identity.User) {
	children, ok := h.parentAccount(r.Context(), w, user)
	if !ok {
		return
	}
	h.writeParentSidebar(w, r, user, children)
}

// decodeParentMenu reads a save: both menu fields, and the chosen child whenever the parent has children. The parent
// menu has no collapsible groups.
func decodeParentMenu(w http.ResponseWriter, r *http.Request, children []ParentChild) (parentSidebarInput, string) {
	var in parentSidebarInput
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16*1024))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil {
		return in, "Only collapsed, expanded_groups and child can be saved."
	}
	if in.Collapsed == nil || in.ExpandedGroups == nil {
		return in, "Send both collapsed and expanded_groups."
	}
	if len(*in.ExpandedGroups) > 0 {
		return in, "The parent menu has no groups to expand."
	}
	if len(children) > 0 && (in.Child == nil || strings.TrimSpace(*in.Child) == "") {
		return in, "Name the chosen child."
	}
	return in, ""
}

func (h *Handler) putParentSidebar(w http.ResponseWriter, r *http.Request, user identity.User) {
	ctx := r.Context()
	children, ok := h.parentAccount(ctx, w, user)
	if !ok {
		return
	}
	revision, ok := ifMatchRevision(r)
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "revision_required", "Send the revision you last read in If-Match.")
		return
	}
	in, msg := decodeParentMenu(w, r, children)
	if msg != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", msg)
		return
	}
	var child *string
	if len(children) > 0 {
		key := strings.TrimSpace(*in.Child)
		if !slices.ContainsFunc(children, func(c ParentChild) bool { return c.Key == key }) {
			httpx.WriteError(w, http.StatusForbidden, "forbidden", "That child isn't linked to your account.")
			return
		}
		child = &key
	}
	saved, err := h.saveParentSidebar(ctx, user.ID, revision, *in.Collapsed, child)
	if err != nil {
		writeParentMenuError(w, user, err)
		return
	}
	if !saved {
		httpx.WriteError(w, http.StatusPreconditionFailed, "stale_revision", "Your menu changed elsewhere. Reload it and try again.")
		return
	}
	h.writeParentSidebar(w, r, user, children)
}

// saveParentSidebar writes the state only if revision is still the stored one (0 = none stored yet). It reports false
// when another save got there first.
func (h *Handler) saveParentSidebar(ctx context.Context, userID, revision int64, collapsed bool, child *string) (bool, error) {
	query := `
		UPDATE parent_sidebar_preferences
		SET collapsed = $2, child_key = $3, revision = revision + 1, updated_at = now()
		WHERE user_id = $1 AND revision = $4`
	args := []any{userID, collapsed, child, revision}
	if revision == 0 {
		query = `
			INSERT INTO parent_sidebar_preferences (user_id, collapsed, child_key, revision, updated_at)
			VALUES ($1, $2, $3, 1, now())
			ON CONFLICT (user_id) DO NOTHING`
		args = args[:3]
	}
	tag, err := h.pool.Exec(ctx, query, args...)
	if err != nil {
		return false, fmt.Errorf("save parent sidebar: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// parentContext is the saved child while it is still theirs, else their first child; nil with no children.
func parentContext(children []ParentChild, saved *string) *SidebarParentContext {
	if len(children) == 0 {
		return nil
	}
	chosen := children[0]
	if saved != nil {
		if i := slices.IndexFunc(children, func(c ParentChild) bool { return c.Key == *saved }); i >= 0 {
			chosen = children[i]
		}
	}
	kind := parentKindIndependent
	if len(chosen.Schools) > 0 {
		kind = parentKindSchool
	}
	return &SidebarParentContext{Child: chosen.Key, ChildName: chosen.Name, Schools: chosen.Schools, Kind: kind}
}

func (h *Handler) writeParentSidebar(w http.ResponseWriter, r *http.Request, user identity.User, children []ParentChild) {
	collapsed, revision := false, int64(0)
	var child *string
	var updatedAt *time.Time
	var stamp time.Time
	err := h.pool.QueryRow(r.Context(), `
		SELECT collapsed, child_key, revision, updated_at FROM parent_sidebar_preferences WHERE user_id = $1`,
		user.ID).Scan(&collapsed, &child, &revision, &stamp)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
	case err != nil:
		writeParentMenuError(w, user, fmt.Errorf("read parent sidebar: %w", err))
		return
	default:
		updatedAt = &stamp
	}
	chosen := parentContext(children, child)
	w.Header().Set("ETag", fmt.Sprintf(`"%d"`, revision))
	httpx.WriteJSON(w, http.StatusOK, SidebarNavigationResponse{
		Scope:          scopeParent,
		Collapsed:      collapsed,
		ExpandedGroups: []string{},
		UpdatedAt:      updatedAt,
		Badges:         h.parentMenuCounts(r.Context(), user, children, chosen),
		ParentContext:  chosen,
		Revision:       &revision,
	})
}

// parentMenuCounts are the menu's badges for the chosen child. A count that could not be read is left out, never
// shown as 0.
func (h *Handler) parentMenuCounts(ctx context.Context, user identity.User, children []ParentChild, chosen *SidebarParentContext) map[string]int64 {
	child := family.PortalChild{}
	if chosen != nil {
		i := slices.IndexFunc(children, func(c ParentChild) bool { return c.Key == chosen.Child })
		child = family.PortalChild{ID: chosen.Child, StudentUserID: children[i].LearnerID, ActiveTerm: children[i].term}
	}
	counts, err := family.NewPostgresStore(h.pool).MenuCounts(ctx, user.ID, child)
	if err != nil {
		if !errors.Is(err, context.Canceled) {
			slog.Warn("parent menu counts", "user_id", user.ID, "err", err)
		}
		return nil
	}
	return counts
}
