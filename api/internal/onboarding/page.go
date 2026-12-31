package onboarding

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolprofile"
)

// planFeatures is how many of a plan's features its onboarding card lists.
const planFeatures = 5

// Page is the wizard as the signed-in person sees it.
type Page struct {
	// School is the school being set up; nil until step one creates it.
	School *School `json:"school"`
	// CanCreate is true when the person has no school yet and may found one from step one.
	CanCreate  bool         `json:"can_create"`
	Steps      Steps        `json:"steps"`
	Profile    Profile      `json:"profile"`
	Options    Options      `json:"options"`
	Curricula  []Curriculum `json:"curricula"`
	Curriculum *string      `json:"curriculum"`
	Plans      []Plan       `json:"plans"`
	Plan       *string      `json:"plan"`
	Imported   Imported     `json:"imported"`
	// ClassColumns are the Classes template's headings; the roster import has the students' and teachers'.
	ClassColumns []string `json:"class_columns"`
	// Detail says what a step's answer means, when it needs saying.
	Detail string `json:"detail,omitempty"`
}

type School struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// Steps says which of the five steps the school has finished.
type Steps struct {
	Profile    bool `json:"profile"`
	Curriculum bool `json:"curriculum"`
	Import     bool `json:"import"`
	Plan       bool `json:"plan"`
	// Learners is true once a parent has been asked to pay for a learner's own plan.
	Learners bool `json:"learners"`
}

// Profile is step one's form: the school's details and branding.
type Profile struct {
	Name      string  `json:"name"`
	Type      string  `json:"type"`
	Country   string  `json:"country"`
	City      string  `json:"city"`
	Address   string  `json:"address"`
	Motto     string  `json:"motto"`
	Website   string  `json:"website"`
	Primary   string  `json:"primary"`
	Secondary string  `json:"secondary"`
	LogoURL   *string `json:"logo_url"`
	BannerURL *string `json:"banner_url"`
	// ExamCentreNumber is empty for a school that is not an examination centre.
	ExamCentreNumber string `json:"exam_centre_number"`
}

// Options are the lists step one offers; the ones Maple can't take yet are refused with the reason when chosen.
type Options struct {
	Types     []string `json:"types"`
	Countries []string `json:"countries"`
}

type Curriculum struct {
	Key  string `json:"key"`
	Name string `json:"name"`
	Body string `json:"body"`
	// Ready is true for a template Maple has built; another is set up with the school.
	Ready bool `json:"ready"`
}

// Plan is a school plan as its onboarding card shows it, at its current version.
type Plan struct {
	Key         string   `json:"key"`
	Name        string   `json:"name"`
	Body        string   `json:"body"`
	PriceUGX    int64    `json:"price_ugx"`
	Learners    int      `json:"learners"`
	Recommended bool     `json:"recommended"`
	Features    []string `json:"features"`
	version     string
}

// Imported is what the school's roster holds so far.
type Imported struct {
	Students int64 `json:"students"`
	Teachers int64 `json:"teachers"`
	Classes  int64 `json:"classes"`
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	var p Page
	err := pgx.BeginTxFunc(r.Context(), h.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		school, err := h.chosen(r.Context(), tx, r, user)
		if err != nil {
			return err
		}
		p, err = h.load(r.Context(), tx, school, user)
		return err
	})
	if err != nil {
		answer(w, "page", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, p)
}

// chosen is the school the page is for: the one asked for, or the first the person leads; 0 when they lead none.
func (h *Handler) chosen(ctx context.Context, tx pgx.Tx, r *http.Request, user identity.User) (int64, error) {
	schools, err := led(ctx, tx, user.ID)
	if err != nil {
		return 0, err
	}
	asked := r.URL.Query().Get("school")
	if asked == "" {
		if len(schools) == 0 {
			return 0, nil
		}
		return schools[0], nil
	}
	id, err := strconv.ParseInt(asked, 10, 64)
	if err != nil || !slices.Contains(schools, id) {
		return 0, errNotLeader
	}
	return id, nil
}

// load reads the wizard for a school (0 = none yet).
func (h *Handler) load(ctx context.Context, tx pgx.Tx, school int64, user identity.User) (Page, error) {
	p := Page{Options: Options{Types: typeNames(), Countries: countryNames()}, Curricula: curricula, ClassColumns: ClassesTemplate}
	plans, err := currentPlans(ctx, tx)
	if err != nil {
		return p, err
	}
	p.Plans = plans
	if school == 0 {
		p.CanCreate, err = mayCreate(ctx, tx, user)
		p.Profile = Profile{Country: "Uganda", Primary: defaultPrimary, Secondary: defaultSecondary}
		return p, err
	}
	if err := h.loadSchool(ctx, tx, school, &p); err != nil {
		return p, err
	}
	if err := loadSteps(ctx, tx, school, &p); err != nil {
		return p, err
	}
	return p, countRoster(ctx, tx, school, &p.Imported)
}

func (h *Handler) loadSchool(ctx context.Context, tx pgx.Tx, school int64, p *Page) error {
	var country, level string
	var logo, banner *string
	pr := &p.Profile
	err := tx.QueryRow(ctx, `SELECT i.name, i.country_code, i.school_level, i.motto, i.primary_color, i.secondary_color,
			(SELECT m.id::text FROM media_files m WHERE m.id::text = i.logo), i.banner::text
		FROM institutions_institution i WHERE i.id = $1`, school).
		Scan(&pr.Name, &country, &level, &pr.Motto, &pr.Primary, &pr.Secondary, &logo, &banner)
	if err != nil {
		return fmt.Errorf("the school: %w", err)
	}
	p.School = &School{ID: school, Name: pr.Name}
	b, err := schoolprofile.ReadBasics(ctx, tx, school)
	if err != nil {
		return err
	}
	pr.Type, pr.City, pr.Address, pr.Website = b.Type, b.Town, b.Address, b.Website
	if pr.Type == "" {
		pr.Type = typeOfLevel(level)
	}
	pr.Country = countryName(country)
	pr.LogoURL, pr.BannerURL = h.signed(logo), h.signed(banner)
	pr.ExamCentreNumber, err = readCentreNumber(ctx, tx, school)
	return err
}

func (h *Handler) signed(id *string) *string {
	if id == nil || *id == "" {
		return nil
	}
	u := h.pictures.File(*id)
	return &u
}

func loadSteps(ctx context.Context, tx pgx.Tx, school int64, p *Page) error {
	var profile, curriculum, imported, plan *time.Time
	var asked bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM access_pass_orders WHERE school_id = $1)`, school).Scan(&asked); err != nil {
		return fmt.Errorf("whether parents have been asked: %w", err)
	}
	p.Steps.Learners = asked
	err := tx.QueryRow(ctx, `SELECT curriculum, plan_id, profile_done_at, curriculum_done_at, import_done_at, plan_done_at
		FROM school_onboarding WHERE school_id = $1`, school).
		Scan(&p.Curriculum, &p.Plan, &profile, &curriculum, &imported, &plan)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("the wizard's progress: %w", err)
	}
	p.Steps = Steps{Profile: profile != nil, Curriculum: curriculum != nil, Import: imported != nil, Plan: plan != nil, Learners: asked}
	return nil
}

func countRoster(ctx context.Context, tx pgx.Tx, school int64, out *Imported) error {
	err := tx.QueryRow(ctx, `SELECT
			count(*) FILTER (WHERE role = 'student'),
			count(*) FILTER (WHERE role = ANY($2)),
			(SELECT count(*) FROM classes_class WHERE institution_id = $1)
		FROM institutions_institutionmembership WHERE institution_id = $1 AND status <> 'suspended'`, school, roles.Teachers).
		Scan(&out.Students, &out.Teachers, &out.Classes)
	if err != nil {
		return fmt.Errorf("the roster: %w", err)
	}
	return nil
}

// currentPlans is every school plan Maple offers, at the version in effect today, cheapest first.
func currentPlans(ctx context.Context, tx pgx.Tx) ([]Plan, error) {
	rows, err := tx.Query(ctx, `SELECT DISTINCT ON (p.position, p.id) p.id, v.version, p.name, p.blurb, v.price_term_minor, v.learners,
			p.popular, p.features
		FROM access_plans p JOIN school_plan_versions v ON v.plan_id = p.id
		WHERE p.payer = 'school' AND p.per_school AND p.active AND v.effective <= current_date
		ORDER BY p.position, p.id, v.version DESC`)
	if err != nil {
		return nil, fmt.Errorf("plans: %w", err)
	}
	plans, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Plan, error) {
		var p Plan
		err := row.Scan(&p.Key, &p.version, &p.Name, &p.Body, &p.PriceUGX, &p.Learners, &p.Recommended, &p.Features)
		p.Features = p.Features[:min(len(p.Features), planFeatures)]
		return p, err
	})
	if err != nil {
		return nil, fmt.Errorf("plans: %w", err)
	}
	return plans, nil
}
