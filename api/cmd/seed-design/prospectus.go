package main

import (
	"encoding/json"
	"fmt"
	"path"

	"github.com/jackc/pgx/v5"
)

// What the sample schools show of their life beyond results (mock learner.schoolProspectus, Edwin's School Connect
// mockups 04, 05 and 18): their teachers, sports, clubs and projects, on the School Network's own profiles.

type sampleProject struct {
	Title      string `json:"title"`
	Area       string `json:"area"`
	ClassLabel string `json:"classLabel"`
	Photo      struct {
		Path string `json:"$asset"`
	} `json:"photo"`
}

// photoKey is where the project's picture is kept, nil when it has none.
func (p sampleProject) photoKey() *string {
	if p.Photo.Path == "" {
		return nil
	}
	key := networkPhotos + path.Base(p.Photo.Path)
	return &key
}

type sampleProspectus struct {
	Teachers int             `json:"teachers"`
	Sports   []string        `json:"sports"`
	Clubs    []string        `json:"clubs"`
	Projects []sampleProject `json:"projects"`
}

func prospectusFromExport(raw json.RawMessage) (map[string]sampleProspectus, error) {
	var list map[string]sampleProspectus
	if len(raw) == 0 {
		return nil, fmt.Errorf("the export has no school prospectus sample")
	}
	if err := json.Unmarshal(raw, &list); err != nil {
		return nil, fmt.Errorf("the school prospectus sample: %w", err)
	}
	for slug, p := range list {
		if p.Teachers <= 0 {
			return nil, fmt.Errorf("the prospectus of %s has no teachers", slug)
		}
	}
	return list, nil
}

// seedProspectus stores each school's prospectus, after the School Network's sample schools. Run again, it leaves the same.
func seedProspectus(s *seeder, pages pagesExport, appRoot string) error {
	var learner struct {
		Prospectus json.RawMessage `json:"schoolProspectus"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil {
		return fmt.Errorf("the learner's sample: %w", err)
	}
	list, err := prospectusFromExport(learner.Prospectus)
	if err != nil {
		return err
	}
	return pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		for slug, p := range list {
			if err := storeProspectus(s, tx, appRoot, slug, p); err != nil {
				return fmt.Errorf("the prospectus of %s: %w", slug, err)
			}
		}
		return nil
	})
}

func storeProspectus(s *seeder, tx pgx.Tx, appRoot, slug string, p sampleProspectus) error {
	var school int64
	if err := tx.QueryRow(s.ctx, `UPDATE network_profiles SET teachers = $2, sports = $3, clubs = $4 WHERE slug = $1 RETURNING school_id`,
		slug, p.Teachers, nonNilCodes(p.Sports), nonNilCodes(p.Clubs)).Scan(&school); err != nil {
		return fmt.Errorf("its people and activities: %w", err)
	}
	for i, x := range p.Projects {
		key := x.photoKey()
		if key != nil {
			if err := storeSiteAssets(s.ctx, tx, appRoot, map[string]string{*key: x.Photo.Path}); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(s.ctx, `INSERT INTO network_projects (school_id, title, area, class_label, photo, position, published_at)
			VALUES ($1, $2, $3, $4, $5, $6, now())
			ON CONFLICT (school_id, title) DO UPDATE SET area = EXCLUDED.area, class_label = EXCLUDED.class_label,
			  photo = EXCLUDED.photo, position = EXCLUDED.position, updated_at = now()`,
			school, x.Title, x.Area, x.ClassLabel, key, i+1); err != nil {
			return fmt.Errorf("the project %q: %w", x.Title, err)
		}
	}
	return nil
}
