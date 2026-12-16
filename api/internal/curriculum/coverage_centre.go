package curriculum

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The Coverage Centre (docs/curriculum-ncdc.md): every class Maple teaches, Primary 4 to Senior 6, summed from the
// same matrix a class's coverage uses (7a). A class is judged by its learning outcomes, never by how many resources
// it has, and the gaps are the topics still missing each kind of resource, which the content queue (7b) fills.

// defaultCoverageCurriculum is the curriculum the centre covers when none is named.
const defaultCoverageCurriculum = "UG_CBC"

// CoverageCentre is Maple's coverage across every class it teaches in one curriculum.
type CoverageCentre struct {
	Classes         []ClassCoverageTotal `json:"classes"`
	Topics          int                  `json:"topics"`
	Outcomes        int                  `json:"outcomes"`
	OutcomesCovered int                  `json:"outcomes_covered"`
	Gaps            []CoverageGap        `json:"gaps"`
}

// ClassCoverageTotal is one class: its topics, its outcomes on its curriculum, and how many of those Maple teaches,
// practises or assesses with a counted resource. A class whose level has no approved curriculum has none.
type ClassCoverageTotal struct {
	ID              int64  `json:"id"`
	Name            string `json:"name"`
	LevelID         int64  `json:"level_id"`
	HasCurriculum   bool   `json:"has_curriculum"`
	Curriculum      string `json:"curriculum"`
	Topics          int    `json:"topics"`
	Outcomes        int    `json:"outcomes"`
	OutcomesCovered int    `json:"outcomes_covered"`
}

// CoverageGap is how many topics still miss a kind of resource (a kind marked not applicable is never missing).
type CoverageGap struct {
	Kind    string `json:"kind"`
	Missing int    `json:"missing"`
}

func (h *CoverageHandler) centre(w http.ResponseWriter, r *http.Request) {
	code := r.URL.Query().Get("curriculum")
	if code == "" {
		code = defaultCoverageCurriculum
	}
	out, err := h.store.centre(r.Context(), code)
	h.write(w, http.StatusOK, out, err)
}

// centre sums the classes of one curriculum, named by its code or an old name; an unknown one is errNoCoverage.
func (s *coverageStore) centre(ctx context.Context, curriculum string) (*CoverageCentre, error) {
	q := dbgen.New(s.pool)
	track, err := q.CurriculumByCode(ctx, curriculum)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNoCoverage
	}
	if err != nil {
		return nil, fmt.Errorf("find the curriculum: %w", err)
	}
	classes, err := q.CurriculumClassLevels(ctx, track.ID)
	if err != nil {
		return nil, fmt.Errorf("read the classes: %w", err)
	}
	missing := map[string]int{}
	out := &CoverageCentre{Classes: make([]ClassCoverageTotal, 0, len(classes)), Gaps: make([]CoverageGap, 0, len(coverageKinds))}
	for _, c := range classes {
		total, err := s.classTotal(ctx, q, c, missing)
		if err != nil {
			return nil, err
		}
		out.Classes = append(out.Classes, total)
		out.Topics += total.Topics
		out.Outcomes += total.Outcomes
		out.OutcomesCovered += total.OutcomesCovered
	}
	for _, kind := range coverageKinds {
		out.Gaps = append(out.Gaps, CoverageGap{Kind: kind, Missing: missing[kind]})
	}
	return out, nil
}

// classTotal sums one class's matrix, adding the topics missing each kind to missing.
func (s *coverageStore) classTotal(ctx context.Context, q *dbgen.Queries, c dbgen.CurriculumClassLevelsRow, missing map[string]int) (ClassCoverageTotal, error) {
	total := ClassCoverageTotal{ID: c.ID, Name: c.Name, LevelID: c.LevelID}
	d, err := s.load(ctx, q, c.ID, pgtype.Int8{})
	if errors.Is(err, errNoCoverage) {
		return total, nil
	}
	if err != nil {
		return total, fmt.Errorf("cover %s: %w", c.Name, err)
	}
	total.HasCurriculum, total.Curriculum = true, d.class.CurriculumName
	for _, t := range d.allTopics() {
		total.Topics++
		for _, cell := range t.Cells {
			if cell.Status == "missing" {
				missing[cell.Kind]++
			}
		}
		for _, o := range t.Outcomes {
			total.Outcomes++
			if !o.Missing {
				total.OutcomesCovered++
			}
		}
	}
	return total, nil
}

// allTopics is the matrix of every topic the class has, whatever its subject.
func (d *coverageData) allTopics() []TopicCoverage {
	return buildTopics(d.topics, d.outcomes, d.signals, d.exemptionList(), d.evidence)
}

// exemptionList is the class's exemptions as the matrix reads them.
func (d *coverageData) exemptionList() []coverageExemption {
	exemptions := make([]coverageExemption, 0, len(d.exemptions))
	for _, e := range d.exemptions {
		exemptions = append(exemptions, coverageExemption{ID: e.ID, SubjectID: e.SubjectID, TopicID: int8Ptr(e.TopicID), Kind: e.Kind, Reason: e.Reason})
	}
	return exemptions
}
