package command

// What an admin does on the curricula page: add a curriculum (a draft until first published), add a subject to a
// framework, move a subject between categories or retire it, clone a template for a school, and publish a new version.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	maxShort       = 40
	maxFramework   = 160
	maxBoard       = 200
	maxGradeRange  = 60
	maxSubjectName = 120
	maxCloneSchool = 160
	maxVersionNote = 300
)

var (
	subjectCategories = []string{"STEM", "Languages", "Humanities", "Business", "Arts", "Health"}
	curriculumRegions = []string{"East Africa", "West Africa", "Southern Africa", "North Africa", "International", "Americas", "Europe", "Asia"}
	gradeSpan         = regexp.MustCompile(`^([PS])([1-7]) – ([PS])([1-7])$`)
	notCodeChars      = regexp.MustCompile(`[^a-z0-9]+`)
	frameworkCode     = regexp.MustCompile(`^[a-z][a-z0-9-]{0,30}$`)
)

// gradeOrder places a grade on the P1 … P7, S1 … S6 ladder.
func gradeOrder(level, n string) int {
	k, _ := strconv.Atoi(n)
	if level == "S" {
		return 7 + k
	}
	return k
}

// validLevels says whether levels is a span like "P4 – S4" that runs forward over real grades.
func validLevels(levels string) bool {
	m := gradeSpan.FindStringSubmatch(levels)
	if m == nil || (m[1] == "S" && m[2] == "7") || (m[3] == "S" && m[4] == "7") {
		return false
	}
	return gradeOrder(m[1], m[2]) <= gradeOrder(m[3], m[4])
}

// codeFor makes a framework's address code from its short name: "Common Core" is "common-core".
func codeFor(short string) string {
	return strings.Trim(notCodeChars.ReplaceAllString(strings.ToLower(short), "-"), "-")
}

func userID(r *http.Request) pgtype.Int8 {
	return pgtype.Int8{Int64: identity.UserFrom(r.Context()).ID, Valid: true}
}

// lockFramework locks a framework by its code, or says there is none.
func lockFramework(ctx context.Context, q *dbgen.Queries, code string) (dbgen.LockFrameworkRow, error) {
	f, err := q.LockFramework(ctx, code)
	if errors.Is(err, pgx.ErrNoRows) {
		return f, refused{http.StatusNotFound, "not_found", "There is no such curriculum."}
	}
	if err != nil {
		return f, fmt.Errorf("lock framework: %w", err)
	}
	return f, nil
}

// frameworkOnPage is one framework as the page lists it.
func frameworkOnPage(ctx context.Context, q *dbgen.Queries, code string) (CurriculumFramework, error) {
	page, err := curriculaOf(ctx, q)
	if err != nil {
		return CurriculumFramework{}, err
	}
	for _, f := range page.Frameworks {
		if f.Code == code {
			return f, nil
		}
	}
	return CurriculumFramework{}, fmt.Errorf("framework %s not listed", code)
}

type newCurriculum struct {
	Short      string `json:"short"`
	Name       string `json:"name"`
	Board      string `json:"board"`
	Region     string `json:"region"`
	GradeRange string `json:"grade_range"`
}

func (n *newCurriculum) check() string {
	n.Short, n.Name, n.Board = strings.TrimSpace(n.Short), strings.TrimSpace(n.Name), strings.TrimSpace(n.Board)
	n.Region, n.GradeRange = strings.TrimSpace(n.Region), strings.TrimSpace(n.GradeRange)
	if n.Name == "" {
		n.Name = n.Short
	}
	switch {
	case n.Short == "" || len(n.Short) > maxShort || !frameworkCode.MatchString(codeFor(n.Short)):
		return "Give the curriculum a short name that starts with a letter, like CBC."
	case len(n.Name) > maxFramework:
		return "The curriculum's name is too long."
	case len(n.Board) > maxBoard:
		return "The examining board's name is too long."
	case !slices.Contains(curriculumRegions, n.Region):
		return "Choose the curriculum's region."
	case len(n.GradeRange) > maxGradeRange:
		return "The grade range is too long."
	}
	return ""
}

func (h *Handler) addCurriculum(w http.ResponseWriter, r *http.Request) {
	var in newCurriculum
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the curriculum's short name, name, board, region and grades.")
		return
	}
	if problem := in.check(); problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
		return
	}
	code := codeFor(in.Short)
	var out CurriculumFramework
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		taken, err := q.FrameworkCodeTaken(r.Context(), code)
		if err != nil {
			return fmt.Errorf("code: %w", err)
		}
		if taken {
			return refused{http.StatusConflict, "exists", "There is already a " + in.Short + " curriculum."}
		}
		if _, err := q.AddCurriculumFramework(r.Context(), dbgen.AddCurriculumFrameworkParams{
			Code: code, Short: in.Short, Name: in.Name, Board: in.Board, GradeRange: in.GradeRange, Region: in.Region,
			CreatedBy: userID(r),
		}); err != nil {
			return fmt.Errorf("add: %w", err)
		}
		out, err = frameworkOnPage(r.Context(), q, code)
		return err
	})
	if err != nil {
		fail(w, "add curriculum", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"framework": out})
}

type subjectChange struct {
	Name     string `json:"name"`
	Category string `json:"category"`
	Levels   string `json:"levels"`
	Retired  bool   `json:"retired"`
}

// checkPlace says what is wrong with a subject's category and grades, if anything.
func (c *subjectChange) checkPlace() string {
	c.Category, c.Levels = strings.TrimSpace(c.Category), strings.TrimSpace(c.Levels)
	switch {
	case !slices.Contains(subjectCategories, c.Category):
		return "Choose the subject's category."
	case !validLevels(c.Levels):
		return "Choose the grades the subject covers, like S1 – S6."
	}
	return ""
}

func (h *Handler) addFrameworkSubject(w http.ResponseWriter, r *http.Request) {
	var in subjectChange
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the subject's name, category and grades.")
		return
	}
	in.Name = strings.TrimSpace(in.Name)
	problem := in.checkPlace()
	if in.Name == "" || len(in.Name) > maxSubjectName {
		problem = "Give the subject a name."
	}
	if problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
		return
	}
	var out FrameworkSubject
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		f, err := lockFramework(r.Context(), q, chi.URLParam(r, "code"))
		if err != nil {
			return err
		}
		taken, err := q.SubjectNameTaken(r.Context(), dbgen.SubjectNameTakenParams{FrameworkID: f.ID, Name: in.Name})
		if err != nil {
			return fmt.Errorf("name: %w", err)
		}
		if taken {
			return refused{http.StatusConflict, "exists", in.Name + " is already in this framework."}
		}
		id, err := q.AddFrameworkSubject(r.Context(), dbgen.AddFrameworkSubjectParams{
			FrameworkID: f.ID, Name: in.Name, Category: in.Category, Levels: in.Levels, CreatedBy: userID(r),
		})
		if err != nil {
			return fmt.Errorf("add: %w", err)
		}
		out = FrameworkSubject{ID: id, Name: in.Name, Category: in.Category, Levels: in.Levels, Topics: []string{}}
		return nil
	})
	if err != nil {
		fail(w, "add subject", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"subject": out})
}

func (h *Handler) editFrameworkSubject(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There is no such subject.")
		return
	}
	var in subjectChange
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the subject's category and grades.")
		return
	}
	if problem := in.checkPlace(); problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
		return
	}
	var out FrameworkSubject
	err = h.inTx(r.Context(), func(q *dbgen.Queries) error {
		s, err := q.LockFrameworkSubject(r.Context(), id)
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && s.Code != chi.URLParam(r, "code")) {
			return refused{http.StatusNotFound, "not_found", "There is no such subject."}
		}
		if err != nil {
			return fmt.Errorf("lock subject: %w", err)
		}
		var retired pgtype.Timestamptz
		if in.Retired {
			retired = pgTime(h.now())
		}
		if err := q.UpdateFrameworkSubject(r.Context(), dbgen.UpdateFrameworkSubjectParams{
			ID: id, Category: in.Category, Levels: in.Levels, RetiredAt: retired,
		}); err != nil {
			return fmt.Errorf("update: %w", err)
		}
		out = FrameworkSubject{ID: id, Name: s.Name, Category: in.Category, Levels: in.Levels, Topics: []string{}}
		return nil
	})
	if err != nil {
		fail(w, "edit subject", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"subject": out, "retired": in.Retired})
}

func (h *Handler) cloneTemplate(w http.ResponseWriter, r *http.Request) {
	var in struct {
		School string `json:"school"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the school's name.")
		return
	}
	school := strings.TrimSpace(in.School)
	if school == "" || len(school) > maxCloneSchool {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the school's name.")
		return
	}
	code := chi.URLParam(r, "code")
	var copyName string
	var clones int64
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		f, err := lockFramework(r.Context(), q, code)
		if err != nil {
			return err
		}
		if !f.Active {
			return refused{http.StatusConflict, "draft", "Publish " + f.Short + " before schools clone it."}
		}
		copyName = fmt.Sprintf("%s – %s (v%d)", school, f.Short, f.Version)
		if err := q.AddTemplateClone(r.Context(), dbgen.AddTemplateCloneParams{
			FrameworkID: f.ID, School: school, CopyName: copyName, Version: f.Version, ClonedBy: userID(r), CreatedAt: pgTime(h.now()),
		}); err != nil {
			return fmt.Errorf("clone: %w", err)
		}
		listed, err := frameworkOnPage(r.Context(), q, code)
		clones = listed.Clones
		return err
	})
	if err != nil {
		fail(w, "clone template", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"copy_name": copyName, "clones": clones})
}

func (h *Handler) publishFramework(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Note string `json:"note"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say what changed in this version.")
		return
	}
	note := strings.TrimSpace(in.Note)
	if note == "" || len(note) > maxVersionNote {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say what changed in this version.")
		return
	}
	var version int32
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		f, err := lockFramework(r.Context(), q, chi.URLParam(r, "code"))
		if err != nil {
			return err
		}
		// A draft's first publication is its current version; after that each publication is the next one.
		version = f.Version
		if f.Active {
			version++
		}
		by, err := q.UserFullName(r.Context(), identity.UserFrom(r.Context()).ID)
		if err != nil {
			return fmt.Errorf("publisher: %w", err)
		}
		if err := q.PublishFramework(r.Context(), dbgen.PublishFrameworkParams{ID: f.ID, Version: version}); err != nil {
			return fmt.Errorf("publish: %w", err)
		}
		today := h.now().In(eat)
		if err := q.AddFrameworkVersion(r.Context(), dbgen.AddFrameworkVersionParams{
			FrameworkID: f.ID, Version: version, PublishedBy: by, Note: note,
			PublishedOn: pgtype.Date{Time: time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, time.UTC), Valid: true},
		}); err != nil {
			return fmt.Errorf("version: %w", err)
		}
		return nil
	})
	if err != nil {
		fail(w, "publish curriculum", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"version": version, "active": true})
}
