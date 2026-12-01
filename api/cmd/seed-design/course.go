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
)

// The design's course page (publicPages.coursePage), stored as the page of the catalogue item with the same
// title (the storefront seed creates it, as Ms. Sarah Kimani's course, so her storefront and the course page
// agree): its summary, outline, outcomes, includes, plans, sample quiz and trailer picture, and the reviews
// the design writes out as learners' real reviews. The design's totals, learner count and rating bars are
// not stored: the API counts them.

type courseExport struct {
	Slug     string          `json:"slug"`
	Title    string          `json:"title"`
	Badge    string          `json:"badge"`
	Sub      string          `json:"sub"`
	Hours    int32           `json:"hours"`
	Tags     []string        `json:"tags"`
	Includes []string        `json:"includes"`
	Features json.RawMessage `json:"features"`
	Outcomes json.RawMessage `json:"outcomes"`
	Sample   json.RawMessage `json:"sample"`
	Trailer  struct {
		Photo assetRef `json:"photo"`
	} `json:"trailer"`
	Plans []struct {
		Key      string `json:"key"`
		Label    string `json:"label"`
		PriceUGX int64  `json:"priceUGX"`
		WasUGX   int64  `json:"wasUGX"`
	} `json:"plans"`
	Outline []struct {
		Title       string          `json:"title"`
		Hours       int             `json:"hours"`
		LessonCount int             `json:"lessonCount"`
		Lessons     json.RawMessage `json:"lessons"`
	} `json:"outline"`
	ReviewList []struct {
		Name  string `json:"name"`
		Stars int    `json:"stars"`
		Text  string `json:"text"`
	} `json:"reviewList"`
}

type courseReview struct {
	learner, text string
	stars         int
}

type courseSeed struct {
	slug, title, badge, sub, trailer           string
	hours                                      int32
	tags, includes                             []string
	features, outcomes, outline, sample, plans json.RawMessage
	reviews                                    []courseReview
	assets                                     map[string]string
}

func courseFromExport(raw json.RawMessage) (courseSeed, error) {
	var e courseExport
	if err := json.Unmarshal(raw, &e); err != nil {
		return courseSeed{}, fmt.Errorf("read the sample course: %w", err)
	}
	if e.Slug == "" || e.Title == "" {
		return courseSeed{}, errors.New("the sample course has no slug or title")
	}
	c := courseSeed{
		slug: e.Slug, title: e.Title, badge: e.Badge, sub: e.Sub, hours: e.Hours, tags: e.Tags, includes: e.Includes,
		sample: e.Sample, assets: map[string]string{},
	}
	if e.Trailer.Photo.Path != "" {
		c.trailer = "course/" + strings.ToLower(path.Base(e.Trailer.Photo.Path))
		c.assets[c.trailer] = e.Trailer.Photo.Path
	}
	var err error
	if c.features, err = compactJSON(e.Features); err != nil {
		return courseSeed{}, fmt.Errorf("course features: %w", err)
	}
	if c.outcomes, err = compactJSON(e.Outcomes); err != nil {
		return courseSeed{}, fmt.Errorf("course outcomes: %w", err)
	}
	plans := make([]map[string]any, 0, len(e.Plans))
	for _, p := range e.Plans {
		var was any
		if p.WasUGX > 0 {
			was = p.WasUGX
		}
		plans = append(plans, map[string]any{"key": p.Key, "label": p.Label, "price_ugx": p.PriceUGX, "was_ugx": was})
	}
	modules := make([]map[string]any, 0, len(e.Outline))
	for _, m := range e.Outline {
		lessons := m.Lessons
		if len(lessons) == 0 {
			lessons = json.RawMessage(`[]`)
		}
		modules = append(modules, map[string]any{"title": m.Title, "hours": m.Hours, "lesson_count": m.LessonCount, "lessons": lessons})
	}
	if c.plans, err = json.Marshal(plans); err != nil {
		return courseSeed{}, err
	}
	if c.outline, err = json.Marshal(modules); err != nil {
		return courseSeed{}, err
	}
	if len(c.sample) == 0 {
		c.sample = json.RawMessage(`{"minutes": 0, "questions": []}`)
	}
	for _, r := range e.ReviewList {
		c.reviews = append(c.reviews, courseReview{learner: r.Name, text: r.Text, stars: r.Stars})
	}
	return c, nil
}

// seedCourse stores the sample course page on the catalogue item with its title; it returns the slug.
func seedCourse(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (string, error) {
	var public struct {
		Course json.RawMessage `json:"coursePage"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil || len(public.Course) == 0 {
		return "", fmt.Errorf("the sample pages have no course page (publicPages.coursePage): %v", err)
	}
	c, err := courseFromExport(public.Course)
	if err != nil {
		return "", err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, c.assets); err != nil {
			return err
		}
		var item int64
		if err := tx.QueryRow(ctx, `UPDATE catalogue_items SET slug = $1 WHERE id = (SELECT id FROM catalogue_items WHERE title = $2 ORDER BY id LIMIT 1)
			RETURNING id`, c.slug, c.title).Scan(&item); err != nil {
			return fmt.Errorf("the catalogue item %q (seeded with the storefront): %w", c.title, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO catalogue_course_pages (item_id, badge, sub, tags, hours, trailer_asset, includes, features, outcomes, outline, sample, plans)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
			item, c.badge, c.sub, c.tags, c.hours, nullIfEmpty(c.trailer), c.includes,
			string(c.features), string(c.outcomes), string(c.outline), string(c.sample), string(c.plans)); err != nil {
			return fmt.Errorf("course page: %w", err)
		}
		for _, r := range c.reviews {
			learner, err := upsertPerson(ctx, tx, r.learner, "student")
			if err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `INSERT INTO catalogue_reviews (item_id, learner_id, rating, comment) VALUES ($1, $2, $3, $4)
				ON CONFLICT DO NOTHING`, item, learner, r.stars, r.text); err != nil {
				return fmt.Errorf("review by %s: %w", r.learner, err)
			}
		}
		return nil
	})
	if err != nil {
		return "", err
	}
	return c.slug, nil
}
