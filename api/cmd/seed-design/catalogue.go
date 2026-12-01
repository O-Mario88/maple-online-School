package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path"
	"regexp"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// The design's Explore catalogue (publicPages.catalogue in the sample pages), stored as real catalogue
// items (internal/catalogue) so the app draws Explore from the API exactly as designed. Ratings and
// review counts are counted by the API from learners' reviews, so the design's numbers aren't stored.

type catalogueEntry struct {
	Popularity int32    `json:"popularity"`
	Photo      assetRef `json:"photo"`
	Face       assetRef `json:"face"`
	Kind       string   `json:"kind"`
	Title      string   `json:"title"`
	Board      string   `json:"board"`
	Country    string   `json:"country"`
	Level      string   `json:"level"`
	Subject    string   `json:"subject"`
	Teacher    string   `json:"teacher"`
	PriceUGX   int64    `json:"priceUGX"`
	WasUGX     *int64   `json:"wasUGX"`
	Meta       string   `json:"meta"`
	Tint       string   `json:"tint"`
}

type catalogueRow struct {
	slug, kind, title, board, country, level, subject, teacher, photo, face, meta, tint string
	price                                                                               int64
	was                                                                                 *int64
	popularity                                                                          int32
}

type catalogueSeed struct {
	items  []catalogueRow
	assets map[string]string // site key → image path in the app
}

var notSlug = regexp.MustCompile(`[^a-z0-9]+`)

// slugify is a URL slug for a title: "KCSE Past Papers (2010–2024)" → "kcse-past-papers-2010-2024".
func slugify(title string) string {
	return strings.Trim(notSlug.ReplaceAllString(strings.ToLower(title), "-"), "-")
}

func catalogueFromExport(raw json.RawMessage) (catalogueSeed, error) {
	var entries []catalogueEntry
	if err := json.Unmarshal(raw, &entries); err != nil {
		return catalogueSeed{}, fmt.Errorf("read the sample catalogue: %w", err)
	}
	c := catalogueSeed{assets: map[string]string{}}
	image := func(a assetRef) string {
		key := "explore/" + strings.ToLower(path.Base(a.Path))
		c.assets[key] = a.Path
		return key
	}
	seen := map[string]int{}
	for _, e := range entries {
		slug := slugify(e.Title)
		seen[slug]++
		if n := seen[slug]; n > 1 {
			slug = fmt.Sprintf("%s-%d", slug, n)
		}
		c.items = append(c.items, catalogueRow{
			slug: slug, kind: e.Kind, title: e.Title, board: e.Board, country: e.Country, level: e.Level, subject: e.Subject,
			teacher: e.Teacher, photo: image(e.Photo), face: image(e.Face), meta: e.Meta, tint: e.Tint,
			price: e.PriceUGX, was: e.WasUGX, popularity: e.Popularity,
		})
	}
	return c, nil
}

// seedCatalogue stores the sample catalogue and its images.
func seedCatalogue(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (int, error) {
	var public struct {
		Catalogue json.RawMessage `json:"catalogue"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil || len(public.Catalogue) == 0 {
		return 0, fmt.Errorf("the sample pages have no catalogue (publicPages.catalogue): %v", err)
	}
	c, err := catalogueFromExport(public.Catalogue)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for key, p := range c.assets {
			if !site.ValidAssetKey(key) {
				return fmt.Errorf("image %s makes an invalid site key %q", p, key)
			}
			file, err := assetFile(appRoot, p)
			if err != nil {
				return err
			}
			data, err := os.ReadFile(file)
			if err != nil {
				return fmt.Errorf("image %s: %w", p, err)
			}
			if _, err := tx.Exec(ctx, `INSERT INTO site_assets (key, content_type, bytes) VALUES ($1, $2, $3)
				ON CONFLICT (key) DO UPDATE SET content_type = EXCLUDED.content_type, bytes = EXCLUDED.bytes, updated_at = now()`,
				key, assetContentType(p), data); err != nil {
				return fmt.Errorf("image %s: %w", p, err)
			}
		}
		for _, it := range c.items {
			if _, err := tx.Exec(ctx, `INSERT INTO catalogue_items (slug, kind, title, board, country, level, subject, teacher_name,
				teacher_photo_asset, photo_asset, meta, tint, price_ugx, was_ugx, popularity)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
				it.slug, it.kind, it.title, it.board, it.country, it.level, it.subject, it.teacher,
				it.face, it.photo, it.meta, it.tint, it.price, it.was, it.popularity); err != nil {
				return fmt.Errorf("catalogue item %s: %w", it.title, err)
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(c.items), nil
}
