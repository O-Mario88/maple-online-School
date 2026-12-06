package curriculum

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// School subject offerings (docs/curriculum-cbc.md phase 6a; specification §9). A school's leaders choose which of
// each class's electives the school teaches; its learners then choose among those. Rules: offerings_rules.go.

// OfferingSubject is one subject of a class on a school's offerings page.
type OfferingSubject struct {
	ID      int64  `json:"id"`
	Code    string `json:"code"`
	Name    string `json:"name"`
	Group   string `json:"group"`
	Offered bool   `json:"offered"`
}

// OfferingClass is a class with electives: its compulsory subjects and which electives the school offers. Until the
// school sets it up (set is false) it offers every elective.
type OfferingClass struct {
	ClassLevelID int64             `json:"class_level_id"`
	ClassName    string            `json:"class_name"`
	LevelName    string            `json:"level_name"`
	Set          bool              `json:"set"`
	UpdatedBy    string            `json:"updated_by"`
	UpdatedAt    *time.Time        `json:"updated_at"`
	MinElectives *int              `json:"min_electives"`
	MaxElectives *int              `json:"max_electives"`
	Compulsory   []OfferingSubject `json:"compulsory"`
	Electives    []OfferingSubject `json:"electives"`
}

// SchoolOfferings is GET /api/v1/curriculum/schools/{school}/offerings/.
type SchoolOfferings struct {
	SchoolID   int64           `json:"school_id"`
	SchoolName string          `json:"school_name"`
	Classes    []OfferingClass `json:"classes"`
}

// OfferingInput is the electives a school offers in one class.
type OfferingInput struct {
	SubjectIDs []int64 `json:"subject_ids"`
}

var (
	errNoSchool   = errors.New("no such school")
	errNotLeader  = errors.New("not a leader of the school")
	errNoOffering = errors.New("no such class with electives")
)

type offeringsHandler struct{ pool *pgxpool.Pool }

func newOfferingsHandler(pool *pgxpool.Pool) *offeringsHandler { return &offeringsHandler{pool: pool} }

func (h *offeringsHandler) mount(r chi.Router) {
	r.Get("/api/v1/curriculum/schools/{school}/offerings/", h.get)
	r.Put("/api/v1/curriculum/schools/{school}/offerings/{class}/", h.put)
}

func (h *offeringsHandler) get(w http.ResponseWriter, r *http.Request) {
	school, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such school.")
		return
	}
	page, err := h.page(r.Context(), dbgen.New(h.pool), identity.UserFrom(r.Context()).ID, school)
	if err != nil {
		writeOfferingError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *offeringsHandler) put(w http.ResponseWriter, r *http.Request) {
	school, err1 := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	class, err2 := strconv.ParseInt(chi.URLParam(r, "class"), 10, 64)
	if err1 != nil || err2 != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such class.")
		return
	}
	var in OfferingInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send subject_ids.")
		return
	}
	user := identity.UserFrom(r.Context()).ID
	var page SchoolOfferings
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if err := h.save(r.Context(), q, user, school, class, in.SubjectIDs); err != nil {
			return err
		}
		var err error
		page, err = h.page(r.Context(), q, user, school)
		return err
	})
	if err != nil {
		writeOfferingError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func writeOfferingError(w http.ResponseWriter, err error) {
	var bad errBadSetup
	switch {
	case errors.As(err, &bad):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", bad.msg)
	case errors.Is(err, errNoSchool):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such school.")
	case errors.Is(err, errNotLeader):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only the school's leaders choose the subjects it offers.")
	case errors.Is(err, errNoOffering):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That class has no electives in your school's curriculum.")
	default:
		serverError(w, "school offerings", err)
	}
}

// curriculumClass is one class of a country's curriculum with its subjects and the rules that apply to it.
type curriculumClass struct {
	ClassID   int64
	ClassName string
	LevelName string
	Subjects  []ClassSubject
	Rules     ClassRules
	Groups    map[string]string
}

// countryClasses reads a country's classes, each with its subjects and its track's rules.
func countryClasses(ctx context.Context, q *dbgen.Queries, country string) ([]curriculumClass, error) {
	rows, err := q.ProgrammeRows(ctx, country)
	if err != nil {
		return nil, fmt.Errorf("programme rows: %w", err)
	}
	ruleRows, err := q.ProgrammeRules(ctx, country)
	if err != nil {
		return nil, fmt.Errorf("programme rules: %w", err)
	}
	payloads := map[int64][]json.RawMessage{}
	for _, r := range ruleRows {
		payloads[r.TrackID] = append(payloads[r.TrackID], json.RawMessage(r.RulePayload))
	}
	var out []curriculumClass
	tracks := map[int64]int64{}
	for _, r := range rows {
		if len(out) == 0 || out[len(out)-1].ClassID != r.ClassID {
			out = append(out, curriculumClass{ClassID: r.ClassID, ClassName: r.ClassName, LevelName: r.LevelName})
			tracks[r.ClassID] = r.TrackID
		}
		if r.SubjectID != 0 {
			c := &out[len(out)-1]
			c.Subjects = append(c.Subjects, ClassSubject{ID: r.SubjectID, Code: r.SubjectCode, Name: r.SubjectName, Compulsory: r.Compulsory})
		}
	}
	for i := range out {
		p := payloads[tracks[out[i].ClassID]]
		out[i].Rules = ClassRulesFor(out[i].ClassName, p)
		out[i].Groups = electiveGroups(out[i].ClassName, p)
	}
	return out, nil
}

// schoolClasses are the classes with electives at the levels a school teaches.
func schoolClasses(ctx context.Context, q *dbgen.Queries, school dbgen.OfferingSchoolRow) ([]curriculumClass, error) {
	all, err := countryClasses(ctx, q, school.CountryCode)
	if err != nil {
		return nil, err
	}
	var out []curriculumClass
	for _, c := range all {
		if teachesLevel(school.SchoolLevel, c.LevelName) && len(classElectives(c.Subjects, c.Rules)) > 0 {
			out = append(out, c)
		}
	}
	return out, nil
}

func (h *offeringsHandler) school(ctx context.Context, q *dbgen.Queries, user, id int64) (dbgen.OfferingSchoolRow, error) {
	s, err := q.OfferingSchool(ctx, dbgen.OfferingSchoolParams{UserID: user, LeaderRoles: roles.Leaders, School: id})
	if errors.Is(err, pgx.ErrNoRows) {
		return s, errNoSchool
	}
	if err != nil {
		return s, fmt.Errorf("school: %w", err)
	}
	if !s.Leads {
		return s, errNotLeader
	}
	return s, nil
}

func (h *offeringsHandler) page(ctx context.Context, q *dbgen.Queries, user, id int64) (SchoolOfferings, error) {
	school, err := h.school(ctx, q, user, id)
	if err != nil {
		return SchoolOfferings{}, err
	}
	classes, err := schoolClasses(ctx, q, school)
	if err != nil {
		return SchoolOfferings{}, err
	}
	set, err := q.SchoolOfferingClasses(ctx, id)
	if err != nil {
		return SchoolOfferings{}, fmt.Errorf("offering classes: %w", err)
	}
	subjects, err := q.SchoolOfferedSubjects(ctx, id)
	if err != nil {
		return SchoolOfferings{}, fmt.Errorf("offered subjects: %w", err)
	}
	page := SchoolOfferings{SchoolID: school.ID, SchoolName: school.Name, Classes: make([]OfferingClass, 0, len(classes))}
	for _, c := range classes {
		page.Classes = append(page.Classes, toOfferingClass(c, set, subjects))
	}
	return page, nil
}

func toOfferingClass(c curriculumClass, set []dbgen.SchoolOfferingClassesRow, subjects []dbgen.SchoolOfferedSubjectsRow) OfferingClass {
	out := OfferingClass{ClassLevelID: c.ClassID, ClassName: c.ClassName, LevelName: c.LevelName,
		Compulsory: []OfferingSubject{}, Electives: []OfferingSubject{}}
	if i := slices.IndexFunc(set, func(s dbgen.SchoolOfferingClassesRow) bool { return s.ClassLevelID == c.ClassID }); i >= 0 {
		out.Set, out.UpdatedBy = true, set[i].UpdatedByName
		if set[i].UpdatedAt.Valid {
			t := set[i].UpdatedAt.Time
			out.UpdatedAt = &t
		}
	}
	if c.Rules.Checked {
		lo, hi := c.Rules.MinElectives, c.Rules.MaxElectives
		out.MinElectives, out.MaxElectives = &lo, &hi
	}
	for _, s := range c.Subjects {
		if s.Compulsory {
			out.Compulsory = append(out.Compulsory, OfferingSubject{ID: s.ID, Code: s.Code, Name: s.Name, Offered: true})
		}
	}
	for _, s := range classElectives(c.Subjects, c.Rules) {
		offered := !out.Set || slices.ContainsFunc(subjects, func(o dbgen.SchoolOfferedSubjectsRow) bool {
			return o.ClassLevelID == c.ClassID && o.SubjectID == s.ID
		})
		out.Electives = append(out.Electives, OfferingSubject{ID: s.ID, Code: s.Code, Name: s.Name, Group: c.Groups[s.Code], Offered: offered})
	}
	return out
}

func (h *offeringsHandler) save(ctx context.Context, q *dbgen.Queries, user, id, class int64, ids []int64) error {
	school, err := h.school(ctx, q, user, id)
	if err != nil {
		return err
	}
	classes, err := schoolClasses(ctx, q, school)
	if err != nil {
		return err
	}
	i := slices.IndexFunc(classes, func(c curriculumClass) bool { return c.ClassID == class })
	if i < 0 {
		return errNoOffering
	}
	ids = slices.Compact(slices.Sorted(slices.Values(ids)))
	c := classes[i]
	if err := CheckSchoolOffering(c.ClassName, c.Subjects, c.Rules, ids); err != nil {
		return err
	}
	if err := q.SaveSchoolOfferingClass(ctx, dbgen.SaveSchoolOfferingClassParams{InstitutionID: id, ClassLevelID: class, UpdatedBy: pgtype.Int8{Int64: user, Valid: true}}); err != nil {
		return fmt.Errorf("save offering class: %w", err)
	}
	if err := q.ClearSchoolOfferedSubjects(ctx, dbgen.ClearSchoolOfferedSubjectsParams{InstitutionID: id, ClassLevelID: class}); err != nil {
		return fmt.Errorf("clear offered subjects: %w", err)
	}
	if err := q.AddSchoolOfferedSubjects(ctx, dbgen.AddSchoolOfferedSubjectsParams{InstitutionID: id, ClassLevelID: class, SubjectIds: ids}); err != nil {
		return fmt.Errorf("add offered subjects: %w", err)
	}
	return nil
}
