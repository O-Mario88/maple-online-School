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

// The pricing page (/pricing): Maple's words stored as site_content 'pricing', with the price of each
// learner pass taken from the plans on sale (access_plans), so the page never shows a stale price.

// learnerPayer is the kind of payer whose passes the pricing page sells.
const learnerPayer = "learner"

// defaultCurrency is the free card's currency when no pass is on sale to borrow one from.
const defaultCurrency = "UGX"

type PricingPoint struct {
	Icon   string `json:"icon"`
	Title  string `json:"title"`
	Detail string `json:"detail"`
}

type PricingHeading struct {
	Title string `json:"title"`
	Sub   string `json:"sub"`
}

// PlanCopy is how the page describes a pass: matched to a plan on sale by ID.
type PlanCopy struct {
	ID       string   `json:"id"`
	Name     string   `json:"name"`
	Blurb    string   `json:"blurb"`
	Included []string `json:"included"`
	Excluded []string `json:"excluded"`
}

// PricingCard is one "Also on Maple" card; Href and Link go together and only open a Maple page.
type PricingCard struct {
	Icon  string  `json:"icon"`
	Title string  `json:"title"`
	Text  string  `json:"text"`
	Href  *string `json:"href"`
	Link  *string `json:"link"`
}

type PricingQuestion struct {
	Question string `json:"question"`
	Answer   string `json:"answer"`
}

// StoredPricing is the pricing page as site_content keeps it; Photo is a site_assets key.
type StoredPricing struct {
	Eyebrow   string            `json:"eyebrow"`
	Title     string            `json:"title"`
	Highlight string            `json:"highlight"`
	Sub       string            `json:"sub"`
	Photo     *string           `json:"photo"`
	Points    []PricingPoint    `json:"points"`
	Passes    PricingHeading    `json:"passes"`
	Free      PlanCopy          `json:"free"`
	Plans     []PlanCopy        `json:"plans"`
	Also      []PricingCard     `json:"also"`
	Questions []PricingQuestion `json:"questions"`
}

// PricingPlan is one card under Study passes: the free card, then each learner pass on sale.
type PricingPlan struct {
	ID           string   `json:"id"`
	Name         string   `json:"name"`
	MonthlyMinor int64    `json:"monthly_minor"`
	Currency     string   `json:"currency"`
	Popular      bool     `json:"popular"`
	Blurb        string   `json:"blurb"`
	Included     []string `json:"included"`
	Excluded     []string `json:"excluded"`
}

// Pricing is the pricing page as a visitor gets it.
type Pricing struct {
	Eyebrow   string            `json:"eyebrow"`
	Title     string            `json:"title"`
	Highlight string            `json:"highlight"`
	Sub       string            `json:"sub"`
	PhotoURL  *string           `json:"photo_url"`
	Points    []PricingPoint    `json:"points"`
	Passes    PricingHeading    `json:"passes"`
	Plans     []PricingPlan     `json:"plans"`
	Also      []PricingCard     `json:"also"`
	Questions []PricingQuestion `json:"questions"`
}

func orEmpty[T any](list []T) []T {
	if list == nil {
		return []T{}
	}
	return list
}

// pricingPlans puts the free card first, then every pass on sale in its order, described by the
// page's copy for it or, without any, by the plan's own blurb and features. Copy for a pass that
// isn't on sale is never shown.
func pricingPlans(stored StoredPricing, onSale []dbgen.AccessPlansRow) []PricingPlan {
	copies := make(map[string]PlanCopy, len(stored.Plans))
	for _, c := range stored.Plans {
		copies[c.ID] = c
	}
	currency := defaultCurrency
	if len(onSale) > 0 {
		currency = onSale[0].Currency
	}
	plans := make([]PricingPlan, 0, len(onSale)+1)
	plans = append(plans, PricingPlan{
		ID: "free", Name: stored.Free.Name, Currency: currency, Blurb: stored.Free.Blurb,
		Included: orEmpty(stored.Free.Included), Excluded: orEmpty(stored.Free.Excluded),
	})
	for _, p := range onSale {
		plan := PricingPlan{ID: p.ID, Name: p.Name, MonthlyMinor: p.MonthlyMinor, Currency: p.Currency, Popular: p.Popular,
			Blurb: p.Blurb, Included: orEmpty(p.Features), Excluded: []string{}}
		if c, ok := copies[p.ID]; ok {
			plan.Blurb, plan.Included, plan.Excluded = c.Blurb, orEmpty(c.Included), orEmpty(c.Excluded)
		}
		plans = append(plans, plan)
	}
	return plans
}

// pricingCards drops any link that isn't a Maple page, with its label.
func pricingCards(stored []PricingCard) []PricingCard {
	cards := make([]PricingCard, 0, len(stored))
	for _, c := range stored {
		if c.Href == nil || c.Link == nil || !mapleHref.MatchString(*c.Href) {
			if c.Href != nil {
				slog.Warn("site: pricing card links outside Maple", "title", c.Title, "href", *c.Href)
			}
			c.Href, c.Link = nil, nil
		}
		cards = append(cards, c)
	}
	return cards
}

func pricing(stored StoredPricing, onSale []dbgen.AccessPlansRow) Pricing {
	return Pricing{
		Eyebrow: stored.Eyebrow, Title: stored.Title, Highlight: stored.Highlight, Sub: stored.Sub,
		PhotoURL: assetURL(stored.Photo), Points: orEmpty(stored.Points), Passes: stored.Passes,
		Plans: pricingPlans(stored, onSale), Also: pricingCards(stored.Also), Questions: orEmpty(stored.Questions),
	}
}

// Pricing is the pricing page with today's passes; ErrNotFound before any is stored.
func (s *PostgresStore) Pricing(ctx context.Context) (Pricing, error) {
	body, err := s.q.SiteContent(ctx, "pricing")
	if errors.Is(err, pgx.ErrNoRows) {
		return Pricing{}, ErrNotFound
	}
	if err != nil {
		return Pricing{}, fmt.Errorf("pricing content: %w", err)
	}
	var stored StoredPricing
	if err := json.Unmarshal(body, &stored); err != nil {
		return Pricing{}, fmt.Errorf("pricing content is not valid: %w", err)
	}
	onSale, err := s.q.AccessPlans(ctx, learnerPayer)
	if err != nil {
		return Pricing{}, fmt.Errorf("learner passes: %w", err)
	}
	return pricing(stored, onSale), nil
}

func (h *Handler) pricing(w http.ResponseWriter, r *http.Request) {
	content, err := h.store.Pricing(r.Context())
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, "pricing", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, content)
}
