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

// The design's For Schools page (publicPages.schoolsPage, /schools), stored as site content "schools"
// (internal/site/schools.go) with its hero and note as site images. The plans' prices stay with the
// plans on sale; the sample schemes of work become the design curriculum's topics and objectives, which
// is where the real page reads them from. Run after the learner course, whose P7 topics it shares.

const schoolsPictureDir = "schools/"

type exportedSchemeTopic struct {
	Position   int32    `json:"position"`
	Title      string   `json:"title"`
	Objectives []string `json:"objectives"`
}

type exportedScheme struct {
	Track     string                `json:"track"`
	Level     string                `json:"level"`
	ClassName string                `json:"className"`
	Subject   string                `json:"subject"`
	Topics    []exportedSchemeTopic `json:"topics"`
}

type exportedCalculator struct {
	Title         string `json:"title"`
	Sub           string `json:"sub"`
	StudentsLabel string `json:"studentsLabel"`
	Students      int    `json:"students"`
	Button        string `json:"button"`
	Note          string `json:"note"`
	ResultsTitle  string `json:"resultsTitle"`
	NoStudents    string `json:"noStudents"`
	PerLearner    string `json:"perLearner"`
}

// exportedResultsWords is the sample's results card words (publicPages.schoolResultsWords): the API works
// the figures out from the records (school_results.go seeds the cohort's).
type exportedResultsWords struct {
	site.StoredResults
	BasisOne string `json:"basisOne"`
}

type exportedPreview struct {
	site.SchoolsPreview
	SchemeLabel string `json:"schemeLabel"`
}

type exportedTrusted struct {
	site.StoredTrusted
	ViewAll *site.SiteLink `json:"viewAll"`
}

type exportedSchools struct {
	site.StoredSchools
	Photo      *assetRef          `json:"photo"`
	Note       *assetRef          `json:"note"`
	Calculator exportedCalculator `json:"calculator"`
	Schemes    []exportedScheme   `json:"schemes"`
	Preview    exportedPreview    `json:"preview"`
	PhotoLabel string             `json:"photoLabel"`
	Trusted    exportedTrusted    `json:"trusted"`
}

// schoolsFromExport reads the sample: the page's words with its results card's, its schemes and its
// pictures' keys with the app files they come from. The trusted strip's and results card's figures and
// items aren't stored: the API reads them from the curriculum, the network and schools' records.
func schoolsFromExport(raw, resultsWords json.RawMessage) (site.StoredSchools, []exportedScheme, map[string]string, error) {
	var s exportedSchools
	if err := json.Unmarshal(raw, &s); err != nil {
		return site.StoredSchools{}, nil, nil, fmt.Errorf("read the sample schools page: %w", err)
	}
	var results exportedResultsWords
	if err := json.Unmarshal(resultsWords, &results); err != nil || results.Title == "" {
		return site.StoredSchools{}, nil, nil, fmt.Errorf("the sample results card has no words (publicPages.schoolResultsWords): %v", err)
	}
	if s.Title == "" {
		return site.StoredSchools{}, nil, nil, errors.New("the sample schools page has no title")
	}
	if len(s.Schemes) == 0 {
		return site.StoredSchools{}, nil, nil, errors.New("the sample schools page has no schemes of work")
	}
	for _, sc := range s.Schemes {
		if len(sc.Topics) == 0 {
			return site.StoredSchools{}, nil, nil, fmt.Errorf("the sample scheme %s %s has no topics", sc.ClassName, sc.Subject)
		}
	}
	out := s.StoredSchools
	c := s.Calculator
	out.Calculator = site.SchoolsCalculator{Title: c.Title, Sub: c.Sub, StudentsLabel: c.StudentsLabel, Students: c.Students, Button: c.Button,
		Note: c.Note, ResultsTitle: c.ResultsTitle, NoStudents: c.NoStudents, PerLearner: c.PerLearner}
	out.Results = results.StoredResults
	out.Results.BasisOne = results.BasisOne
	out.Preview = s.Preview.SchoolsPreview
	out.Preview.SchemeLabel = s.Preview.SchemeLabel
	out.PhotoLabel = s.PhotoLabel
	out.Trusted = s.Trusted.StoredTrusted
	out.Trusted.ViewAll = s.Trusted.ViewAll
	assets := map[string]string{}
	picture := func(ref *assetRef) *string {
		if ref == nil || ref.Path == "" {
			return nil
		}
		key := schoolsPictureDir + strings.ToLower(path.Base(ref.Path))
		assets[key] = ref.Path
		return &key
	}
	out.Photo, out.Note = picture(s.Photo), picture(s.Note)
	return out, s.Schemes, assets, nil
}

// storeScheme adds a sample scheme to the design curriculum: each topic its class and subject don't
// have yet, and the objectives of each topic that has none in the track's active version.
func storeScheme(ctx context.Context, tx pgx.Tx, sc exportedScheme) error {
	var level, subject, version int64
	err := tx.QueryRow(ctx, `SELECT cl.id, v.id FROM curriculum_classlevel cl
		JOIN curriculum_educationlevel el ON el.id = cl.level_id
		JOIN curriculum_curriculumtrack tr ON tr.id = el.track_id
		JOIN curriculum_curriculumversion v ON v.track_id = tr.id AND v.is_active AND v.education_level_id IS NULL
		WHERE cl.name = $1 AND el.name = $2 AND tr.name = $3 ORDER BY cl.id, v.id LIMIT 1`, sc.ClassName, sc.Level, sc.Track).Scan(&level, &version)
	if err != nil {
		return fmt.Errorf("the class %s (%s, %s) with an active curriculum version: %w", sc.ClassName, sc.Level, sc.Track, err)
	}
	if err := tx.QueryRow(ctx, `SELECT id FROM curriculum_subject WHERE name = $1 ORDER BY id LIMIT 1`, sc.Subject).Scan(&subject); err != nil {
		return fmt.Errorf("the subject %s: %w", sc.Subject, err)
	}
	inSyllabus, err := syllabusTopics(ctx, tx, level, subject)
	if err != nil {
		return err
	}
	for _, t := range sc.Topics {
		if err := checkSchemeTopic(sc.ClassName+" "+sc.Subject, inSyllabus, t); err != nil {
			return err
		}
		if len(inSyllabus) > 0 {
			continue // the topic and its objectives are the syllabus's, which the import stored
		}
		if err := storeSchemeTopic(ctx, tx, level, subject, version, t); err != nil {
			return err
		}
	}
	return nil
}

// syllabusTopics are the topics a class and subject have from an imported syllabus, by name, each with the objective
// the schools page shows first: the first in an active version of the class's track (SiteSchemeTopics). A class and
// subject with no syllabus has none.
func syllabusTopics(ctx context.Context, tx pgx.Tx, level, subject int64) (map[string]string, error) {
	rows, err := tx.Query(ctx, `SELECT t.name, coalesce((SELECT tc.description FROM curriculum_topiccompetency tc
			JOIN curriculum_curriculumversion v ON v.id = tc.curriculum_version_id AND v.is_active
			JOIN curriculum_educationlevel el ON el.track_id = v.track_id
			JOIN curriculum_classlevel cl ON cl.level_id = el.id AND cl.id = t.class_level_id
			WHERE tc.topic_id = t.id ORDER BY tc.id LIMIT 1), '')
		FROM curriculum_topic t WHERE t.class_level_id = $1 AND t.subject_id = $2 AND coalesce(t.code, '') <> ''`, level, subject)
	if err != nil {
		return nil, fmt.Errorf("the syllabus's topics: %w", err)
	}
	out := map[string]string{}
	var name, first string
	if _, err := pgx.ForEachRow(rows, []any{&name, &first}, func() error {
		out[name] = first
		return nil
	}); err != nil {
		return nil, fmt.Errorf("the syllabus's topics: %w", err)
	}
	return out, nil
}

// checkSchemeTopic refuses a sample topic that clashes with the syllabus its class and subject are imported from:
// the real page shows the syllabus's topics, so the sample must name one of them and its first objective, and a
// sample topic the syllabus has not would be stored beside them as if it were the syllabus's. The fix is to align
// the sample (mobile/src/mock/schools-page.ts), never the syllabus.
func checkSchemeTopic(class string, inSyllabus map[string]string, t exportedSchemeTopic) error {
	if len(inSyllabus) == 0 {
		return nil
	}
	first, ok := inSyllabus[t.Title]
	if !ok {
		return fmt.Errorf("the sample scheme's topic %q is not a topic of the syllabus %s follows: align the sample", t.Title, class)
	}
	if len(t.Objectives) == 0 || t.Objectives[0] != first {
		return fmt.Errorf("the sample scheme's topic %q: its first objective must be the syllabus's, %q: align the sample", t.Title, first)
	}
	return nil
}

func storeSchemeTopic(ctx context.Context, tx pgx.Tx, level, subject, version int64, t exportedSchemeTopic) error {
	var topic int64
	err := tx.QueryRow(ctx, `SELECT id FROM curriculum_topic WHERE class_level_id = $1 AND subject_id = $2 AND name = $3 ORDER BY id LIMIT 1`,
		level, subject, t.Title).Scan(&topic)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ($1, $2, $3, $4) RETURNING id`,
			t.Title, t.Position, level, subject).Scan(&topic)
	}
	if err != nil {
		return fmt.Errorf("the topic %s: %w", t.Title, err)
	}
	var has bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM curriculum_topiccompetency WHERE topic_id = $1 AND curriculum_version_id = $2)`,
		topic, version).Scan(&has); err != nil {
		return fmt.Errorf("the objectives of %s: %w", t.Title, err)
	}
	if has {
		return nil
	}
	for _, o := range t.Objectives {
		if _, err := tx.Exec(ctx, `INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id) VALUES ($1, $2, $3)`,
			o, version, topic); err != nil {
			return fmt.Errorf("an objective of %s: %w", t.Title, err)
		}
	}
	return nil
}

// seedSchools stores the sample's For Schools page, its pictures and its schemes; it returns how many
// schemes of work it stored.
func seedSchools(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (int, error) {
	var public struct {
		SchoolsPage  json.RawMessage `json:"schoolsPage"`
		ResultsWords json.RawMessage `json:"schoolResultsWords"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil || len(public.SchoolsPage) == 0 {
		return 0, fmt.Errorf("the export has no sample schools page: %v", err)
	}
	s, schemes, assets, err := schoolsFromExport(public.SchoolsPage, public.ResultsWords)
	if err != nil {
		return 0, err
	}
	body, err := json.Marshal(s)
	if err != nil {
		return 0, fmt.Errorf("schools content: %w", err)
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, assets); err != nil {
			return err
		}
		for _, sc := range schemes {
			if err := storeScheme(ctx, tx, sc); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('schools', $1)
			ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, updated_at = now()`, body); err != nil {
			return fmt.Errorf("schools content: %w", err)
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(schemes), nil
}
