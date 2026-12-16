package site

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The For Schools page (/schools): Maple's words stored as site_content 'schools'; each school plan's
// price per learner from the plans on sale (access_plans); and sample schemes of work from the
// curriculum itself; and results worked out from open schools' own records, each shown only when
// enough learners are behind it. The page states no customers or returns Maple can't show.

// schoolPayer is the kind of payer whose plans the calculator prices.
const schoolPayer = "school"

// schemeTopics is the most topics a sample scheme shows: a glimpse, not the whole scheme.
const schemeTopics = 8

// passMark is the percentage a piece of marked work needs to count as passed.
const passMark = 50.0

// resultsCohort is the fewest learners a result may stand on: below it a figure says too little to show.
const resultsCohort = 30

// trustedItems is the most curricula and schools the trusted strip lists.
const trustedItems = 8

// StoredResults is the results card's words: its title and each figure's label. Without a title the
// card isn't shown.
type StoredResults struct {
	Title      string `json:"title"`
	Rise       string `json:"rise"`
	Active     string `json:"active"`
	Passed     string `json:"passed"`
	Attendance string `json:"attendance"`
	// Basis says who is behind the figures; {learners} and {schools} take the counts. BasisOne is for one school.
	Basis    string `json:"basis"`
	BasisOne string `json:"basis_one"`
}

// ResultFigure is one result: rise (percentage points), active, passed or attendance (percent).
type ResultFigure struct {
	Key   string `json:"key"`
	Value int    `json:"value"`
	Label string `json:"label"`
}

// SchoolsResults is the card worked out from open schools' records and who is behind it.
type SchoolsResults struct {
	Title    string         `json:"title"`
	Learners int64          `json:"learners"`
	Schools  int64          `json:"schools"`
	Basis    string         `json:"basis"`
	Figures  []ResultFigure `json:"figures"`
}

// SiteMeta is a page's title and description for search engines and link previews.
type SiteMeta struct {
	Title       string `json:"title"`
	Description string `json:"description"`
}

// StoredTrusted is the trusted strip's words; without a title the strip isn't shown.
type StoredTrusted struct {
	Title   string    `json:"title"`
	Sub     string    `json:"sub"`
	ViewAll *SiteLink `json:"view_all"`
}

// TrustedItem is a curriculum board Maple teaches (with its country) or a school listed on the
// School Network (with its town).
type TrustedItem struct {
	Kind   string `json:"kind"`
	Name   string `json:"name"`
	Detail string `json:"detail"`
}

// SchoolsTrusted is the trusted strip as a visitor gets it.
type SchoolsTrusted struct {
	Title   string        `json:"title"`
	Sub     string        `json:"sub"`
	ViewAll *SiteLink     `json:"view_all"`
	Items   []TrustedItem `json:"items"`
}

// SchoolsPreview is the curriculum preview's words: its heading, the scheme's label and the table's columns.
type SchoolsPreview struct {
	Title       string `json:"title"`
	Sub         string `json:"sub"`
	SchemeLabel string `json:"scheme_label"`
	Number      string `json:"number"`
	Topic       string `json:"topic"`
	Objectives  string `json:"objectives"`
}

type SchoolsFeature struct {
	Icon   string `json:"icon"`
	Tint   string `json:"tint"`
	Title  string `json:"title"`
	Detail string `json:"detail"`
}

// SchoolsCalculator is the cost calculator's words and the number of students it starts with.
type SchoolsCalculator struct {
	Title         string `json:"title"`
	Sub           string `json:"sub"`
	StudentsLabel string `json:"students_label"`
	Students      int    `json:"students"`
	Button        string `json:"button"`
	Note          string `json:"note"`
	ResultsTitle  string `json:"results_title"`
	NoStudents    string `json:"no_students"`
	PerLearner    string `json:"per_learner"`
}

type SchoolsStep struct {
	Title  string `json:"title"`
	Detail string `json:"detail"`
}

type SchoolsSetup struct {
	Title string        `json:"title"`
	Sub   string        `json:"sub"`
	Steps []SchoolsStep `json:"steps"`
	Cta   string        `json:"cta"`
}

// SiteLink opens a Maple page.
type SiteLink struct {
	Label string `json:"label"`
	Href  string `json:"href"`
}

// StoredSchools is the page as site_content keeps it; Photo and Note are site_assets keys.
type StoredSchools struct {
	Eyebrow    string            `json:"eyebrow"`
	Title      string            `json:"title"`
	Highlight  string            `json:"highlight"`
	Sub        string            `json:"sub"`
	Promises   []string          `json:"promises"`
	Photo      *string           `json:"photo"`
	Note       *string           `json:"note"`
	Features   []SchoolsFeature  `json:"features"`
	Calculator SchoolsCalculator `json:"calculator"`
	Preview    SchoolsPreview    `json:"preview"`
	Setup      SchoolsSetup      `json:"setup"`
	Demo       *SiteLink         `json:"demo"`
	Results    StoredResults     `json:"results"`
	Meta       SiteMeta          `json:"meta"`
	PhotoLabel string            `json:"photo_label"`
	Trusted    StoredTrusted     `json:"trusted"`
}

// SchoolPlan is a school plan on sale, priced per learner per month.
type SchoolPlan struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	MonthlyMinor int64  `json:"monthly_minor"`
	Currency     string `json:"currency"`
	Blurb        string `json:"blurb"`
}

type SchemeTopic struct {
	Position   int32    `json:"position"`
	Title      string   `json:"title"`
	Objectives []string `json:"objectives"`
}

// Scheme is one education level's sample scheme of work: a class and subject with its topics. Classes
// names the level's first and last class ("P1–P7").
type Scheme struct {
	Track   string        `json:"track"`
	Country string        `json:"country"`
	Level   string        `json:"level"`
	Classes string        `json:"classes"`
	Class   string        `json:"class"`
	Subject string        `json:"subject"`
	Topics  []SchemeTopic `json:"topics"`
}

// Schools is the For Schools page as a visitor gets it.
type Schools struct {
	Eyebrow    string            `json:"eyebrow"`
	Title      string            `json:"title"`
	Highlight  string            `json:"highlight"`
	Sub        string            `json:"sub"`
	Promises   []string          `json:"promises"`
	PhotoURL   *string           `json:"photo_url"`
	NoteURL    *string           `json:"note_url"`
	Features   []SchoolsFeature  `json:"features"`
	Calculator SchoolsCalculator `json:"calculator"`
	Plans      []SchoolPlan      `json:"plans"`
	Preview    SchoolsPreview    `json:"preview"`
	Schemes    []Scheme          `json:"schemes"`
	Setup      SchoolsSetup      `json:"setup"`
	Demo       *SiteLink         `json:"demo"`
	Results    *SchoolsResults   `json:"results"`
	Meta       SiteMeta          `json:"meta"`
	PhotoLabel string            `json:"photo_label"`
	Trusted    *SchoolsTrusted   `json:"trusted"`
}

// percent is part of whole as a whole percentage.
func percent(part, whole int64) int {
	return int(math.Round(float64(part) * 100 / float64(whole)))
}

// schoolResults is the results card: each figure only when resultsCohort learners or more are behind it,
// and no card without its words or without a figure to show.
func schoolResults(words StoredResults, r dbgen.SiteSchoolResultsRow) *SchoolsResults {
	if words.Title == "" || r.Learners < resultsCohort {
		return nil
	}
	figures := []ResultFigure{}
	if r.RisingLearners >= resultsCohort {
		figures = append(figures, ResultFigure{Key: "rise", Value: int(math.Round(r.RisePoints / float64(r.RisingLearners))), Label: words.Rise})
	}
	figures = append(figures, ResultFigure{Key: "active", Value: percent(r.ActiveLearners, r.Learners), Label: words.Active})
	if r.MarkedLearners >= resultsCohort {
		figures = append(figures, ResultFigure{Key: "passed", Value: percent(r.PassedMarks, r.Marks), Label: words.Passed})
	}
	if r.RegisteredLearners >= resultsCohort {
		figures = append(figures, ResultFigure{Key: "attendance", Value: percent(r.AttendedMarks, r.RegisterMarks), Label: words.Attendance})
	}
	return &SchoolsResults{Title: words.Title, Learners: r.Learners, Schools: r.Schools, Basis: resultsBasis(words, r), Figures: figures}
}

// resultsBasis fills the basis words with how many learners and schools are behind the figures.
func resultsBasis(words StoredResults, r dbgen.SiteSchoolResultsRow) string {
	basis := words.Basis
	if r.Schools == 1 && words.BasisOne != "" {
		basis = words.BasisOne
	}
	return strings.NewReplacer("{learners}", thousands(r.Learners), "{schools}", strconv.FormatInt(r.Schools, 10)).Replace(basis)
}

// thousands writes n with commas between its thousands: 1,200.
func thousands(n int64) string {
	digits := strconv.FormatInt(n, 10)
	var b strings.Builder
	for i, d := range digits {
		if i > 0 && (len(digits)-i)%3 == 0 {
			b.WriteByte(',')
		}
		b.WriteRune(d)
	}
	return b.String()
}

// trusted is the trusted strip: its words and the curricula and listed schools, or nothing without a title
// or an item. View all is kept only when it opens a Maple page.
func trusted(words StoredTrusted, rows []dbgen.SiteTrustedRow) *SchoolsTrusted {
	if words.Title == "" || len(rows) == 0 {
		return nil
	}
	items := make([]TrustedItem, 0, len(rows))
	for _, r := range rows {
		items = append(items, TrustedItem{Kind: r.Kind, Name: r.Name, Detail: r.Detail})
	}
	viewAll := words.ViewAll
	if viewAll != nil && !mapleHref.MatchString(viewAll.Href) {
		slog.Warn("site: schools view-all link leaves Maple", "href", viewAll.Href)
		viewAll = nil
	}
	return &SchoolsTrusted{Title: words.Title, Sub: words.Sub, ViewAll: viewAll, Items: items}
}

// classRange names a level by its first and last class: "P1–P7", or "S5" for a level of one class.
func classRange(first, last string) string {
	if first == last || last == "" {
		return first
	}
	return first + "–" + last
}

// schemes groups the sample topics, already in order, into one scheme per track, country and level.
func schemes(rows []dbgen.SiteSchemeTopicsRow) []Scheme {
	out := []Scheme{}
	for _, r := range rows {
		last := len(out) - 1
		if last < 0 || out[last].Track != r.Track || out[last].Country != r.Country || out[last].Level != r.Level {
			out = append(out, Scheme{Track: r.Track, Country: r.Country, Level: r.Level, Classes: classRange(r.FirstClass, r.LastClass),
				Class: r.ClassName, Subject: r.Subject, Topics: []SchemeTopic{}})
			last++
		}
		if len(out[last].Topics) < schemeTopics {
			out[last].Topics = append(out[last].Topics, SchemeTopic{Position: r.Position, Title: r.Topic, Objectives: orEmpty(r.Objectives)})
		}
	}
	return out
}

// demoLink keeps the demo link only when it opens a Maple page.
func demoLink(stored *SiteLink) *SiteLink {
	if stored == nil {
		return nil
	}
	if !mapleHref.MatchString(stored.Href) {
		slog.Warn("site: schools demo link leaves Maple", "href", stored.Href)
		return nil
	}
	return stored
}

func schools(stored StoredSchools, onSale []dbgen.AccessPlansRow, topics []dbgen.SiteSchemeTopicsRow, results dbgen.SiteSchoolResultsRow,
	listed []dbgen.SiteTrustedRow) Schools {
	plans := make([]SchoolPlan, 0, len(onSale))
	for _, p := range onSale {
		plans = append(plans, SchoolPlan{ID: p.ID, Name: p.Name, MonthlyMinor: p.MonthlyMinor, Currency: p.Currency, Blurb: p.Blurb})
	}
	setup := stored.Setup
	setup.Steps = orEmpty(setup.Steps)
	return Schools{
		Eyebrow: stored.Eyebrow, Title: stored.Title, Highlight: stored.Highlight, Sub: stored.Sub,
		Promises: orEmpty(stored.Promises), PhotoURL: assetURL(stored.Photo), NoteURL: assetURL(stored.Note),
		Features: orEmpty(stored.Features), Calculator: stored.Calculator, Plans: plans,
		Preview: stored.Preview, Schemes: schemes(topics), Setup: setup, Demo: demoLink(stored.Demo),
		Results: schoolResults(stored.Results, results), Meta: stored.Meta, PhotoLabel: stored.PhotoLabel,
		Trusted: trusted(stored.Trusted, listed),
	}
}

// Schools is the For Schools page with today's school plans and curriculum; ErrNotFound before any is stored.
func (s *PostgresStore) Schools(ctx context.Context) (Schools, error) {
	body, err := s.q.SiteContent(ctx, "schools")
	if errors.Is(err, pgx.ErrNoRows) {
		return Schools{}, ErrNotFound
	}
	if err != nil {
		return Schools{}, fmt.Errorf("schools content: %w", err)
	}
	var stored StoredSchools
	if err := json.Unmarshal(body, &stored); err != nil {
		return Schools{}, fmt.Errorf("schools content is not valid: %w", err)
	}
	onSale, err := s.q.AccessPlans(ctx, schoolPayer)
	if err != nil {
		return Schools{}, fmt.Errorf("school plans: %w", err)
	}
	topics, err := s.q.SiteSchemeTopics(ctx)
	if err != nil {
		return Schools{}, fmt.Errorf("sample schemes of work: %w", err)
	}
	results, err := s.q.SiteSchoolResults(ctx, passMark)
	if err != nil {
		return Schools{}, fmt.Errorf("school results: %w", err)
	}
	listed, err := s.q.SiteTrusted(ctx, trustedItems)
	if err != nil {
		return Schools{}, fmt.Errorf("trusted strip: %w", err)
	}
	return schools(stored, onSale, topics, results, listed), nil
}

func (h *Handler) schools(w http.ResponseWriter, r *http.Request) {
	content, err := h.store.Schools(r.Context())
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, "schools", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, content)
}
