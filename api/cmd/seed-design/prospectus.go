package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"fmt"
	"maps"
	"path"
	"slices"
	"strings"
	"time"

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
	// MeanGrade and TransitionPct are left out where the sample doesn't have them.
	MeanGrade     string   `json:"meanGrade"`
	TransitionPct *float64 `json:"transitionPct"`
}

// sampleResource is a file the school shares; the seeder makes the file.
type sampleResource struct {
	Title     string    `json:"title"`
	FileName  string    `json:"fileName"`
	UpdatedAt time.Time `json:"updatedAt"`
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
	Tagline           string           `json:"tagline"`
	Cover             samplePicture    `json:"cover"`
	SportsPhoto       samplePicture    `json:"sportsPhoto"`
	Teachers          int              `json:"teachers"`
	LearnersBefore    int              `json:"learnersBefore"`
	TeachersBefore    int              `json:"teachersBefore"`
	LearningResources int              `json:"learningResources"`
	Grades            []sampleGrades   `json:"grades"`
	Campus            []sampleSpace    `json:"campus"`
	Fees              sampleFees       `json:"fees"`
	Sports            []string         `json:"sports"`
	Clubs             []string         `json:"clubs"`
	Projects          []sampleProject  `json:"projects"`
	Resources         []sampleResource `json:"resources"`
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
	var owner int64
	if err := s.pool.QueryRow(s.ctx, `SELECT id FROM accounts_user WHERE email = $1`, s.accountEmails["admin"]).Scan(&owner); err != nil {
		return fmt.Errorf("maple's administrator: %w", err)
	}
	return pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		for _, slug := range slices.Sorted(maps.Keys(list)) {
			p := list[slug]
			school, err := storeProspectus(s, tx, appRoot, slug, p)
			if err == nil {
				err = storeResources(s, tx, school, owner, p.Resources)
			}
			if err != nil {
				return fmt.Errorf("the prospectus of %s: %w", slug, err)
			}
		}
		return nil
	})
}

func storeProspectus(s *seeder, tx pgx.Tx, appRoot, slug string, p sampleProspectus) (int64, error) {
	var school int64
	if err := tx.QueryRow(s.ctx, `UPDATE network_profiles SET teachers = $2, sports = $3, clubs = $4, tagline = $5, cover = $6, sports_photo = $7,
		learners_before = NULLIF($8, 0), teachers_before = NULLIF($9, 0), learning_resources = $10, fees_year = NULLIF($11, 0), fees_include = $12,
		fees_verified_at = COALESCE(fees_verified_at, now()) WHERE slug = $1 RETURNING school_id`,
		slug, p.Teachers, nonNilCodes(p.Sports), nonNilCodes(p.Clubs), p.Tagline, assetKey(p.Cover), assetKey(p.SportsPhoto),
		p.LearnersBefore, p.TeachersBefore, p.LearningResources, p.Fees.Year, p.Fees.Includes).Scan(&school); err != nil {
		return 0, fmt.Errorf("its people and activities: %w", err)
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
			return 0, fmt.Errorf("the campus space %q: %w", x.Title, err)
		}
	}
	for i, x := range p.Fees.Lines {
		if _, err := tx.Exec(s.ctx, `INSERT INTO network_fee_lines (school_id, label, amount_ugx, position) VALUES ($1, $2, $3, $4)
			ON CONFLICT (school_id, label) DO UPDATE SET amount_ugx = EXCLUDED.amount_ugx, position = EXCLUDED.position`, school, x.Label, x.Amount, i+1); err != nil {
			return 0, fmt.Errorf("the fee %q: %w", x.Label, err)
		}
	}
	for i, x := range p.Projects {
		if _, err := tx.Exec(s.ctx, `INSERT INTO network_projects (school_id, title, area, class_label, photo, position, published_at)
			VALUES ($1, $2, $3, $4, $5, $6, now())
			ON CONFLICT (school_id, title) DO UPDATE SET area = EXCLUDED.area, class_label = EXCLUDED.class_label,
			  photo = EXCLUDED.photo, position = EXCLUDED.position, updated_at = now()`,
			school, x.Title, x.Area, x.ClassLabel, keep(x.Photo), i+1); err != nil {
			return 0, fmt.Errorf("the project %q: %w", x.Title, err)
		}
	}
	return school, storeSiteAssets(s.ctx, tx, appRoot, pictures)
}

// resourceFile makes a sample file: a one-page PDF, inside a ZIP when its name says so.
func resourceFile(school string, x sampleResource) ([]byte, string, error) {
	pdf := samplePagePDF(x.Title, school)
	ext := path.Ext(x.FileName)
	switch ext {
	case ".pdf":
		return pdf, "application/pdf", nil
	case ".zip":
		var out bytes.Buffer
		z := zip.NewWriter(&out)
		w, err := z.Create(strings.TrimSuffix(x.FileName, ext) + ".pdf")
		if err != nil {
			return nil, "", err
		}
		if _, err := w.Write(pdf); err != nil {
			return nil, "", err
		}
		if err := z.Close(); err != nil {
			return nil, "", err
		}
		return out.Bytes(), "application/zip", nil
	default:
		return nil, "", fmt.Errorf("%s is neither a PDF nor a ZIP", x.FileName)
	}
}

// storeResources keeps the files the school shares, in the sample's order.
func storeResources(s *seeder, tx pgx.Tx, school, owner int64, list []sampleResource) error {
	if len(list) == 0 {
		return nil
	}
	var name string
	if err := tx.QueryRow(s.ctx, `SELECT name FROM institutions_institution WHERE id = $1`, school).Scan(&name); err != nil {
		return fmt.Errorf("its name: %w", err)
	}
	blobs := mediaBlobs()
	for i, x := range list {
		data, kind, err := resourceFile(name, x)
		if err != nil {
			return fmt.Errorf("the file %q: %w", x.Title, err)
		}
		id, err := storeBytes(s.ctx, tx, blobs, owner, data, kind)
		if err != nil {
			return fmt.Errorf("the file %q: %w", x.Title, err)
		}
		if _, err := tx.Exec(s.ctx, `INSERT INTO network_resources (school_id, title, media, file_name, position, updated_at) VALUES ($1, $2, $3, $4, $5, $6)
			ON CONFLICT (school_id, title) DO UPDATE SET media = EXCLUDED.media, file_name = EXCLUDED.file_name, position = EXCLUDED.position,
			  updated_at = EXCLUDED.updated_at`, school, x.Title, id, x.FileName, i+1, x.UpdatedAt); err != nil {
			return fmt.Errorf("the file %q: %w", x.Title, err)
		}
	}
	return nil
}
