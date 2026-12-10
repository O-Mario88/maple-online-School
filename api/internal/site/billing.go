package site

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The learner's Billing & Subscriptions page (mobile/src/features/learner/billing): Maple's words for each pass,
// the Study Credits top-ups and the page's pictures, stored as site_content 'billing'. Each pass's name and price
// come from the plans on sale (access_plans), so the page never shows a stale price; what the learner holds,
// their methods and purchases come from their own endpoints.

// BillingFeature is one line of a pass's card; On false is shown as not included.
type BillingFeature struct {
	Label string `json:"label"`
	On    bool   `json:"on"`
}

// BillingPlanCopy is how the page describes one pass, matched to a plan on sale by ID. Icon is a site_assets key.
type BillingPlanCopy struct {
	ID       string           `json:"id"`
	Title    string           `json:"title"`
	Long     string           `json:"long"`
	Icon     *string          `json:"icon"`
	Features []BillingFeature `json:"features"`
	Included []string         `json:"included"`
}

// StoredBilling is the page as site_content keeps it; Icons and Logos map a name to a site_assets key.
type StoredBilling struct {
	Plans []BillingPlanCopy  `json:"plans"`
	Packs []int64            `json:"packs"`
	Icons map[string]*string `json:"icons"`
	Logos map[string]*string `json:"logos"`
}

// BillingPlan is one pass on sale as the page shows it.
type BillingPlan struct {
	ID         string           `json:"id"`
	Tier       string           `json:"tier"`
	Name       string           `json:"name"`
	Title      string           `json:"title"`
	MonthlyUGX int64            `json:"monthly_ugx"`
	Popular    bool             `json:"popular"`
	Blurb      string           `json:"blurb"`
	Long       string           `json:"long"`
	IconURL    *string          `json:"icon_url"`
	Features   []BillingFeature `json:"features"`
	Included   []string         `json:"included"`
}

// Billing is the page's words and pictures with today's passes.
type Billing struct {
	Plans []BillingPlan      `json:"plans"`
	Packs []int64            `json:"packs"`
	Icons map[string]*string `json:"icons"`
	Logos map[string]*string `json:"logos"`
}

func assetURLs(keys map[string]*string) map[string]*string {
	out := make(map[string]*string, len(keys))
	for name, key := range keys {
		out[name] = assetURL(key)
	}
	return out
}

// billingPlan is a pass on sale in the page's words or, without any, in its own: its blurb and every feature
// included, with its tier's icon.
func billingPlan(p dbgen.AccessPlansRow, c BillingPlanCopy, worded bool, icons map[string]*string) BillingPlan {
	plan := BillingPlan{ID: p.ID, Tier: p.Tier.String, Name: p.Name, Title: p.Name, MonthlyUGX: p.MonthlyMinor, Popular: p.Popular,
		Blurb: p.Blurb, Long: p.Blurb, IconURL: assetURL(icons[p.Tier.String]), Included: orEmpty(p.Features)}
	plan.Features = make([]BillingFeature, 0, len(p.Features))
	for _, f := range p.Features {
		plan.Features = append(plan.Features, BillingFeature{Label: f, On: true})
	}
	if !worded {
		return plan
	}
	plan.Title, plan.Long = c.Title, c.Long
	if c.Icon != nil {
		plan.IconURL = assetURL(c.Icon)
	}
	if len(c.Features) > 0 {
		plan.Features = c.Features
	}
	if len(c.Included) > 0 {
		plan.Included = c.Included
	}
	return plan
}

func billing(stored StoredBilling, onSale []dbgen.AccessPlansRow) Billing {
	copies := make(map[string]BillingPlanCopy, len(stored.Plans))
	for _, c := range stored.Plans {
		copies[c.ID] = c
	}
	plans := make([]BillingPlan, 0, len(onSale))
	for _, p := range onSale {
		c, worded := copies[p.ID]
		plans = append(plans, billingPlan(p, c, worded, stored.Icons))
	}
	return Billing{Plans: plans, Packs: orEmpty(stored.Packs), Icons: assetURLs(stored.Icons), Logos: assetURLs(stored.Logos)}
}

// Billing is the Billing page's words with today's passes; ErrNotFound before any are stored.
func (s *PostgresStore) Billing(ctx context.Context) (Billing, error) {
	body, err := s.q.SiteContent(ctx, "billing")
	if errors.Is(err, pgx.ErrNoRows) {
		return Billing{}, ErrNotFound
	}
	if err != nil {
		return Billing{}, fmt.Errorf("billing content: %w", err)
	}
	var stored StoredBilling
	if err := json.Unmarshal(body, &stored); err != nil {
		return Billing{}, fmt.Errorf("billing content is not valid: %w", err)
	}
	onSale, err := s.q.AccessPlans(ctx, learnerPayer)
	if err != nil {
		return Billing{}, fmt.Errorf("learner passes: %w", err)
	}
	return billing(stored, onSale), nil
}

func (h *Handler) billing(w http.ResponseWriter, r *http.Request) {
	content, err := h.store.Billing(r.Context())
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, "billing", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, content)
}
