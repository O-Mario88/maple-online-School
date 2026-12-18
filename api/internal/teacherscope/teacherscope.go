// Package teacherscope limits a teacher's request to one workspace: one school they
// work at, or their own personal (independent) teaching.
//
// The app names the workspace in the X-Maple-School header: a school id, or
// "personal". Without the header a request covers every workspace, as before.
// The server never trusts the header: a school must be one where the user has an
// active staff place, and personal needs an independent teacher.
package teacherscope

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	// Header names the workspace a request is for.
	Header = "X-Maple-School"
	// Path lists the workspaces the signed-in teacher can choose.
	Path = "/api/v1/teacher/workspaces/"

	// All is the filter for a request without the header: every workspace.
	All int64 = 0
	// Personal is the filter for the teacher's own, school-less teaching.
	Personal int64 = -1

	personalValue = "personal"
)

var (
	ErrBadHeader     = errors.New("teacherscope: malformed workspace header")
	ErrNotYourSchool = errors.New("teacherscope: not a school the user works at")
	ErrNoPersonal    = errors.New("teacherscope: user has no personal workspace")
	ErrNeedClass     = errors.New("teacherscope: a school workspace needs one of the teacher's classes")
	ErrClassNotHere  = errors.New("teacherscope: class is not the teacher's class in this workspace")
)

// Workspace is the part of a teacher's work a request may see. Filter is the value
// the teacher queries take as workspace_school: All, Personal or a school id.
type Workspace struct {
	Filter int64
	// unsortedPersonal is whether the personal workspace shows the teacher's unsorted items:
	// true unless the teacher works at exactly one school, which then has them.
	unsortedPersonal bool
}

// School reports the selected school's id, or 0 when no single school is selected.
func (ws Workspace) School() int64 {
	if ws.Filter > 0 {
		return ws.Filter
	}
	return 0
}

// ShowsUnsorted reports whether this workspace shows the teacher's unsorted class spaces and
// cohorts: those tied to no school class and not made in the personal workspace. As Edwin
// decided (15 Dec 2026), an independent teacher's are personal, a one-school teacher's belong to
// that school, and a teacher at several schools sees them everywhere until moving each one.
func (ws Workspace) ShowsUnsorted() bool {
	if ws.Filter == Personal {
		return ws.unsortedPersonal
	}
	return true
}

// MoveTo decides where an item moves to from this workspace: into one of the teacher's classes
// here (classID), or into their personal teaching (personal). It returns the item's new class
// and personal mark.
func (ws Workspace) MoveTo(ctx context.Context, q *dbgen.Queries, user identity.User, classID *int64, personal bool) (pgtype.Int8, bool, error) {
	if personal {
		ok, err := hasPersonal(ctx, q, user)
		if err != nil {
			return pgtype.Int8{}, false, err
		}
		if !ok {
			return pgtype.Int8{}, false, ErrNoPersonal
		}
		return pgtype.Int8{}, true, nil
	}
	if classID == nil || *classID == 0 {
		return pgtype.Int8{}, false, ErrNeedClass
	}
	class, err := ws.ClassFor(ctx, q, user.ID, classID)
	return class, false, err
}

// HasClass reports whether classID is the teacher's own class inside this workspace.
// The personal workspace has no school classes.
func (ws Workspace) HasClass(ctx context.Context, q *dbgen.Queries, teacherID, classID int64) (bool, error) {
	if ws.Filter == Personal {
		return false, nil
	}
	ok, err := q.TeacherClassInSchool(ctx, dbgen.TeacherClassInSchoolParams{
		ID: classID, TeacherID: teacherID, SchoolID: ws.School(),
	})
	if err != nil {
		return false, fmt.Errorf("check class in workspace: %w", err)
	}
	return ok, nil
}

// ClassFor decides which school class a new item made in this workspace belongs to.
// In a school the teacher must name one of their classes at that school; in the
// personal workspace there is none; with no workspace chosen a class is optional
// but must be the teacher's own.
func (ws Workspace) ClassFor(ctx context.Context, q *dbgen.Queries, teacherID int64, classID *int64) (pgtype.Int8, error) {
	if classID == nil || *classID == 0 {
		if ws.School() != 0 {
			return pgtype.Int8{}, ErrNeedClass
		}
		return pgtype.Int8{}, nil
	}
	ok, err := ws.HasClass(ctx, q, teacherID, *classID)
	if err != nil {
		return pgtype.Int8{}, err
	}
	if !ok {
		return pgtype.Int8{}, ErrClassNotHere
	}
	return pgtype.Int8{Int64: *classID, Valid: true}, nil
}

// Resolve reads the workspace header on r and checks it against user's own places.
func Resolve(ctx context.Context, q *dbgen.Queries, r *http.Request, user identity.User) (Workspace, error) {
	raw := strings.TrimSpace(r.Header.Get(Header))
	if raw == "" {
		return Workspace{Filter: All, unsortedPersonal: true}, nil
	}
	if strings.EqualFold(raw, personalValue) {
		ok, err := hasPersonal(ctx, q, user)
		if err != nil {
			return Workspace{}, err
		}
		if !ok {
			return Workspace{}, ErrNoPersonal
		}
		schools, err := q.TeacherSchoolWorkspaces(ctx, dbgen.TeacherSchoolWorkspacesParams{UserID: user.ID, StaffRoles: roles.Staff})
		if err != nil {
			return Workspace{}, fmt.Errorf("list school workspaces: %w", err)
		}
		return Workspace{Filter: Personal, unsortedPersonal: len(schools) != 1}, nil
	}
	school, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || school <= 0 {
		return Workspace{}, ErrBadHeader
	}
	works, err := q.TeacherWorksAtSchool(ctx, dbgen.TeacherWorksAtSchoolParams{
		UserID: user.ID, InstitutionID: school, StaffRoles: roles.Staff,
	})
	if err != nil {
		return Workspace{}, fmt.Errorf("check school workspace: %w", err)
	}
	if !works {
		return Workspace{}, ErrNotYourSchool
	}
	return Workspace{Filter: school, unsortedPersonal: true}, nil
}

// ResolveOrWrite is Resolve for handlers: on failure it writes the reply and returns false.
func ResolveOrWrite(ctx context.Context, q *dbgen.Queries, w http.ResponseWriter, r *http.Request, user identity.User) (Workspace, bool) {
	ws, err := Resolve(ctx, q, r, user)
	if err == nil {
		return ws, true
	}
	WriteError(w, err)
	return Workspace{}, false
}

// WriteError replies to an error from Resolve or ClassFor.
func WriteError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrBadHeader):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose a school or your personal workspace.")
	case errors.Is(err, ErrNotYourSchool):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "You don't work at that school.")
	case errors.Is(err, ErrNoPersonal):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "You don't have a personal teaching workspace.")
	case errors.Is(err, ErrNeedClass):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose one of your classes at this school.")
	case errors.Is(err, ErrClassNotHere):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "That class isn't one of yours in this workspace.")
	default:
		if !errors.Is(err, context.Canceled) {
			slog.Error("teacher workspace", "err", err)
		}
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
	}
}

// hasPersonal reports whether user teaches on their own: an independent teacher
// account or a tutor profile.
func hasPersonal(ctx context.Context, q *dbgen.Queries, user identity.User) (bool, error) {
	if user.Role == "teacher" {
		return true, nil
	}
	ok, err := q.TeacherHasTutorProfile(ctx, user.ID)
	if err != nil {
		return false, fmt.Errorf("check tutor profile: %w", err)
	}
	return ok, nil
}

// SchoolWorkspace is one school the teacher can work in.
type SchoolWorkspace struct {
	ID    int64    `json:"id"`
	Name  string   `json:"name"`
	Roles []string `json:"roles"`
	// Capabilities are the teaching tools the roles there carry (capabilities.go); empty for staff who don't teach.
	Capabilities []string `json:"capabilities"`
}

// Workspaces is the reply to GET Path.
type Workspaces struct {
	Schools  []SchoolWorkspace `json:"schools"`
	Personal bool              `json:"personal"`
}

// Handler serves the list of workspaces.
type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(Path, h.list)
	})
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user := identity.UserFrom(ctx)
	q := dbgen.New(h.pool)
	rows, err := q.TeacherSchoolWorkspaces(ctx, dbgen.TeacherSchoolWorkspacesParams{
		UserID: user.ID, StaffRoles: roles.Staff,
	})
	if err != nil {
		WriteError(w, fmt.Errorf("list school workspaces: %w", err))
		return
	}
	personal, err := hasPersonal(ctx, q, user)
	if err != nil {
		WriteError(w, err)
		return
	}
	if len(rows) == 0 && !personal {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Workspaces are for teachers.")
		return
	}
	out := Workspaces{Schools: make([]SchoolWorkspace, 0, len(rows)), Personal: personal}
	for _, row := range rows {
		out.Schools = append(out.Schools, SchoolWorkspace{
			ID: row.SchoolID, Name: row.SchoolName, Roles: row.Roles, Capabilities: Capabilities(row.Roles),
		})
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}
