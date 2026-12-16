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

// The design's pricing page (publicPages.pricingPage, /pricing), stored as site content "pricing"
// (internal/site/pricing.go) with its hero as a site image. Each pass's price stays with the plan on
// sale (access.go seeds those); the page keeps only how it describes each pass.

const pricingPictureDir = "pricing/"

// exportedPricing is the sample page as the app draws it.
type exportedPricing struct {
	site.StoredPricing
	Photo *assetRef `json:"photo"`
}

// pricingFromExport reads the sample page: its free card, then the words for each pass, and the
// hero picture's key with the app file it comes from.
func pricingFromExport(raw json.RawMessage) (site.StoredPricing, map[string]string, error) {
	var s exportedPricing
	if err := json.Unmarshal(raw, &s); err != nil {
		return site.StoredPricing{}, nil, fmt.Errorf("read the sample pricing: %w", err)
	}
	if s.Title == "" {
		return site.StoredPricing{}, nil, errors.New("the sample pricing has no title")
	}
	out := s.StoredPricing
	out.Plans = nil
	out.Photo = nil
	assets := map[string]string{}
	if s.Photo != nil && s.Photo.Path != "" {
		key := pricingPictureDir + strings.ToLower(path.Base(s.Photo.Path))
		assets[key] = s.Photo.Path
		out.Photo = &key
	}
	free := false
	for _, p := range s.StoredPricing.Plans {
		if len(p.Included) == 0 {
			return site.StoredPricing{}, nil, fmt.Errorf("the sample pass %q lists nothing it includes", p.ID)
		}
		if p.ID == "free" {
			out.Free = p
			free = true
			continue
		}
		out.Plans = append(out.Plans, site.PlanCopy{ID: p.ID, Blurb: p.Blurb, Included: p.Included, Excluded: p.Excluded})
	}
	if !free || len(out.Plans) == 0 {
		return site.StoredPricing{}, nil, errors.New("the sample pricing needs the free card and at least one pass")
	}
	return out, assets, nil
}

// seedPricing stores the sample's pricing page and its hero; it returns how many passes it describes.
func seedPricing(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (int, error) {
	var public struct {
		PricingPage json.RawMessage `json:"pricingPage"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil || len(public.PricingPage) == 0 {
		return 0, fmt.Errorf("the export has no sample pricing page: %v", err)
	}
	p, assets, err := pricingFromExport(public.PricingPage)
	if err != nil {
		return 0, err
	}
	body, err := json.Marshal(p)
	if err != nil {
		return 0, fmt.Errorf("pricing content: %w", err)
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, assets); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('pricing', $1)
			ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, updated_at = now()`, body); err != nil {
			return fmt.Errorf("pricing content: %w", err)
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(p.Plans), nil
}
