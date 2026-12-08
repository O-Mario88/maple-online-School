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
)

// The schools' plans and pricing page (/schools/pricing): Launch, Growth and Enterprise as Maple
// publishes them, stored whole as site_content 'schools-pricing'. A school's contract names a plan
// version, so the page carries each plan's version and price per term with its allowances. Nothing is
// served until Maple publishes the plans: a real build shows no price Maple has not set.

const schoolsPricingKey = "schools-pricing"

type IconLabel struct {
	Icon  string `json:"icon"`
	Label string `json:"label"`
}

type IconTitleSub struct {
	Icon  string `json:"icon"`
	Title string `json:"title"`
	Sub   string `json:"sub"`
}

type TitleSub struct {
	Title string `json:"title"`
	Sub   string `json:"sub"`
}

type SchoolsFAQ struct {
	Q string `json:"q"`
	A string `json:"a"`
}

// SchoolPlanVersion is one published plan: its price per academic term, the learners it includes and
// its allowances per term, with the words its card shows.
type SchoolPlanVersion struct {
	PlanID       string   `json:"plan_id"`
	Version      string   `json:"version"`
	Name         string   `json:"name"`
	PriceMinor   int64    `json:"price_minor"`
	Currency     string   `json:"currency"`
	Learners     int      `json:"learners"`
	LiveSessions int      `json:"live_sessions"`
	StorageGB    int      `json:"storage_gb"`
	StreamingGB  int      `json:"streaming_gb"`
	Effective    string   `json:"effective"`
	Icon         string   `json:"icon"`
	Tagline      string   `json:"tagline"`
	Lead         *string  `json:"lead"`
	Features     []string `json:"features"`
	CTA          string   `json:"cta"`
	Popular      bool     `json:"popular"`
}

// ComparisonCell is one plan's entry for a feature: included or not, or what it gets ("Starter", "150 GB").
type ComparisonCell struct {
	Included bool    `json:"included"`
	Text     *string `json:"text"`
}

type ComparisonRow struct {
	Feature string           `json:"feature"`
	Cells   []ComparisonCell `json:"cells"`
}

type ComparisonGroup struct {
	Title string          `json:"title"`
	Rows  []ComparisonRow `json:"rows"`
}

// SchoolsPricingWords are the page's words, stored and served alike.
type SchoolsPricingWords struct {
	Eyebrow   string         `json:"eyebrow"`
	Title     string         `json:"title"`
	Sub       string         `json:"sub"`
	Trust     []IconLabel    `json:"trust"`
	Advantage []IconTitleSub `json:"advantage"`
	Pillars   []IconLabel    `json:"pillars"`
	OneOf     []string       `json:"one_of"`
	Network   []string       `json:"network"`
	Steps     []TitleSub     `json:"steps"`
	FAQs      []SchoolsFAQ   `json:"faqs"`
}

// StoredSchoolsPricing is the page as site_content keeps it; Hero and Campus are site_assets keys.
type StoredSchoolsPricing struct {
	SchoolsPricingWords
	Hero       *string             `json:"hero"`
	Campus     *string             `json:"campus"`
	Plans      []SchoolPlanVersion `json:"plans"`
	Comparison []ComparisonGroup   `json:"comparison"`
}

// SchoolsPricing is the page as a visitor gets it.
type SchoolsPricing struct {
	SchoolsPricingWords
	HeroURL    *string             `json:"hero_url"`
	CampusURL  *string             `json:"campus_url"`
	Plans      []SchoolPlanVersion `json:"plans"`
	Comparison []ComparisonGroup   `json:"comparison"`
}

// comparison keeps the rows that give every plan a cell, so no column reads another plan's entry.
func comparison(groups []ComparisonGroup, plans int) []ComparisonGroup {
	out := make([]ComparisonGroup, 0, len(groups))
	for _, g := range groups {
		rows := make([]ComparisonRow, 0, len(g.Rows))
		for _, r := range g.Rows {
			if len(r.Cells) != plans {
				slog.Warn("site: schools pricing row does not cover every plan", "feature", r.Feature, "cells", len(r.Cells), "plans", plans)
				continue
			}
			rows = append(rows, r)
		}
		out = append(out, ComparisonGroup{Title: g.Title, Rows: rows})
	}
	return out
}

func schoolsPricing(stored StoredSchoolsPricing) SchoolsPricing {
	words := stored.SchoolsPricingWords
	words.Trust, words.Advantage, words.Pillars = orEmpty(words.Trust), orEmpty(words.Advantage), orEmpty(words.Pillars)
	words.OneOf, words.Network, words.Steps, words.FAQs = orEmpty(words.OneOf), orEmpty(words.Network), orEmpty(words.Steps), orEmpty(words.FAQs)
	plans := make([]SchoolPlanVersion, 0, len(stored.Plans))
	for _, p := range stored.Plans {
		p.Features = orEmpty(p.Features)
		plans = append(plans, p)
	}
	return SchoolsPricing{
		SchoolsPricingWords: words, HeroURL: assetURL(stored.Hero), CampusURL: assetURL(stored.Campus),
		Plans: plans, Comparison: comparison(stored.Comparison, len(plans)),
	}
}

// SchoolsPricing is the schools' plans page; ErrNotFound before Maple publishes it.
func (s *PostgresStore) SchoolsPricing(ctx context.Context) (SchoolsPricing, error) {
	body, err := s.q.SiteContent(ctx, schoolsPricingKey)
	if errors.Is(err, pgx.ErrNoRows) {
		return SchoolsPricing{}, ErrNotFound
	}
	if err != nil {
		return SchoolsPricing{}, fmt.Errorf("schools pricing content: %w", err)
	}
	var stored StoredSchoolsPricing
	if err := json.Unmarshal(body, &stored); err != nil {
		return SchoolsPricing{}, fmt.Errorf("schools pricing content is not valid: %w", err)
	}
	return schoolsPricing(stored), nil
}

func (h *Handler) schoolsPricing(w http.ResponseWriter, r *http.Request) {
	content, err := h.store.SchoolsPricing(r.Context())
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, "schools pricing", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, content)
}
