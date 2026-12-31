package curriculum

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// School accommodations (docs/curriculum-cbc.md phase 6b; framework pp. 11, 15). A school arranges an alternative
// such as General Science for a learner with special educational needs. Only its headteacher, deputy and director
// of studies (roles.Accommodations) see who it is arranged for; the learner's set-up learns only the codes.

// AccommodationAlternative is a subject a school arranges per learner, what it is taken in place of and where.
type AccommodationAlternative struct {
	SubjectID int64    `json:"subject_id"`
	Code      string   `json:"code"`
	Name      string   `json:"name"`
	Replaces  []string `json:"replaces"`
	Classes   []string `json:"classes"`
}

// AccommodationLearner is one of the school's active learners.
type AccommodationLearner struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// Accommodation is an alternative arranged for a learner; withdrawn_at is set once it is withdrawn.
type Accommodation struct {
	ID          int64      `json:"id"`
	LearnerID   int64      `json:"learner_id"`
	LearnerName string     `json:"learner_name"`
	SubjectID   int64      `json:"subject_id"`
	SubjectCode string     `json:"subject_code"`
	SubjectName string     `json:"subject_name"`
	Note        string     `json:"note"`
	ArrangedBy  string     `json:"arranged_by"`
	ArrangedAt  time.Time  `json:"arranged_at"`
	WithdrawnBy string     `json:"withdrawn_by"`
	WithdrawnAt *time.Time `json:"withdrawn_at"`
}

// SchoolAccommodations is GET /api/v1/curriculum/schools/{school}/accommodations/.
type SchoolAccommodations struct {
	SchoolID       int64                      `json:"school_id"`
	SchoolName     string                     `json:"school_name"`
	Alternatives   []AccommodationAlternative `json:"alternatives"`
	Learners       []AccommodationLearner     `json:"learners"`
	Accommodations []Accommodation            `json:"accommodations"`
}

// AccommodationInput arranges an alternative for a learner, with what the school agreed.
type AccommodationInput struct {
	LearnerID int64  `json:"learner_id"`
	SubjectID int64  `json:"subject_id"`
	Note      string `json:"note"`
}

// maxAccommodationNote is the longest note a school keeps with an arrangement.
const maxAccommodationNote = 500

var (
	errNotDecider      = errors.New("may not see the school's arrangements")
	errNoAccommodation = errors.New("no such arrangement")
)

type accommodationsHandler struct{ pool *pgxpool.Pool }

func newAccommodationsHandler(pool *pgxpool.Pool) *accommodationsHandler {
	return &accommodationsHandler{pool: pool}
}

func (h *accommodationsHandler) mount(r chi.Router) {
	r.Get("/api/v1/curriculum/schools/{school}/accommodations/", h.get)
	r.Post("/api/v1/curriculum/schools/{school}/accommodations/", h.arrange)
	r.Post("/api/v1/curriculum/schools/{school}/accommodations/{id}/withdraw/", h.withdraw)
}

func (h *accommodationsHandler) get(w http.ResponseWriter, r *http.Request) {
	school, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such school.")
		return
	}
	page, err := h.page(r.Context(), dbgen.New(h.pool), identity.UserFrom(r.Context()).ID, school)
	if err != nil {
		writeAccommodationError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *accommodationsHandler) arrange(w http.ResponseWriter, r *http.Request) {
	school, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such school.")
		return
	}
	var in AccommodationInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send learner_id, subject_id and note.")
		return
	}
	user := identity.UserFrom(r.Context()).ID
	h.write(w, r, http.StatusCreated, school, func(q *dbgen.Queries, page SchoolAccommodations) error {
		return arrangeAccommodation(r.Context(), q, user, page, in)
	})
}

func (h *accommodationsHandler) withdraw(w http.ResponseWriter, r *http.Request) {
	school, err1 := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	id, err2 := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err1 != nil || err2 != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such arrangement.")
		return
	}
	user := identity.UserFrom(r.Context()).ID
	h.write(w, r, http.StatusOK, school, func(q *dbgen.Queries, _ SchoolAccommodations) error {
		return withdrawAccommodation(r.Context(), q, user, school, id)
	})
}

// write checks the caller may decide for the school, applies change and answers with the page as it now stands.
func (h *accommodationsHandler) write(w http.ResponseWriter, r *http.Request, status int, school int64,
	change func(*dbgen.Queries, SchoolAccommodations) error) {
	user := identity.UserFrom(r.Context()).ID
	var page SchoolAccommodations
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		before, err := h.page(r.Context(), q, user, school)
		if err != nil {
			return err
		}
		if err := change(q, before); err != nil {
			return err
		}
		page, err = h.page(r.Context(), q, user, school)
		return err
	})
	if err != nil {
		writeAccommodationError(w, err)
		return
	}
	httpx.WriteJSON(w, status, page)
}

func writeAccommodationError(w http.ResponseWriter, err error) {
	var bad errBadSetup
	switch {
	case errors.As(err, &bad):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", bad.msg)
	case errors.Is(err, errNoSchool):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such school.")
	case errors.Is(err, errNotDecider):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only the headteacher, deputy and director of studies see who alternatives are arranged for.")
	case errors.Is(err, errNoAccommodation):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such arrangement.")
	default:
		serverError(w, "school accommodations", err)
	}
}

func (h *accommodationsHandler) page(ctx context.Context, q *dbgen.Queries, user, id int64) (SchoolAccommodations, error) {
	school, err := q.OfferingSchool(ctx, dbgen.OfferingSchoolParams{UserID: user, LeaderRoles: roles.Accommodations, School: id})
	if errors.Is(err, pgx.ErrNoRows) {
		return SchoolAccommodations{}, errNoSchool
	}
	if err != nil {
		return SchoolAccommodations{}, fmt.Errorf("school: %w", err)
	}
	if !school.Leads {
		return SchoolAccommodations{}, errNotDecider
	}
	classes, err := countryClasses(ctx, q, school.CountryCode)
	if err != nil {
		return SchoolAccommodations{}, err
	}
	learners, err := q.SchoolLearners(ctx, id)
	if err != nil {
		return SchoolAccommodations{}, fmt.Errorf("learners: %w", err)
	}
	rows, err := q.SchoolAccommodations(ctx, id)
	if err != nil {
		return SchoolAccommodations{}, fmt.Errorf("accommodations: %w", err)
	}
	page := SchoolAccommodations{SchoolID: school.ID, SchoolName: school.Name,
		Alternatives:   arrangedAlternatives(classes, school.SchoolLevel),
		Learners:       make([]AccommodationLearner, 0, len(learners)),
		Accommodations: make([]Accommodation, 0, len(rows))}
	for _, l := range learners {
		page.Learners = append(page.Learners, AccommodationLearner{ID: l.ID, Name: l.Name})
	}
	for _, a := range rows {
		page.Accommodations = append(page.Accommodations, toAccommodation(a))
	}
	return page, nil
}

// arrangedAlternatives are the alternatives needing arrangement in the classes at the levels a school teaches.
func arrangedAlternatives(classes []curriculumClass, schoolLevel string) []AccommodationAlternative {
	out := []AccommodationAlternative{}
	for _, c := range classes {
		if !teachesLevel(schoolLevel, c.LevelName) {
			continue
		}
		byCode := map[string]ClassSubject{}
		for _, s := range c.Subjects {
			byCode[s.Code] = s
		}
		for _, alt := range c.Rules.Alternatives {
			s, ok := byCode[alt.Subject]
			if !alt.NeedsApproval || !ok {
				continue
			}
			i := slices.IndexFunc(out, func(a AccommodationAlternative) bool { return a.Code == s.Code })
			if i < 0 {
				out = append(out, AccommodationAlternative{SubjectID: s.ID, Code: s.Code, Name: s.Name, Replaces: namesOf(byCode, alt.Replaces), Classes: []string{}})
				i = len(out) - 1
			}
			out[i].Classes = append(out[i].Classes, c.ClassName)
		}
	}
	slices.SortFunc(out, func(a, b AccommodationAlternative) int { return strings.Compare(a.Name, b.Name) })
	return out
}

func toAccommodation(a dbgen.SchoolAccommodationsRow) Accommodation {
	out := Accommodation{ID: a.ID, LearnerID: a.LearnerID, LearnerName: a.LearnerName, SubjectID: a.SubjectID,
		SubjectCode: a.SubjectCode, SubjectName: a.SubjectName, Note: a.Note, ArrangedBy: a.ArrangedByName,
		ArrangedAt: a.ArrangedAt.Time, WithdrawnBy: a.WithdrawnByName}
	if a.WithdrawnAt.Valid {
		t := a.WithdrawnAt.Time
		out.WithdrawnAt = &t
	}
	return out
}

func arrangeAccommodation(ctx context.Context, q *dbgen.Queries, user int64, page SchoolAccommodations, in AccommodationInput) error {
	note := strings.TrimSpace(in.Note)
	if utf8.RuneCountInString(note) > maxAccommodationNote {
		return errBadSetup{fmt.Sprintf("Keep the note to %d characters.", maxAccommodationNote)}
	}
	i := slices.IndexFunc(page.Alternatives, func(a AccommodationAlternative) bool { return a.SubjectID == in.SubjectID })
	if i < 0 {
		names := make([]string, 0, len(page.Alternatives))
		for _, a := range page.Alternatives {
			names = append(names, a.Name)
		}
		if len(names) == 0 {
			return errBadSetup{"Your school's curriculum has no alternative to arrange."}
		}
		return errBadSetup{fmt.Sprintf("Choose %s.", joinList(names, "or"))}
	}
	alt := page.Alternatives[i]
	learner, err := q.IsSchoolLearner(ctx, dbgen.IsSchoolLearnerParams{InstitutionID: page.SchoolID, UserID: in.LearnerID})
	if err != nil {
		return fmt.Errorf("check learner: %w", err)
	}
	if !learner {
		return errBadSetup{"Choose a learner at your school."}
	}
	already := errBadSetup{fmt.Sprintf("%s is already arranged for this learner.", alt.Name)}
	current, err := q.HasCurrentAccommodation(ctx, dbgen.HasCurrentAccommodationParams{InstitutionID: page.SchoolID, LearnerID: in.LearnerID, SubjectID: alt.SubjectID})
	if err != nil {
		return fmt.Errorf("check current: %w", err)
	}
	if current {
		return already
	}
	err = q.ArrangeAccommodation(ctx, dbgen.ArrangeAccommodationParams{InstitutionID: page.SchoolID, LearnerID: in.LearnerID,
		SubjectID: alt.SubjectID, Note: note, ArrangedBy: pgtype.Int8{Int64: user, Valid: true}})
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return already
	}
	if err != nil {
		return fmt.Errorf("arrange: %w", err)
	}
	return tellArranged(ctx, q, in.LearnerID, alt)
}

// tellArranged tells the learner, and nobody else, that a subject is arranged for them, and opens the page where they
// take it. It never says why: the note stays with the school's leaders.
func tellArranged(ctx context.Context, q *dbgen.Queries, learner int64, alt AccommodationAlternative) error {
	return inbox.Notify(ctx, q, learner, inbox.Note{Kind: "school", Title: "Your school arranged " + alt.Name + " for you",
		Body: "Open your subjects to choose it. They stay as they are until you save.", Link: "/get-started"})
}

func withdrawAccommodation(ctx context.Context, q *dbgen.Queries, user, school, id int64) error {
	a, err := q.SchoolAccommodation(ctx, dbgen.SchoolAccommodationParams{ID: id, InstitutionID: school})
	if errors.Is(err, pgx.ErrNoRows) {
		return errNoAccommodation
	}
	if err != nil {
		return fmt.Errorf("arrangement: %w", err)
	}
	if a.WithdrawnAt.Valid {
		return errBadSetup{"That arrangement was already withdrawn."}
	}
	if err := q.WithdrawAccommodation(ctx, dbgen.WithdrawAccommodationParams{ID: id, WithdrawnBy: pgtype.Int8{Int64: user, Valid: true}}); err != nil {
		return fmt.Errorf("withdraw: %w", err)
	}
	return nil
}

// withArranged lets a learner take the alternatives arranged for them (codes) without further approval.
func withArranged(rules ClassRules, codes []string) ClassRules {
	alts := make([]Alternative, len(rules.Alternatives))
	for i, a := range rules.Alternatives {
		alts[i] = Alternative{Subject: a.Subject, Replaces: a.Replaces, NeedsApproval: a.NeedsApproval && !slices.Contains(codes, a.Subject)}
	}
	out := rules
	out.Alternatives = alts
	return out
}
