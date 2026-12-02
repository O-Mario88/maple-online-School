package site

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The For Schools page (/schools): Maple's words stored as site_content 'schools'; each school plan's
// price per learner from the plans on sale (access_plans); and sample schemes of work from the
// curriculum itself. The page states no results, customers or returns Maple can't show.

// schoolPayer is the kind of payer whose plans the calculator prices.
const schoolPayer = "school"

// schemeTopics is the most topics a sample scheme shows: a glimpse, not the whole scheme.
const schemeTopics = 8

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
	Preview    PricingHeading    `json:"preview"`
	Setup      SchoolsSetup      `json:"setup"`
	Demo       *SiteLink         `json:"demo"`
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

// Scheme is one education level's sample scheme of work: a class and subject with its topics.
type Scheme struct {
	Track   string        `json:"track"`
	Country string        `json:"country"`
	Level   string        `json:"level"`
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
	Preview    PricingHeading    `json:"preview"`
	Schemes    []Scheme          `json:"schemes"`
	Setup      SchoolsSetup      `json:"setup"`
	Demo       *SiteLink         `json:"demo"`
}

// schemes groups the sample topics, already in order, into one scheme per track, country and level.
func schemes(rows []dbgen.SiteSchemeTopicsRow) []Scheme {
	out := []Scheme{}
	for _, r := range rows {
		last := len(out) - 1
		if last < 0 || out[last].Track != r.Track || out[last].Country != r.Country || out[last].Level != r.Level {
			out = append(out, Scheme{Track: r.Track, Country: r.Country, Level: r.Level, Class: r.ClassName, Subject: r.Subject, Topics: []SchemeTopic{}})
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

func schools(stored StoredSchools, onSale []dbgen.AccessPlansRow, topics []dbgen.SiteSchemeTopicsRow) Schools {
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
	return schools(stored, onSale, topics), nil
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
