package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
)

// Global Curriculum & Living Past-Paper Master Taxonomies (commandCenter.curricula): the shared curriculum templates,
// UNEB's subjects with what the subject preview knows about them, UNEB's published versions and the frameworks'
// crests. Each framework's subjects not loaded yet, the copies schools made before Maple kept them, and the tiles'
// totals from before the records are brought forward (maple_brought_forward, page "curricula").

const (
	curriculaForwardPage = "curricula"
	curriculaCrests      = "curricula/"
	// sampleSubjectsOf is the framework whose subjects the sample lists.
	sampleSubjectsOf = "uneb"
)

type exportedCurricula struct {
	Stats []struct {
		Label string `json:"label"`
		Value string `json:"value"`
		Delta string `json:"delta"`
	} `json:"stats"`
	Frameworks []struct {
		ID          string   `json:"id"`
		Short       string   `json:"short"`
		Name        string   `json:"name"`
		Board       string   `json:"board"`
		Crest       assetRef `json:"crest"`
		Subjects    int64    `json:"subjects"`
		Grades      int32    `json:"grades"`
		GradeRange  string   `json:"gradeRange"`
		Schools     int32    `json:"schools"`
		Teachers    int32    `json:"teachers"`
		Papers      int32    `json:"papers"`
		PaperYears  string   `json:"paperYears"`
		Region      string   `json:"region"`
		Description string   `json:"description"`
		Version     int32    `json:"version"`
		Clones      int64    `json:"clones"`
		Active      bool     `json:"active"`
	} `json:"frameworks"`
	UnebSubjects []struct {
		Name      string `json:"name"`
		Category  string `json:"category"`
		Levels    string `json:"levels"`
		Resources int32  `json:"resources"`
		Papers    int32  `json:"papers"`
	} `json:"unebSubjects"`
	Preview map[string]struct {
		About    string   `json:"about"`
		Topics   []string `json:"topics"`
		Schools  int32    `json:"schools"`
		Teachers int32    `json:"teachers"`
	} `json:"preview"`
	Versions []struct {
		V    string `json:"v"`
		Date string `json:"date"`
		By   string `json:"by"`
		Note string `json:"note"`
	} `json:"versions"`
}

type sampleFramework struct {
	Code, Short, Name, Board, CrestKey, CrestPath, GradeRange, PaperYears, Region, Description string
	Grades, Schools, Teachers, Papers, Version, Position                                       int32
	Subjects, Clones                                                                           int64
	Active                                                                                     bool
}

type sampleSubject struct {
	Name, Category, Levels, About string
	Resources, Papers, Position   int32
	Topics                        []string
	Schools, Teachers             *int32
}

type sampleVersion struct {
	Version  int32
	On       time.Time
	By, Note string
}

type curriculaSeed struct {
	Frameworks []sampleFramework
	Subjects   []sampleSubject
	Versions   []sampleVersion
	Figures    command.CurriculaFigures
	// Change is the change in schools using the templates since last term, in percent.
	Change int64
}

// tileCount reads a tile's whole number, like "1,620".
func tileCount(value string) (int64, error) {
	n, err := strconv.ParseInt(strings.ReplaceAll(strings.TrimSpace(value), ",", ""), 10, 64)
	if err != nil {
		return 0, fmt.Errorf("the figure %q: %w", value, err)
	}
	return n, nil
}

func curriculaFromExport(pages pagesExport) (curriculaSeed, error) {
	var center struct {
		Curricula exportedCurricula `json:"curricula"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return curriculaSeed{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	e := center.Curricula
	if len(e.Frameworks) == 0 || len(e.UnebSubjects) == 0 {
		return curriculaSeed{}, errors.New("the sample has no curriculum frameworks or subjects")
	}
	s := curriculaSeed{}
	for i, f := range e.Frameworks {
		crest := ""
		if f.Crest.Path != "" {
			crest = curriculaCrests + strings.ToLower(path.Base(f.Crest.Path))
		}
		s.Frameworks = append(s.Frameworks, sampleFramework{
			Code: f.ID, Short: f.Short, Name: f.Name, Board: f.Board, CrestKey: crest, CrestPath: f.Crest.Path,
			GradeRange: f.GradeRange, PaperYears: f.PaperYears, Region: f.Region, Description: f.Description,
			Grades: f.Grades, Schools: f.Schools, Teachers: f.Teachers, Papers: f.Papers, Version: f.Version,
			Position: int32(i + 1), Subjects: f.Subjects, Clones: f.Clones, Active: f.Active,
		})
		s.Figures.Papers += int64(f.Papers)
	}
	for i, x := range e.UnebSubjects {
		sub := sampleSubject{Name: x.Name, Category: x.Category, Levels: x.Levels, Resources: x.Resources, Papers: x.Papers, Position: int32(i + 1), Topics: []string{}}
		if p, ok := e.Preview[x.Name]; ok {
			schools, teachers := p.Schools, p.Teachers
			sub.About, sub.Topics, sub.Schools, sub.Teachers = p.About, p.Topics, &schools, &teachers
		}
		s.Subjects = append(s.Subjects, sub)
	}
	for _, v := range e.Versions {
		n, err := strconv.ParseInt(strings.TrimPrefix(v.V, "v"), 10, 32)
		if err != nil {
			return curriculaSeed{}, fmt.Errorf("the version %q: %w", v.V, err)
		}
		on, err := time.Parse(schoolDayLayout, v.Date)
		if err != nil {
			return curriculaSeed{}, fmt.Errorf("the version %s's date: %w", v.V, err)
		}
		s.Versions = append(s.Versions, sampleVersion{Version: int32(n), On: on, By: v.By, Note: v.Note})
	}
	return s, curriculaTiles(e, &s)
}

// curriculaTiles reads the tiles the records can't add up yet, and checks the one they can.
func curriculaTiles(e exportedCurricula, s *curriculaSeed) error {
	tiles := map[string]*int64{"Subjects": &s.Figures.Subjects, "Grade/Level Nodes": &s.Figures.GradeNodes, "Schools Using Templates": &s.Figures.SchoolsUsing}
	for _, t := range e.Stats {
		if t.Label == "Past Papers" {
			if n, err := tileCount(t.Value); err != nil || n != s.Figures.Papers {
				return fmt.Errorf("the sample's past papers (%s) aren't its frameworks' %d", t.Value, s.Figures.Papers)
			}
		}
		if t.Label == "Schools Using Templates" {
			change, err := changeOf(strings.Fields(t.Delta + " ")[0])
			if err != nil {
				return err
			}
			s.Change = change
		}
		into, ok := tiles[t.Label]
		if !ok {
			continue
		}
		n, err := tileCount(t.Value)
		if err != nil {
			return err
		}
		*into = n
		delete(tiles, t.Label)
	}
	for label := range tiles {
		return fmt.Errorf("the sample has no %q tile", label)
	}
	return nil
}

// curriculaForward is what the page brings forward so it shows the sample's figures with today's records.
func curriculaForward(s curriculaSeed, rec command.CurriculaPage) map[string]int64 {
	recorded := map[string]command.CurriculumFramework{}
	for _, f := range rec.Frameworks {
		recorded[f.Code] = f
	}
	out := map[string]int64{
		"subjects":             s.Figures.Subjects - rec.Figures.Subjects,
		"grade_nodes":          s.Figures.GradeNodes,
		"schools_using":        s.Figures.SchoolsUsing - rec.Figures.SchoolsUsing,
		"change:schools_using": s.Change,
	}
	for _, f := range s.Frameworks {
		out["subjects:"+f.Code] = f.Subjects - recorded[f.Code].Subjects
		out["clones:"+f.Code] = f.Clones - recorded[f.Code].Clones
	}
	return out
}

func storeFrameworks(ctx context.Context, tx pgx.Tx, s curriculaSeed) (map[string]string, error) {
	crests := map[string]string{}
	for _, f := range s.Frameworks {
		if f.CrestKey != "" {
			crests[f.CrestKey] = f.CrestPath
		}
		if _, err := tx.Exec(ctx, `INSERT INTO command_curriculum_frameworks (code, short, name, board, crest_key, grades, grade_range, schools, teachers,
				papers, paper_years, region, description, version, active, position)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
			ON CONFLICT (code) DO UPDATE SET short = EXCLUDED.short, name = EXCLUDED.name, board = EXCLUDED.board, crest_key = EXCLUDED.crest_key,
				grades = EXCLUDED.grades, grade_range = EXCLUDED.grade_range, schools = EXCLUDED.schools, teachers = EXCLUDED.teachers,
				papers = EXCLUDED.papers, paper_years = EXCLUDED.paper_years, region = EXCLUDED.region, description = EXCLUDED.description,
				version = EXCLUDED.version, active = EXCLUDED.active, position = EXCLUDED.position`,
			f.Code, f.Short, f.Name, f.Board, f.CrestKey, f.Grades, f.GradeRange, f.Schools, f.Teachers, f.Papers, f.PaperYears, f.Region,
			f.Description, f.Version, f.Active, f.Position); err != nil {
			return nil, fmt.Errorf("framework %s: %w", f.Code, err)
		}
	}
	return crests, nil
}

func storeSampleSubjects(ctx context.Context, tx pgx.Tx, s curriculaSeed) error {
	var id int64
	if err := tx.QueryRow(ctx, `SELECT id FROM command_curriculum_frameworks WHERE code = $1`, sampleSubjectsOf).Scan(&id); err != nil {
		return fmt.Errorf("the %s framework: %w", sampleSubjectsOf, err)
	}
	for _, x := range s.Subjects {
		if _, err := tx.Exec(ctx, `INSERT INTO command_framework_subjects (framework_id, name, category, levels, resources, papers, about, topics, schools, teachers, position)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
			ON CONFLICT (framework_id, lower(name)) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category, levels = EXCLUDED.levels,
				resources = EXCLUDED.resources, papers = EXCLUDED.papers, about = EXCLUDED.about, topics = EXCLUDED.topics,
				schools = EXCLUDED.schools, teachers = EXCLUDED.teachers, position = EXCLUDED.position, retired_at = NULL`,
			id, x.Name, x.Category, x.Levels, x.Resources, x.Papers, x.About, x.Topics, x.Schools, x.Teachers, x.Position); err != nil {
			return fmt.Errorf("subject %s: %w", x.Name, err)
		}
	}
	for _, v := range s.Versions {
		if _, err := tx.Exec(ctx, `INSERT INTO command_framework_versions (framework_id, version, published_on, published_by, note) VALUES ($1, $2, $3, $4, $5)
			ON CONFLICT (framework_id, version) DO UPDATE SET published_on = EXCLUDED.published_on, published_by = EXCLUDED.published_by, note = EXCLUDED.note`,
			id, v.Version, v.On, v.By, v.Note); err != nil {
			return fmt.Errorf("version %d: %w", v.Version, err)
		}
	}
	return nil
}

// seedCurricula stores the sample's frameworks, UNEB's subjects and versions, the crests and the page's figures.
func seedCurricula(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (int, error) {
	s, err := curriculaFromExport(pages)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		crests, err := storeFrameworks(ctx, tx, s)
		if err != nil {
			return err
		}
		if err := storeSiteAssets(ctx, tx, appRoot, crests); err != nil {
			return err
		}
		if err := storeSampleSubjects(ctx, tx, s); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = $1`, curriculaForwardPage); err != nil {
			return fmt.Errorf("clear the curricula figures: %w", err)
		}
		rec, err := command.RecordedCurricula(ctx, tx)
		if err != nil {
			return fmt.Errorf("count the curricula: %w", err)
		}
		for measure, amount := range curriculaForward(s, rec) {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, $2, 'all', $3)`,
				curriculaForwardPage, measure, amount); err != nil {
				return fmt.Errorf("bring forward %s: %w", measure, err)
			}
		}
		return nil
	})
	return len(s.Frameworks), err
}
