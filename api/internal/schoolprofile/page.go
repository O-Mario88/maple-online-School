package schoolprofile

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// Performance is the listing's verified pass rate.
type Performance struct {
	Exam     string `json:"exam"`
	Year     int    `json:"year"`
	PassRate int    `json:"pass_rate"`
	Source   string `json:"source"`
	Verified bool   `json:"verified"`
}

// ExamCentre is what Maple verified about the school as an exam centre.
type ExamCentre struct {
	Boards   []string `json:"boards"`
	Exams    []string `json:"exams"`
	Verified bool     `json:"verified"`
}

// Page is School Profile: the form (the draft, or else what is listed), how complete it is, and what Maple keeps.
type Page struct {
	Form           Form                `json:"form"`
	Done           []string            `json:"done"`
	Listed         bool                `json:"listed"`
	Slug           *string             `json:"slug"`
	Stay           *string             `json:"stay"`
	PublishedAt    *time.Time          `json:"published_at"`
	DraftSavedAt   *time.Time          `json:"draft_saved_at"`
	PolicyAccepted bool                `json:"policy_accepted"`
	Performance    *Performance        `json:"performance"`
	ExamCentre     *ExamCentre         `json:"exam_centre"`
	Gallery        []string            `json:"gallery"`
	CrestURL       *string             `json:"crest_url"`
	PendingResults int                 `json:"pending_results"`
	PendingPhotos  int                 `json:"pending_photos"`
	Options        map[string][]string `json:"options"`
}

// state is what the page is drawn from.
type state struct {
	page    Page
	listed  Form
	hasLogo bool
}

type querier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// load reads the school's listing, its exam centre, its draft and what waits for Maple.
func load(ctx context.Context, q querier, school int64) (state, error) {
	var st state
	p := &st.page
	f := &st.listed
	var logo, crest, slug, stype, own, reg, country, addr, town, district, blurb, phone, email, web *string
	var est, passYear, passRate *int
	var passExam, passSource *string
	var opens, deadline *time.Time
	var lat, lng *float64
	var verifiedAt, policy *time.Time
	var gallery []string
	var external *bool
	err := q.QueryRow(ctx, `SELECT i.name, i.logo, p.slug, p.school_type, p.ownership, p.registration, p.country, p.address,
			p.town, p.district, p.blurb, p.established, p.map_lat::float8, p.map_lng::float8, p.curricula, p.levels,
			p.programs, p.facilities, p.admissions_opens, p.admissions_deadline, p.fee_min_ugx, p.fee_max_ugx,
			p.requirements, p.contact_phone, p.contact_email, p.website, p.crest, p.gallery, p.pass_rate, p.pass_exam,
			p.pass_year, p.pass_source, p.verified_at, p.published_at, p.policy_accepted_at, e.external, p.stay
		FROM institutions_institution i LEFT JOIN network_profiles p ON p.school_id = i.id
		LEFT JOIN network_exam_centres e ON e.school_id = i.id WHERE i.id = $1`, school).Scan(
		&f.Name, &logo, &slug, &stype, &own, &reg, &country, &addr, &town, &district, &blurb, &est, &lat, &lng,
		&f.Curricula, &f.Levels, &f.Programs, &f.Facilities, &opens, &deadline, &f.Admissions.FeeMin, &f.Admissions.FeeMax,
		&f.Admissions.Requirements, &phone, &email, &web, &crest, &gallery, &passRate, &passExam, &passYear, &passSource,
		&verifiedAt, &p.PublishedAt, &policy, &external, &p.Stay)
	if errors.Is(err, pgx.ErrNoRows) {
		return st, refusal{status: http.StatusNotFound, code: "not_found", detail: "Not found."}
	}
	if err != nil {
		return st, fmt.Errorf("the school's listing: %w", err)
	}
	str := func(s *string) string {
		if s == nil {
			return ""
		}
		return *s
	}
	f.Type, f.Ownership, f.Registration, f.Country, f.Address = str(stype), str(own), str(reg), str(country), str(addr)
	f.Town, f.District, f.Description = str(town), str(district), str(blurb)
	f.External = external != nil && *external
	f.Contact = Contact{Phone: str(phone), Email: str(email), Website: str(web)}
	if est != nil {
		f.Established = strconv.Itoa(*est)
	}
	if lat != nil && lng != nil {
		f.Map = &Pin{Lat: *lat, Lng: *lng}
	}
	if opens != nil {
		f.Admissions.Opens = opens.Format(dayLayout)
	}
	if deadline != nil {
		f.Admissions.Deadline = deadline.Format(dayLayout)
	}
	for _, l := range []*[]string{&f.Curricula, &f.Levels, &f.Programs, &f.Facilities, &f.Admissions.Requirements} {
		if *l == nil {
			*l = []string{}
		}
	}
	st.hasLogo = str(logo) != ""
	p.Listed, p.Slug, p.PolicyAccepted = slug != nil, slug, policy != nil
	if passRate != nil {
		p.Performance = &Performance{Exam: str(passExam), Year: deref(passYear), PassRate: *passRate, Source: str(passSource),
			Verified: verifiedAt != nil}
	}
	p.Gallery = make([]string, 0, len(gallery))
	for _, k := range gallery {
		p.Gallery = append(p.Gallery, site.AssetURL(k))
	}
	if crest != nil && *crest != "" {
		u := site.AssetURL(*crest)
		p.CrestURL = &u
	}
	if err := loadCentre(ctx, q, school, p); err != nil {
		return st, err
	}
	if err := loadDraft(ctx, q, school, &st); err != nil {
		return st, err
	}
	err = q.QueryRow(ctx, `SELECT (SELECT count(*) FROM network_result_submissions WHERE school_id = $1 AND decision IS NULL),
		(SELECT count(*) FROM network_photo_submissions WHERE school_id = $1 AND decision IS NULL)`, school).
		Scan(&p.PendingResults, &p.PendingPhotos)
	if err != nil {
		return st, fmt.Errorf("waiting submissions: %w", err)
	}
	p.Done = done(p.Form, *p, st.hasLogo, schoolday.Now().Year())
	p.Options = options(p.Form)
	return st, nil
}

func deref(n *int) int {
	if n == nil {
		return 0
	}
	return *n
}

func loadCentre(ctx context.Context, q querier, school int64, p *Page) error {
	var c ExamCentre
	err := q.QueryRow(ctx, `SELECT boards, exams, is_exam_centre(school_id) FROM network_exam_centres WHERE school_id = $1`, school).
		Scan(&c.Boards, &c.Exams, &c.Verified)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("the exam centre: %w", err)
	}
	p.ExamCentre = &c
	return nil
}

// loadDraft puts the saved draft on the page, keeping the listing's curricula, which only Maple changes.
func loadDraft(ctx context.Context, q querier, school int64, st *state) error {
	st.page.Form = st.listed
	var body []byte
	var saved time.Time
	err := q.QueryRow(ctx, `SELECT form, saved_at FROM network_profile_drafts WHERE school_id = $1`, school).Scan(&body, &saved)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("the draft: %w", err)
	}
	var f Form
	if err := json.Unmarshal(body, &f); err != nil {
		return fmt.Errorf("the draft's form: %w", err)
	}
	st.page.Form = keepMaples(f, st.listed)
	st.page.DraftSavedAt = &saved
	return nil
}

// keepMaples gives a form the listing's curricula.
func keepMaples(f, listed Form) Form {
	f.Curricula = listed.Curricula
	for _, l := range []*[]string{&f.Levels, &f.Programs, &f.Facilities, &f.Admissions.Requirements} {
		if *l == nil {
			*l = []string{}
		}
	}
	return f
}

// done are the parts of the profile that are complete (profile.ts PROFILE_SECTIONS).
func done(f Form, p Page, hasLogo bool, thisYear int) []string {
	parts := []struct {
		key string
		ok  bool
	}{
		{"basic", len(basicProblems(f, thisYear)) == 0},
		{"academics", len(f.Curricula) > 0 && len(f.Levels) > 0 && len(f.Programs) > 0},
		{"performance", p.Performance != nil && p.Performance.Verified},
		{"admissions", f.Admissions.Opens != "" && f.Admissions.Deadline != "" && f.Admissions.FeeMin != nil &&
			f.Admissions.FeeMax != nil && len(f.Admissions.Requirements) > 0},
		{"facilities", len(f.Facilities) > 0 && len(p.Gallery) > 0},
		{"exams", p.ExamCentre != nil && p.ExamCentre.Verified},
		{"contact", f.Contact.Phone != "" && f.Contact.Email != "" && f.Address != ""},
		{"branding", hasLogo && p.CrestURL != nil},
	}
	out := []string{}
	for _, x := range parts {
		if x.ok {
			out = append(out, x.key)
		}
	}
	return out
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	st, err := load(r.Context(), h.pool, school)
	if err != nil {
		answer(w, "page", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, st.page)
}
