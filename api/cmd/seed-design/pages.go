package main

import (
	"context"
	"encoding/json"
	"fmt"
	"mime"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/site"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The sample pages, as the design build draws them, kept in the design database only. The API
// serves them (internal/designpages) when DESIGN_PAGES=true, and the app on this database draws every
// sample page from them, so each one keeps its exact look. They are not part of the API's migrations:
// no other database ever has these tables.
const pagesSchema = `
CREATE TABLE design_pages (
    key         text PRIMARY KEY,
    body        jsonb NOT NULL,
    exported_at timestamptz NOT NULL
);
CREATE TABLE design_assets (
    path         text PRIMARY KEY,
    content_type text NOT NULL,
    body         bytea NOT NULL
);`

// pagesExport is .local/design-pages.json from `npm run design:export`.
type pagesExport struct {
	ExportedAt time.Time                  `json:"exportedAt"`
	Pages      map[string]json.RawMessage `json:"pages"`
	Assets     []string                   `json:"assets"`
	// Art is what each icon image draws instead (the app's vector icon in a tile colour), by its path.
	Art map[string]iconArt `json:"art"`
}

type iconArt struct {
	Icon string `json:"icon"`
	Tone string `json:"tone"`
}

func loadPages(path string) (pagesExport, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return pagesExport{}, fmt.Errorf("read %s (run npm run design:export in mobile/): %w", path, err)
	}
	var p pagesExport
	if err := json.Unmarshal(raw, &p); err != nil {
		return pagesExport{}, fmt.Errorf("read %s: %w", path, err)
	}
	if len(p.Pages) == 0 {
		return pagesExport{}, fmt.Errorf("%s has no sample pages", path)
	}
	return p, nil
}

// assetContentType is the image's media type from its name ("image/png"), or a plain byte stream.
func assetContentType(path string) string {
	if t := mime.TypeByExtension(strings.ToLower(filepath.Ext(path))); t != "" {
		return t
	}
	return "application/octet-stream"
}

// assetFile is where an exported image lives: its path is from the app's folder (mobile/), and it
// must stay inside it.
func assetFile(appRoot, path string) (string, error) {
	clean := filepath.Clean(path)
	if filepath.IsAbs(clean) || clean == ".." || strings.HasPrefix(clean, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("image path %q leaves the app folder", path)
	}
	return filepath.Join(appRoot, clean), nil
}

// storeSiteAssets stores each sample image under its site key (internal/site serves it), replacing
// an image already stored under that key.
func storeSiteAssets(ctx context.Context, tx pgx.Tx, appRoot string, assets map[string]string) error {
	for key, p := range assets {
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
	return nil
}

// seedPages stores every sample page and every image it draws.
func seedPages(ctx context.Context, pool *pgxpool.Pool, pagesPath, appRoot string) (int, int, error) {
	p, err := loadPages(pagesPath)
	if err != nil {
		return 0, 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, pagesSchema); err != nil {
			return fmt.Errorf("create the sample page tables: %w", err)
		}
		for key, body := range p.Pages {
			if _, err := tx.Exec(ctx, `INSERT INTO design_pages (key, body, exported_at) VALUES ($1, $2, $3)`, key, []byte(body), p.ExportedAt); err != nil {
				return fmt.Errorf("sample page %s: %w", key, err)
			}
		}
		for _, path := range p.Assets {
			file, err := assetFile(appRoot, path)
			if err != nil {
				return err
			}
			bytes, err := os.ReadFile(file)
			if err != nil {
				return fmt.Errorf("image %s: %w", path, err)
			}
			if _, err := tx.Exec(ctx, `INSERT INTO design_assets (path, content_type, body) VALUES ($1, $2, $3)`, path, assetContentType(path), bytes); err != nil {
				return fmt.Errorf("image %s: %w", path, err)
			}
		}
		return nil
	})
	if err != nil {
		return 0, 0, err
	}
	return len(p.Pages), len(p.Assets), nil
}
