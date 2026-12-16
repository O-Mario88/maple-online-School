package curriculum

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Programme is a country's national curriculum: its levels, the subjects each
// class offers (and which are compulsory), and the rules for choosing them.
// Schools start from it when they set up.
type Programme struct {
	Country string           `json:"country"`
	Tracks  []ProgrammeTrack `json:"tracks"`
}

type ProgrammeTrack struct {
	ID     int64             `json:"id"`
	Name   string            `json:"name"`
	Levels []ProgrammeLevel  `json:"levels"`
	Rules  []json.RawMessage `json:"rules"`
	// Sources are the documents that serve every level, such as NCDC's translation guidelines.
	Sources []SourceDocument `json:"sources"`
}

type ProgrammeLevel struct {
	ID      int64            `json:"id"`
	Name    string           `json:"name"`
	Classes []ProgrammeClass `json:"classes"`
	// Curriculum is the level's approved curriculum version and its framework, null when none is recorded.
	Curriculum *LevelCurriculum `json:"curriculum"`
	// Sources are the level's documents, held and awaited (docs/curriculum-ncdc.md, N2).
	Sources []SourceDocument `json:"sources"`
	// Assessment is the level's end-of-cycle assessment by subject, null when none is recorded. It may come from a
	// draft version that is not yet the level's curriculum.
	Assessment *LevelAssessment `json:"assessment"`
}

// LevelCurriculum is an education level's curriculum version (migration 00051): what learners call it, who sets
// and examines it, how far it is approved, the document it comes from and its framework elements.
type LevelCurriculum struct {
	ID           int64  `json:"id"`
	Name         string `json:"name"`
	ShortName    string `json:"short_name"`
	VersionLabel string `json:"version_label"`
	Status       string `json:"status"`
	// Basis says whose curriculum this is: official (the authority's own) or maple_adaptation (Maple's adaptation of
	// the authority's documents, docs/curriculum-primary.md), which is never shown as official.
	Basis               string             `json:"basis"`
	CurriculumAuthority string             `json:"curriculum_authority"`
	ExamAuthority       string             `json:"exam_authority"`
	Qualification       string             `json:"qualification"`
	EffectiveDate       *string            `json:"effective_date"`
	Source              *CurriculumSource  `json:"source"`
	Elements            []FrameworkElement `json:"elements"`
}

// CurriculumSource is the document a curriculum version comes from.
type CurriculumSource struct {
	Title     string `json:"title"`
	Authority string `json:"authority"`
	Year      *int32 `json:"year"`
	ISBN      string `json:"isbn"`
	Status    string `json:"status"`
}

// FrameworkElement is a Key Learning Outcome, generic skill, value or cross-cutting issue, with the source pages.
type FrameworkElement struct {
	ID         int64    `json:"id"`
	Kind       string   `json:"kind"`
	Code       string   `json:"code"`
	Name       string   `json:"name"`
	Summary    string   `json:"summary"`
	Indicators []string `json:"indicators"`
	Assessed   bool     `json:"assessed"`
	Pages      string   `json:"pages"`
	// Source names the document the pages are in when it is not the curriculum's own source (the Advanced Secondary
	// elements are in the 2025 syllabuses, not the Assessment Framework); empty otherwise.
	Source string `json:"source"`
}

type ProgrammeClass struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Grade int32  `json:"grade"`
	// Exam is the national assessment the class leads to, such as KJSEA; empty where none is recorded.
	Exam     string           `json:"exam"`
	Subjects []OfferedSubject `json:"subjects"`
}

type OfferedSubject struct {
	ID         int64  `json:"id"`
	Code       string `json:"code"`
	Name       string `json:"name"`
	Compulsory bool   `json:"compulsory"`
}

func (s *PostgresStore) Programme(ctx context.Context, country string) (Programme, error) {
	rows, err := s.q.ProgrammeRows(ctx, country)
	if err != nil {
		return Programme{}, fmt.Errorf("programme rows: %w", err)
	}
	if len(rows) == 0 {
		return Programme{}, ErrNotFound
	}
	rules, err := s.q.ProgrammeRules(ctx, country)
	if err != nil {
		return Programme{}, fmt.Errorf("programme rules: %w", err)
	}
	p := buildProgramme(country, rows, rules)
	versions, err := s.q.ProgrammeFrameworks(ctx, country)
	if err != nil {
		return Programme{}, fmt.Errorf("programme frameworks: %w", err)
	}
	elements, err := s.q.ProgrammeFrameworkElements(ctx, country)
	if err != nil {
		return Programme{}, fmt.Errorf("programme framework elements: %w", err)
	}
	attachCurricula(&p, versions, elements)
	sources, err := s.q.ProgrammeSources(ctx, country)
	if err != nil {
		return Programme{}, fmt.Errorf("programme sources: %w", err)
	}
	attachSources(&p, sources)
	assessments, err := s.q.ProgrammeAssessments(ctx, country)
	if err != nil {
		return Programme{}, fmt.Errorf("programme assessments: %w", err)
	}
	constructs, err := s.q.ProgrammeConstructs(ctx, country)
	if err != nil {
		return Programme{}, fmt.Errorf("programme constructs: %w", err)
	}
	attachAssessments(&p, assessments, constructs)
	return p, nil
}

// attachCurricula gives each level its curriculum version: the active one, else the newest approved one.
func attachCurricula(p *Programme, versions []dbgen.ProgrammeFrameworksRow, elements []dbgen.ProgrammeFrameworkElementsRow) {
	byVersion := map[int64][]FrameworkElement{}
	for _, e := range elements {
		indicators := e.Indicators
		if indicators == nil {
			indicators = []string{}
		}
		byVersion[e.VersionID] = append(byVersion[e.VersionID], FrameworkElement{ID: e.ID, Kind: e.Kind, Code: e.Code, Name: e.Name,
			Summary: e.Summary, Indicators: indicators, Assessed: e.Assessed, Pages: e.Pages, Source: e.SourceTitle})
	}
	chosen := map[int64]dbgen.ProgrammeFrameworksRow{}
	for _, v := range versions {
		if cur, ok := chosen[v.LevelID]; !ok || cur.Status != "active" {
			chosen[v.LevelID] = v
		}
	}
	for ti := range p.Tracks {
		for li := range p.Tracks[ti].Levels {
			level := &p.Tracks[ti].Levels[li]
			if v, ok := chosen[level.ID]; ok {
				level.Curriculum = levelCurriculum(v, byVersion[v.ID])
			}
		}
	}
}

func levelCurriculum(v dbgen.ProgrammeFrameworksRow, elements []FrameworkElement) *LevelCurriculum {
	if elements == nil {
		elements = []FrameworkElement{}
	}
	c := &LevelCurriculum{ID: v.ID, Name: v.DisplayName, ShortName: v.ShortName, VersionLabel: v.VersionLabel, Status: v.Status, Basis: v.Basis,
		CurriculumAuthority: v.CurriculumAuthority, ExamAuthority: v.ExamAuthority, Qualification: v.Qualification, Elements: elements}
	if v.EffectiveDate.Valid {
		d := v.EffectiveDate.Time.Format(time.DateOnly)
		c.EffectiveDate = &d
	}
	if v.SourceTitle != "" {
		src := &CurriculumSource{Title: v.SourceTitle, Authority: v.SourceAuthority, ISBN: v.SourceIsbn, Status: v.SourceStatus}
		if v.SourceYear.Valid {
			y := v.SourceYear.Int32
			src.Year = &y
		}
		c.Source = src
	}
	return c
}

// buildProgramme groups rows (ordered by track, then grade) into tracks,
// levels and classes. Levels appear in the order of their youngest class.
func buildProgramme(country string, rows []dbgen.ProgrammeRowsRow, rules []dbgen.ProgrammeRulesRow) Programme {
	p := Programme{Country: country, Tracks: []ProgrammeTrack{}}
	trackIdx := map[int64]int{}
	levelIdx := map[int64]int{}
	classIdx := map[int64]int{}
	for _, r := range rows {
		ti, ok := trackIdx[r.TrackID]
		if !ok {
			ti = len(p.Tracks)
			trackIdx[r.TrackID] = ti
			p.Tracks = append(p.Tracks, ProgrammeTrack{ID: r.TrackID, Name: r.TrackName, Levels: []ProgrammeLevel{}, Rules: []json.RawMessage{},
				Sources: []SourceDocument{}})
		}
		track := &p.Tracks[ti]
		li, ok := levelIdx[r.LevelID]
		if !ok {
			li = len(track.Levels)
			levelIdx[r.LevelID] = li
			track.Levels = append(track.Levels, ProgrammeLevel{ID: r.LevelID, Name: r.LevelName, Classes: []ProgrammeClass{},
				Sources: []SourceDocument{}})
		}
		level := &track.Levels[li]
		ci, ok := classIdx[r.ClassID]
		if !ok {
			ci = len(level.Classes)
			classIdx[r.ClassID] = ci
			level.Classes = append(level.Classes, ProgrammeClass{ID: r.ClassID, Name: r.ClassName, Grade: r.Grade, Exam: r.Exam, Subjects: []OfferedSubject{}})
		}
		if r.SubjectID == 0 {
			continue
		}
		class := &level.Classes[ci]
		class.Subjects = append(class.Subjects, OfferedSubject{ID: r.SubjectID, Code: r.SubjectCode, Name: r.SubjectName, Compulsory: r.Compulsory})
	}
	for _, r := range rules {
		if ti, ok := trackIdx[r.TrackID]; ok {
			p.Tracks[ti].Rules = append(p.Tracks[ti].Rules, json.RawMessage(r.RulePayload))
		}
	}
	return p
}
