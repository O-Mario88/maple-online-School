package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// The design's plans and pricing page for schools (schoolAdmin.institutionPricing, planVersions,
// planCards and comparison, /schools/pricing), stored as site content "schools-pricing"
// (internal/site/schools_pricing.go) with its two pictures as site images.

const schoolsPricingDir = "schools-pricing/"

// minorPerUGX is how many minor units the API counts in a shilling, as every price it stores.
const minorPerUGX = 100

type exportedPlanVersion struct {
	PlanID     string `json:"planId"`
	Version    string `json:"version"`
	Name       string `json:"name"`
	PriceUGX   int64  `json:"priceUGX"`
	Learners   int    `json:"learners"`
	Allowances struct {
		LiveSessions int `json:"liveSessions"`
		StorageGB    int `json:"storageGB"`
		StreamingGB  int `json:"streamingGB"`
	} `json:"allowances"`
	Effective string `json:"effective"`
}

type exportedPlanCard struct {
	PlanID   string   `json:"planId"`
	Icon     string   `json:"icon"`
	Tagline  string   `json:"tagline"`
	Lead     *string  `json:"lead"`
	Features []string `json:"features"`
	CTA      string   `json:"cta"`
	Popular  bool     `json:"popular"`
}

type exportedSchoolAdmin struct {
	InstitutionPricing struct {
		site.TitleSub
		Eyebrow   string              `json:"eyebrow"`
		Hero      *assetRef           `json:"hero"`
		Campus    *assetRef           `json:"campus"`
		Trust     []site.IconLabel    `json:"trust"`
		Advantage []site.IconTitleSub `json:"advantage"`
		Pillars   []site.IconLabel    `json:"pillars"`
		OneOf     []string            `json:"oneOf"`
		Network   []string            `json:"network"`
		Steps     []site.TitleSub     `json:"steps"`
		FAQs      []site.SchoolsFAQ   `json:"faqs"`
	} `json:"institutionPricing"`
	PlanVersions []exportedPlanVersion `json:"planVersions"`
	PlanCards    []exportedPlanCard    `json:"planCards"`
	Comparison   []struct {
		Title string              `json:"title"`
		Rows  [][]json.RawMessage `json:"rows"`
	} `json:"comparison"`
}

// comparisonCell reads a sample cell: true or false, or the words a plan gets.
func comparisonCell(raw json.RawMessage) (site.ComparisonCell, error) {
	var yes bool
	if err := json.Unmarshal(raw, &yes); err == nil {
		return site.ComparisonCell{Included: yes}, nil
	}
	var words string
	if err := json.Unmarshal(raw, &words); err != nil {
		return site.ComparisonCell{}, fmt.Errorf("a comparison cell is neither yes, no nor words: %s", raw)
	}
	return site.ComparisonCell{Included: true, Text: &words}, nil
}

func comparisonFromExport(s exportedSchoolAdmin) ([]site.ComparisonGroup, error) {
	groups := make([]site.ComparisonGroup, 0, len(s.Comparison))
	for _, g := range s.Comparison {
		group := site.ComparisonGroup{Title: g.Title}
		for _, row := range g.Rows {
			if len(row) < 2 {
				return nil, fmt.Errorf("a comparison row in %q has no plans", g.Title)
			}
			var feature string
			if err := json.Unmarshal(row[0], &feature); err != nil {
				return nil, fmt.Errorf("a comparison row in %q has no feature: %w", g.Title, err)
			}
			r := site.ComparisonRow{Feature: feature}
			for _, raw := range row[1:] {
				cell, err := comparisonCell(raw)
				if err != nil {
					return nil, err
				}
				r.Cells = append(r.Cells, cell)
			}
			group.Rows = append(group.Rows, r)
		}
		groups = append(groups, group)
	}
	return groups, nil
}

// plansFromExport joins each published version with the card that describes it, in the versions' order.
func plansFromExport(s exportedSchoolAdmin) ([]site.SchoolPlanVersion, error) {
	cards := make(map[string]exportedPlanCard, len(s.PlanCards))
	for _, c := range s.PlanCards {
		cards[c.PlanID] = c
	}
	plans := make([]site.SchoolPlanVersion, 0, len(s.PlanVersions))
	for _, v := range s.PlanVersions {
		c, ok := cards[v.PlanID]
		if !ok {
			return nil, fmt.Errorf("the sample plan %q has no card", v.PlanID)
		}
		plans = append(plans, site.SchoolPlanVersion{
			PlanID: v.PlanID, Version: v.Version, Name: v.Name, PriceMinor: v.PriceUGX * minorPerUGX, Currency: "UGX",
			Learners: v.Learners, LiveSessions: v.Allowances.LiveSessions, StorageGB: v.Allowances.StorageGB,
			StreamingGB: v.Allowances.StreamingGB, Effective: v.Effective, Icon: c.Icon, Tagline: c.Tagline,
			Lead: c.Lead, Features: c.Features, CTA: c.CTA, Popular: c.Popular,
		})
	}
	if len(plans) == 0 {
		return nil, errors.New("the sample has no school plans")
	}
	return plans, nil
}

// picture makes a sample picture a site image under the page's folder.
func picture(ref *assetRef, assets map[string]string) *string {
	if ref == nil || ref.Path == "" {
		return nil
	}
	key := schoolsPricingDir + strings.ToLower(path.Base(ref.Path))
	assets[key] = ref.Path
	return &key
}

// schoolsPricingFromExport reads the sample page and its plans, and the pictures it needs.
func schoolsPricingFromExport(raw json.RawMessage) (site.StoredSchoolsPricing, map[string]string, error) {
	var s exportedSchoolAdmin
	if err := json.Unmarshal(raw, &s); err != nil {
		return site.StoredSchoolsPricing{}, nil, fmt.Errorf("read the sample school plans: %w", err)
	}
	p := s.InstitutionPricing
	if p.Title == "" {
		return site.StoredSchoolsPricing{}, nil, errors.New("the sample schools pricing has no title")
	}
	plans, err := plansFromExport(s)
	if err != nil {
		return site.StoredSchoolsPricing{}, nil, err
	}
	groups, err := comparisonFromExport(s)
	if err != nil {
		return site.StoredSchoolsPricing{}, nil, err
	}
	assets := map[string]string{}
	out := site.StoredSchoolsPricing{
		SchoolsPricingWords: site.SchoolsPricingWords{
			Eyebrow: p.Eyebrow, Title: p.Title, Sub: p.Sub, Trust: p.Trust, Advantage: p.Advantage, Pillars: p.Pillars,
			OneOf: p.OneOf, Network: p.Network, Steps: p.Steps, FAQs: p.FAQs,
		},
		Hero: picture(p.Hero, assets), Campus: picture(p.Campus, assets), Plans: plans, Comparison: groups,
	}
	return out, assets, nil
}

// seedSchoolsPricing stores the sample's school plans page and its pictures; it returns how many plans.
func seedSchoolsPricing(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (int, error) {
	raw := pages.Pages["schoolAdmin"]
	if len(raw) == 0 {
		return 0, errors.New("the export has no school admin samples")
	}
	p, assets, err := schoolsPricingFromExport(raw)
	if err != nil {
		return 0, err
	}
	body, err := json.Marshal(p)
	if err != nil {
		return 0, fmt.Errorf("schools pricing content: %w", err)
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, assets); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('schools-pricing', $1)
			ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, updated_at = now()`, body); err != nil {
			return fmt.Errorf("schools pricing content: %w", err)
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(p.Plans), nil
}
