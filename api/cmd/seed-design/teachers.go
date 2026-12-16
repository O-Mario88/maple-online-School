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

// The design's For Teachers page (publicPages.teachersPage, /teachers), stored as site content
// "teachers" (internal/site/teachers.go) with its hero photo and the teacher's photo as site images.

const teachersPictureDir = "teachers/"

type exportedTestimonial struct {
	Quote    string    `json:"quote"`
	Name     string    `json:"name"`
	Role     string    `json:"role"`
	Photo    *assetRef `json:"photo"`
	Verified bool      `json:"verified"`
}

// exportedTeachers is the sample page as the app draws it.
type exportedTeachers struct {
	Eyebrow     string               `json:"eyebrow"`
	Headline    site.Headline        `json:"headline"`
	Sub         string               `json:"sub"`
	Photo       *assetRef            `json:"photo"`
	Highlights  []string             `json:"highlights"`
	Cta         *site.Link           `json:"cta"`
	Second      *site.Link           `json:"second"`
	Features    []site.Reason        `json:"features"`
	Why         site.Section         `json:"why"`
	Steps       site.Section         `json:"steps"`
	Testimonial *exportedTestimonial `json:"testimonial"`
	Join        site.Join            `json:"join"`
}

// teachersFromExport reads the sample page, and each picture's site key with the app file it comes from.
func teachersFromExport(raw json.RawMessage) (site.StoredTeachers, map[string]string, error) {
	var s exportedTeachers
	if err := json.Unmarshal(raw, &s); err != nil {
		return site.StoredTeachers{}, nil, fmt.Errorf("read the sample teachers page: %w", err)
	}
	if s.Headline.Lead == "" {
		return site.StoredTeachers{}, nil, errors.New("the sample teachers page has no title")
	}
	assets := map[string]string{}
	picture := func(a *assetRef) *string {
		if a == nil || a.Path == "" {
			return nil
		}
		key := teachersPictureDir + strings.ToLower(path.Base(a.Path))
		assets[key] = a.Path
		return &key
	}
	out := site.StoredTeachers{
		Eyebrow: s.Eyebrow, Headline: s.Headline, Sub: s.Sub, Photo: picture(s.Photo), Highlights: s.Highlights,
		Cta: s.Cta, Second: s.Second, Features: s.Features, Why: s.Why, Steps: s.Steps, Join: s.Join,
	}
	if q := s.Testimonial; q != nil {
		out.Testimonial = &site.StoredTestimonial{Quote: q.Quote, Name: q.Name, Role: q.Role, Photo: picture(q.Photo), Verified: q.Verified}
	}
	return out, assets, nil
}

// seedTeachers stores the sample's For Teachers page and its pictures; it returns how many steps it lists.
func seedTeachers(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (int, error) {
	var public struct {
		TeachersPage json.RawMessage `json:"teachersPage"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil || len(public.TeachersPage) == 0 {
		return 0, fmt.Errorf("the export has no sample teachers page: %v", err)
	}
	p, assets, err := teachersFromExport(public.TeachersPage)
	if err != nil {
		return 0, err
	}
	body, err := json.Marshal(p)
	if err != nil {
		return 0, fmt.Errorf("teachers content: %w", err)
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, assets); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('teachers', $1)
			ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, updated_at = now()`, body); err != nil {
			return fmt.Errorf("teachers content: %w", err)
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(p.Steps.Items), nil
}
