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

// The design's Billing & Subscriptions page (learner.billingHub, /learn/billing), stored as site content
// "billing" (internal/site/billing.go) with its pictures as site images. Each pass's name and price stay with the
// plan on sale; what a learner holds, their methods and purchases are their own records, not the page's words.

const billingPictureDir = "billing/"

type exportedBilling struct {
	Current struct {
		Plan string `json:"plan"`
	} `json:"current"`
	Plans []struct {
		ID       string                `json:"id"`
		Title    string                `json:"title"`
		Long     string                `json:"long"`
		Icon     *assetRef             `json:"icon"`
		Features []site.BillingFeature `json:"features"`
	} `json:"plans"`
	Included []string `json:"included"`
	Credits  struct {
		Packs []struct {
			Amount int64 `json:"amount"`
		} `json:"packs"`
	} `json:"credits"`
	Methods []struct {
		Kind string    `json:"kind"`
		Logo *assetRef `json:"logo"`
	} `json:"methods"`
	Purchases []struct {
		Title string    `json:"title"`
		Icon  *assetRef `json:"icon"`
	} `json:"purchases"`
	Icons map[string]*assetRef `json:"icons"`
}

// billingPicture is the site image key for a sample picture, noted in assets; nil without one.
func billingPicture(a *assetRef, assets map[string]string) *string {
	if a == nil || a.Path == "" {
		return nil
	}
	key := billingPictureDir + strings.ToLower(path.Base(a.Path))
	assets[key] = a.Path
	return &key
}

// purchaseKind is what a sample purchase bought, as the purchases endpoint names it.
func purchaseKind(title string) string {
	switch t := strings.ToLower(title); {
	case strings.Contains(t, "bootcamp"):
		return "bootcamp"
	case strings.Contains(t, "credits"):
		return "credits"
	default:
		return "pass"
	}
}

// billingFromExport reads the sample page: each pass's words (what the current plan card lists belongs to the
// sample's current pass), the top-ups, and every picture with the app file it comes from.
func billingFromExport(raw json.RawMessage, current string) (site.StoredBilling, map[string]string, error) {
	var s exportedBilling
	if err := json.Unmarshal(raw, &s); err != nil {
		return site.StoredBilling{}, nil, fmt.Errorf("read the sample billing page: %w", err)
	}
	if len(s.Plans) == 0 || len(s.Credits.Packs) == 0 {
		return site.StoredBilling{}, nil, errors.New("the sample billing page needs its passes and top-ups")
	}
	assets := map[string]string{}
	out := site.StoredBilling{Icons: map[string]*string{}, Logos: map[string]*string{}}
	for _, p := range s.Plans {
		c := site.BillingPlanCopy{ID: p.ID, Title: p.Title, Long: p.Long, Icon: billingPicture(p.Icon, assets), Features: p.Features}
		if p.ID == current {
			c.Included = s.Included
		}
		out.Plans = append(out.Plans, c)
	}
	for _, p := range s.Credits.Packs {
		out.Packs = append(out.Packs, p.Amount)
	}
	for name, a := range s.Icons {
		if key := billingPicture(a, assets); key != nil {
			out.Icons[name] = key
		}
	}
	// A purchase's icon by what it bought, where the page's own icons have none for it: the first of each kind.
	for _, p := range s.Purchases {
		kind := purchaseKind(p.Title)
		if out.Icons[kind] != nil {
			continue
		}
		if key := billingPicture(p.Icon, assets); key != nil {
			out.Icons[kind] = key
		}
	}
	for _, m := range s.Methods {
		if key := billingPicture(m.Logo, assets); key != nil {
			out.Logos[m.Kind] = key
		}
	}
	return out, assets, nil
}

// seedBilling stores the sample's billing page and its pictures; it returns how many passes it describes.
func seedBilling(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (int, error) {
	var learner struct {
		BillingHub json.RawMessage `json:"billingHub"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.BillingHub) == 0 {
		return 0, fmt.Errorf("the export has no sample billing page: %v", err)
	}
	var cur exportedBilling
	if err := json.Unmarshal(learner.BillingHub, &cur); err != nil {
		return 0, fmt.Errorf("read the sample billing page: %w", err)
	}
	b, assets, err := billingFromExport(learner.BillingHub, cur.Current.Plan)
	if err != nil {
		return 0, err
	}
	body, err := json.Marshal(b)
	if err != nil {
		return 0, fmt.Errorf("billing content: %w", err)
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, assets); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('billing', $1)
			ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, updated_at = now()`, body); err != nil {
			return fmt.Errorf("billing content: %w", err)
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(b.Plans), nil
}
