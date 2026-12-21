package main

import (
	"encoding/json"
	"fmt"
	"path"

	"github.com/jackc/pgx/v5"
)

// What the sample schools show of their life beyond results (mock learner.schoolProspectus, Edwin's School Connect
// mockups 04, 05 and 18): their words and pictures,
// people, results by grade, campus, yearly fees, sports, clubs and projects, on the School Network's own profiles.

type samplePicture struct {
	Path string `json:"$asset"`
}

// assetKey is where the picture is kept, nil when there is none.
func assetKey(p samplePicture) *string {
	if p.Path == "" {
		return nil
	}
	key := networkPhotos + path.Base(p.Path)
	return &key
}

type sampleProject struct {
	Title      string        `json:"title"`
	Area       string        `json:"area"`
	ClassLabel string        `json:"classLabel"`
	Photo      samplePicture `json:"photo"`
}

type sampleSpace struct {
	Title string        `json:"title"`
	Photo samplePicture `json:"photo"`
}

type sampleGrades struct {
	Candidates   int `json:"candidates"`
	Distinctions int `json:"distinctions"`
	Credits      int `json:"credits"`
	Passes       int `json:"passes"`
}

type sampleFees struct {
	Year  int `json:"year"`
	Lines []struct {
		Label  string `json:"label"`
		Amount int64  `json:"amountUGX"`
	} `json:"lines"`
	Includes string `json:"includes"`
}

type sampleProspectus struct {
	Tagline           string          `json:"tagline"`
	Cover             samplePicture   `json:"cover"`
	SportsPhoto       samplePicture   `json:"sportsPhoto"`
	Teachers          int             `json:"teachers"`
	LearnersBefore    int             `json:"learnersBefore"`
	TeachersBefore    int             `json:"teachersBefore"`
	LearningResources int             `json:"learningResources"`
	Grades            []sampleGrades  `json:"grades"`
	Campus            []sampleSpace   `json:"campus"`
	Fees              sampleFees      `json:"fees"`
	Sports            []string        `json:"sports"`
	Clubs             []string        `json:"clubs"`
	Projects          []sampleProject `json:"projects"`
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

// sampleProspectuses are the sample schools' prospectuses, by School Network slug.
func sampleProspectuses(pages pagesExport) (map[string]sampleProspectus, error) {
	var learner struct {
		Prospectus json.RawMessage `json:"schoolProspectus"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil {
		return nil, fmt.Errorf("the learner's sample: %w", err)
	}
	return prospectusFromExport(learner.Prospectus)
}

// seedProspectus stores each school's prospectus, after the School Network's sample schools. Run again, it leaves the same.
func seedProspectus(s *seeder, pages pagesExport, appRoot string) error {
	list, err := sampleProspectuses(pages)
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
	if err := tx.QueryRow(s.ctx, `UPDATE network_profiles SET teachers = $2, sports = $3, clubs = $4, tagline = $5, cover = $6, sports_photo = $7,
		learners_before = NULLIF($8, 0), teachers_before = NULLIF($9, 0), learning_resources = $10, fees_year = NULLIF($11, 0), fees_include = $12,
		fees_verified_at = COALESCE(fees_verified_at, now()) WHERE slug = $1 RETURNING school_id`,
		slug, p.Teachers, nonNilCodes(p.Sports), nonNilCodes(p.Clubs), p.Tagline, assetKey(p.Cover), assetKey(p.SportsPhoto),
		p.LearnersBefore, p.TeachersBefore, p.LearningResources, p.Fees.Year, p.Fees.Includes).Scan(&school); err != nil {
		return fmt.Errorf("its people and activities: %w", err)
	}
	pictures := map[string]string{}
	keep := func(x samplePicture) *string {
		key := assetKey(x)
		if key != nil {
			pictures[*key] = x.Path
		}
		return key
	}
	keep(p.Cover)
	keep(p.SportsPhoto)
	for i, x := range p.Campus {
		if _, err := tx.Exec(s.ctx, `INSERT INTO network_campus_spaces (school_id, title, photo, position) VALUES ($1, $2, $3, $4)
			ON CONFLICT (school_id, title) DO UPDATE SET photo = EXCLUDED.photo, position = EXCLUDED.position`, school, x.Title, keep(x.Photo), i+1); err != nil {
			return fmt.Errorf("the campus space %q: %w", x.Title, err)
		}
	}
	for i, x := range p.Fees.Lines {
		if _, err := tx.Exec(s.ctx, `INSERT INTO network_fee_lines (school_id, label, amount_ugx, position) VALUES ($1, $2, $3, $4)
			ON CONFLICT (school_id, label) DO UPDATE SET amount_ugx = EXCLUDED.amount_ugx, position = EXCLUDED.position`, school, x.Label, x.Amount, i+1); err != nil {
			return fmt.Errorf("the fee %q: %w", x.Label, err)
		}
	}
	for i, x := range p.Projects {
		if _, err := tx.Exec(s.ctx, `INSERT INTO network_projects (school_id, title, area, class_label, photo, position, published_at)
			VALUES ($1, $2, $3, $4, $5, $6, now())
			ON CONFLICT (school_id, title) DO UPDATE SET area = EXCLUDED.area, class_label = EXCLUDED.class_label,
			  photo = EXCLUDED.photo, position = EXCLUDED.position, updated_at = now()`,
			school, x.Title, x.Area, x.ClassLabel, keep(x.Photo), i+1); err != nil {
			return fmt.Errorf("the project %q: %w", x.Title, err)
		}
	}
	return storeSiteAssets(s.ctx, tx, appRoot, pictures)
}
