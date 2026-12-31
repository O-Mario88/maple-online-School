package curriculum

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// errBadSetup is a set-up that doesn't come from the curriculum; its message is the 400's.
type errBadSetup struct{ msg string }

func (e errBadSetup) Error() string { return e.msg }

// Setup is what an account chose on /get-started: where it lives, its time zone, a published curriculum, a class in
// it and the subjects (offered in that class) it wants to focus on. Where it lives and the curriculum are separate
// choices kept in separate places: a learner in Canada may study Uganda's curriculum, and saving the curriculum never
// moves them (docs/global-curriculum.md, step G2).
type Setup struct {
	// HomeCountry is where the account lives, one of SetupPage.HomeCountries; left out, it stays as it was.
	HomeCountry string `json:"home_country,omitempty"`
	// TimeZone is the IANA zone the account's times are shown in; left out, it stays as it was.
	TimeZone string `json:"time_zone,omitempty"`
	// Country is the curriculum's country, which the server works out from the curriculum ('' for one that belongs to
	// no single country); what a client sends is ignored.
	Country      string  `json:"country"`
	TrackID      int64   `json:"track_id"`
	ClassLevelID int64   `json:"class_level_id"`
	SubjectIDs   []int64 `json:"subject_ids"`
}

// SetupCountry is a country Maple has a curriculum for.
type SetupCountry struct {
	Code string `json:"code"`
	Name string `json:"name"`
}

// homeCountries are the countries a learner may say they live in, in the order sign-up lists them: wherever they
// live, they may study any curriculum Maple has.
var homeCountries = []SetupCountry{
	{"UG", "Uganda"}, {"KE", "Kenya"}, {"TZ", "Tanzania"}, {"RW", "Rwanda"}, {"BI", "Burundi"}, {"SS", "South Sudan"},
	{"CD", "DR Congo"}, {"ET", "Ethiopia"}, {"NG", "Nigeria"}, {"GH", "Ghana"}, {"ZA", "South Africa"}, {"ZM", "Zambia"},
	{"MW", "Malawi"}, {"AE", "United Arab Emirates"}, {"GB", "United Kingdom"}, {"US", "United States"}, {"CA", "Canada"},
}

// SetupOffering is the electives a learner's school offers in a class it has set up (phase 6a).
type SetupOffering struct {
	ClassLevelID int64   `json:"class_level_id"`
	SubjectIDs   []int64 `json:"subject_ids"`
}

// SetupSchool is where a school's learner begins: the class their school has put them in, or its curriculum alone while
// they are in none.
type SetupSchool struct {
	School       string `json:"school"`
	TrackID      int64  `json:"track_id"`
	ClassLevelID *int64 `json:"class_level_id"`
	ClassName    string `json:"class_name"`
}

// SetupPage is GET /api/v1/curriculum/setup/: the account's role, its set-up (null until saved), the countries it
// can choose from and, for a learner at a school, the electives the school offers in each class it has set up and
// the codes of the alternatives it has arranged for them (phase 6b). The curricula, classes and subjects come from
// /programmes/{country}/.
type SetupPage struct {
	Role                 string          `json:"role"`
	Setup                *Setup          `json:"setup"`
	Countries            []SetupCountry  `json:"countries"`
	HomeCountries        []SetupCountry  `json:"home_countries"`
	SchoolOfferings      []SetupOffering `json:"school_offerings"`
	SchoolClass          *SetupSchool    `json:"school_class"`
	ArrangedAlternatives []string        `json:"arranged_alternatives"`
}

// SetupHandler serves an account's set-up. Saving checks every choice against the curriculum.
type SetupHandler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
}

func NewSetupHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *SetupHandler {
	return &SetupHandler{pool: pool, requireUser: requireUser}
}

func (h *SetupHandler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get("/api/v1/curriculum/setup/", h.get)
		r.Put("/api/v1/curriculum/setup/", h.put)
		newAlignmentHandler(h.pool).mount(r)
		newOfferingsHandler(h.pool).mount(r)
		newSeniorPathwaysHandler(h.pool).mount(r)
		newAccommodationsHandler(h.pool).mount(r)
		newSchemesHandler(h.pool).mount(r)
		newCoverageHandler(h.pool).mount(r)
		newContentHandler(h.pool).mount(r)
	})
}

func (h *SetupHandler) get(w http.ResponseWriter, r *http.Request) {
	page, err := h.page(r.Context(), identity.UserFrom(r.Context()))
	if err != nil {
		serverError(w, "read set-up", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *SetupHandler) put(w http.ResponseWriter, r *http.Request) {
	var in Setup
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send track_id, class_level_id and subject_ids.")
		return
	}
	user := identity.UserFrom(r.Context())
	err := h.save(r.Context(), user.ID, user.Role == learnerRole, in)
	var bad errBadSetup
	if errors.As(err, &bad) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", bad.msg)
		return
	}
	if err != nil {
		serverError(w, "save set-up", err)
		return
	}
	h.get(w, r)
}

func (h *SetupHandler) page(ctx context.Context, user identity.User) (SetupPage, error) {
	q := dbgen.New(h.pool)
	rows, err := q.ProgrammeCountries(ctx)
	if err != nil {
		return SetupPage{}, fmt.Errorf("countries: %w", err)
	}
	page := SetupPage{Role: user.Role, Countries: make([]SetupCountry, 0, len(rows)), HomeCountries: slices.Clone(homeCountries)}
	for _, c := range rows {
		page.Countries = append(page.Countries, SetupCountry{Code: c.Code, Name: c.Name})
	}
	offerings, err := q.LearnerSchoolOfferings(ctx, user.ID)
	if err != nil {
		return SetupPage{}, fmt.Errorf("school offerings: %w", err)
	}
	page.SchoolOfferings = make([]SetupOffering, 0, len(offerings))
	for _, o := range offerings {
		page.SchoolOfferings = append(page.SchoolOfferings, SetupOffering{ClassLevelID: o.ClassLevelID, SubjectIDs: o.SubjectIds})
	}
	at, err := q.LearnerSchoolClass(ctx, user.ID)
	if err == nil {
		page.SchoolClass = &SetupSchool{School: at.School, TrackID: at.TrackID, ClassName: at.ClassName}
		if at.ClassLevelID != 0 {
			page.SchoolClass.ClassLevelID = &at.ClassLevelID
		}
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return SetupPage{}, fmt.Errorf("the learner's school class: %w", err)
	}
	arranged, err := q.LearnerArrangedAlternatives(ctx, user.ID)
	if err != nil {
		return SetupPage{}, fmt.Errorf("arranged alternatives: %w", err)
	}
	page.ArrangedAlternatives = append([]string{}, arranged...)
	s, err := q.AccountSetup(ctx, user.ID)
	if errors.Is(err, pgx.ErrNoRows) {
		return page, nil
	}
	if err != nil {
		return SetupPage{}, fmt.Errorf("account setup: %w", err)
	}
	page.Setup = &Setup{HomeCountry: s.HomeCountry, TimeZone: s.TimeZone, Country: s.Country, TrackID: s.TrackID, ClassLevelID: s.ClassLevelID, SubjectIDs: s.SubjectIds}
	return page, nil
}

// learnerRole is the role whose subjects follow the class's subject rules; teachers and parents choose any.
const learnerRole = "student"

// save checks where the account lives and its time zone, that the class belongs to a published curriculum and the
// subjects to the class (and, for a learner, that they make a combination the class allows), then replaces the
// account's set-up.
func (h *SetupHandler) save(ctx context.Context, account int64, learner bool, in Setup) error {
	home, zone, err := residenceOf(in)
	if err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		country, err := q.PublishedClassCountry(ctx, dbgen.PublishedClassCountryParams{TrackID: in.TrackID, ClassLevelID: in.ClassLevelID})
		if errors.Is(err, pgx.ErrNoRows) {
			return errBadSetup{"Choose a class from a curriculum Maple offers."}
		}
		if err != nil {
			return fmt.Errorf("check class: %w", err)
		}
		in.Country = country
		offered, err := q.OfferedSubjectIDs(ctx, in.ClassLevelID)
		if err != nil {
			return fmt.Errorf("offered subjects: %w", err)
		}
		subjects := slices.Compact(slices.Sorted(slices.Values(in.SubjectIDs)))
		for _, id := range subjects {
			if !slices.Contains(offered, id) {
				return errBadSetup{"Choose subjects that class offers."}
			}
		}
		if learner {
			if err := checkLearnerCombination(ctx, q, account, in, subjects); err != nil {
				return err
			}
		}
		if err := q.SaveAccountSetup(ctx, dbgen.SaveAccountSetupParams{AccountID: account, TrackID: in.TrackID, ClassLevelID: in.ClassLevelID}); err != nil {
			return fmt.Errorf("save setup: %w", err)
		}
		if err := q.SaveResidence(ctx, dbgen.SaveResidenceParams{AccountID: account, Country: home, TimeZone: zone}); err != nil {
			return fmt.Errorf("save residence: %w", err)
		}
		if err := q.WaitForHomeCurriculum(ctx, account); err != nil {
			return fmt.Errorf("wait for the home curriculum: %w", err)
		}
		if err := q.ClearAccountSetupSubjects(ctx, account); err != nil {
			return fmt.Errorf("clear subjects: %w", err)
		}
		if err := q.AddAccountSetupSubjects(ctx, dbgen.AddAccountSetupSubjectsParams{AccountID: account, SubjectIds: subjects}); err != nil {
			return fmt.Errorf("add subjects: %w", err)
		}
		return nil
	})
}

// checkLearnerCombination applies the class's subject rules (combination.go) to a learner's chosen subjects, with
// the alternatives their school has arranged for them (accommodations.go), then holds their electives to those
// their school offers in the class (offerings_rules.go).
func checkLearnerCombination(ctx context.Context, q *dbgen.Queries, account int64, in Setup, subjects []int64) error {
	rows, err := q.ProgrammeRows(ctx, in.Country)
	if err != nil {
		return fmt.Errorf("programme rows: %w", err)
	}
	var className string
	var offered []ClassSubject
	for _, r := range rows {
		if r.TrackID != in.TrackID || r.ClassID != in.ClassLevelID || r.SubjectID == 0 {
			continue
		}
		className = r.ClassName
		offered = append(offered, ClassSubject{ID: r.SubjectID, Code: r.SubjectCode, Name: r.SubjectName, Compulsory: r.Compulsory})
	}
	ruleRows, err := q.ProgrammeRules(ctx, in.Country)
	if err != nil {
		return fmt.Errorf("programme rules: %w", err)
	}
	payloads := make([]json.RawMessage, 0, len(ruleRows))
	for _, r := range ruleRows {
		if r.TrackID == in.TrackID {
			payloads = append(payloads, json.RawMessage(r.RulePayload))
		}
	}
	arranged, err := q.LearnerArrangedAlternatives(ctx, account)
	if err != nil {
		return fmt.Errorf("arranged alternatives: %w", err)
	}
	rules := withArranged(ClassRulesFor(className, payloads), arranged)
	if err := CheckLearnerSubjects(className, offered, rules, subjects); err != nil {
		return err
	}
	schools, err := q.LearnerSchoolOfferings(ctx, account)
	if err != nil {
		return fmt.Errorf("school offerings: %w", err)
	}
	var schoolOffered []int64
	if i := slices.IndexFunc(schools, func(o dbgen.LearnerSchoolOfferingsRow) bool { return o.ClassLevelID == in.ClassLevelID }); i >= 0 {
		schoolOffered = append([]int64{}, schools[i].SubjectIds...)
	}
	return CheckSchoolElectives(className, offered, rules, schoolOffered, subjects)
}

// residenceOf checks where the account says it lives and its time zone, each optional: a country from the list, a
// time zone Go's zone database knows.
func residenceOf(in Setup) (home, zone pgtype.Text, err error) {
	if in.HomeCountry != "" {
		if !slices.ContainsFunc(homeCountries, func(c SetupCountry) bool { return c.Code == in.HomeCountry }) {
			return home, zone, errBadSetup{"Choose the country you live in from the list."}
		}
		home = pgtype.Text{String: in.HomeCountry, Valid: true}
	}
	if in.TimeZone != "" {
		if _, err := time.LoadLocation(in.TimeZone); err != nil || !strings.Contains(in.TimeZone, "/") {
			return home, zone, errBadSetup{"Choose a time zone such as Africa/Kampala."}
		}
		zone = pgtype.Text{String: in.TimeZone, Valid: true}
	}
	return home, zone, nil
}
