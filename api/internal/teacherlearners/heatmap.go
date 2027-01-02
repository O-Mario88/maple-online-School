package teacherlearners

import (
	"context"
	"fmt"
	"math"
	"slices"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/bands"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Gap is a topic of the class a learner has shown a weakness in: what their own page says of it, and the learning
// outcomes a teacher last assessed below Demonstrating.
type Gap struct {
	TopicID  int64           `json:"topic_id"`
	Topic    string          `json:"topic"`
	Summary  string          `json:"summary"`
	Outcomes []MissedOutcome `json:"outcomes"`
	// weak is false for a gap in the evidence, which the platform or the teacher owes and the learner doesn't.
	weak bool
}

// MissedOutcome is a learning outcome not yet demonstrated, with the work it was last assessed in.
type MissedOutcome struct {
	Outcome string    `json:"outcome"`
	Level   string    `json:"level"`
	Work    string    `json:"work"`
	At      time.Time `json:"at"`
}

// evidenceOwed are the engine's gaps that ask for more assessment rather than name a weakness.
var evidenceOwed = []string{"insufficient_assessment_evidence", "practical_competency_gap"}

type column struct {
	id          int64
	slug, label string
	position    int
}

type cell struct{ student, column int64 }

// figure is a cell's percentage. One that is only so far has too little marked work behind it to judge the learner by.
type figure struct {
	percent int
	soFar   bool
}

// sheet is a cohort's heatmap as its source holds it.
type sheet struct {
	columns  []column
	learners []dbgen.ListCohortStudentsRow
	scores   map[cell]figure
	gaps     map[int64][]Gap
}

func readSheet(ctx context.Context, q *dbgen.Queries, cohort CohortSummary) (sheet, error) {
	learners, err := q.ListCohortStudents(ctx, cohort.ID)
	if err != nil {
		return sheet{}, fmt.Errorf("the cohort's learners: %w", err)
	}
	s := sheet{learners: learners, scores: map[cell]figure{}, gaps: map[int64][]Gap{}}
	if cohort.Recorded {
		return s, s.fromRecords(ctx, q, cohort.ID)
	}
	return s, s.fromTyped(ctx, q, cohort.ID)
}

// fromRecords fills the sheet with the class's topics and what its learners' Skill Trees hold on them.
func (s *sheet) fromRecords(ctx context.Context, q *dbgen.Queries, cohort int64) error {
	topics, err := q.CohortTopics(ctx, cohort)
	if err != nil {
		return fmt.Errorf("the class's topics: %w", err)
	}
	for i, t := range topics {
		s.columns = append(s.columns, column{id: t.ID, slug: fmt.Sprintf("topic-%d", t.ID), label: t.Name, position: i})
	}
	standings, err := q.CohortStandings(ctx, cohort)
	if err != nil {
		return fmt.Errorf("the learners' Skill Trees: %w", err)
	}
	for _, st := range standings {
		s.scores[cell{st.StudentID, st.TopicID}] = figure{percent: int(math.Round(st.Percent)), soFar: st.SoFar}
	}
	found, err := q.CohortGaps(ctx, cohort)
	if err != nil {
		return fmt.Errorf("the learners' gaps: %w", err)
	}
	for _, g := range found {
		at := s.gap(g.LearnerID, g.TopicID, g.Topic)
		at.Summary = strings.TrimSpace(at.Summary + " " + g.Summary)
		at.weak = at.weak || !slices.Contains(evidenceOwed, g.Category)
	}
	missed, err := q.CohortMissedOutcomes(ctx, cohort)
	if err != nil {
		return fmt.Errorf("the outcomes to revisit: %w", err)
	}
	for _, m := range missed {
		at := s.gap(m.LearnerID, m.TopicID, m.Topic)
		at.Outcomes, at.weak = append(at.Outcomes, MissedOutcome{Outcome: m.Outcome, Level: m.Level, Work: m.Work, At: m.WorkedAt.Time}), true
	}
	return nil
}

// gap is the learner's gap in the topic, begun when there is none yet.
func (s *sheet) gap(learner, topic int64, name string) *Gap {
	for i := range s.gaps[learner] {
		if s.gaps[learner][i].TopicID == topic {
			return &s.gaps[learner][i]
		}
	}
	s.gaps[learner] = append(s.gaps[learner], Gap{TopicID: topic, Topic: name, Outcomes: []MissedOutcome{}})
	return &s.gaps[learner][len(s.gaps[learner])-1]
}

// fromTyped fills the sheet with the competencies and figures the teacher typed for a cohort of no school class.
func (s *sheet) fromTyped(ctx context.Context, q *dbgen.Queries, cohort int64) error {
	comps, err := q.ListCohortCompetencies(ctx, cohort)
	if err != nil {
		return fmt.Errorf("the cohort's competencies: %w", err)
	}
	for _, c := range comps {
		s.columns = append(s.columns, column{id: c.ID, slug: c.Slug, label: c.Label, position: int(c.Position)})
	}
	scores, err := q.ListCohortMasteryScores(ctx, cohort)
	if err != nil {
		return fmt.Errorf("the cohort's figures: %w", err)
	}
	for _, sc := range scores {
		if sc.Score.Valid {
			s.scores[cell{sc.StudentID, sc.CompetencyID}] = figure{percent: int(sc.Score.Int32)}
		}
	}
	return nil
}

// row is one learner's line. Nothing marked is no figure, never a nought, and a figure that is only so far is shown but
// judges nothing.
func (s *sheet) row(l dbgen.ListCohortStudentsRow) StudentRow {
	out := StudentRow{ID: l.StudentID, Name: strings.TrimSpace(l.FullName), Email: l.Email, AvatarURL: avatarLink(l.AvatarKey),
		Scores: make([]*int, len(s.columns)), SoFar: make([]bool, len(s.columns)), Gaps: s.gaps[l.StudentID]}
	if out.Name == "" {
		out.Name = l.Email
	}
	if out.Gaps == nil {
		out.Gaps = []Gap{}
	}
	sum, count, lowest := 0, 0, 101
	for i, c := range s.columns {
		v, ok := s.scores[cell{l.StudentID, c.id}]
		if !ok {
			continue
		}
		out.Scores[i], out.SoFar[i] = &v.percent, v.soFar
		if v.soFar {
			continue
		}
		sum, count = sum+v.percent, count+1
		if v.percent < lowest {
			lowest, out.WeakestCompetency = v.percent, c.label
		}
	}
	weak := slices.IndexFunc(out.Gaps, func(g Gap) bool { return g.weak })
	if count == 0 {
		out.Status = "no_data"
		if weak >= 0 {
			out.Status, out.WeakestCompetency = "needs_support", out.Gaps[weak].Topic
		}
		return out
	}
	avg := average(sum, count)
	out.Overall = &avg
	// At risk when the whole of it, or any one topic, asks to be taught again; on track once nothing asks even for more
	// practice.
	switch band := bands.Of(float64(avg)); {
	case band == bands.Reteach || bands.Of(float64(lowest)) == bands.Reteach:
		out.Status = "at_risk"
	case band == bands.Practice || weak >= 0:
		out.Status = "needs_support"
	default:
		out.Status = "on_track"
	}
	return out
}

func (k *KPIs) count(status string) {
	k.Total++
	switch status {
	case "on_track":
		k.OnTrack++
	case "needs_support":
		k.NeedsSupport++
	case "at_risk":
		k.AtRisk++
	default:
		k.NoData++
	}
}

func average(sum, count int) int { return int(math.Round(float64(sum) / float64(count))) }

// draw puts the sheet on the page: each learner's line, each column's average and the class's.
func (s *sheet) draw(resp *LearnersResponse) {
	sums, counts := make([]int, len(s.columns)), make([]int, len(s.columns))
	sum, count := 0, 0
	for _, l := range s.learners {
		row := s.row(l)
		resp.Students = append(resp.Students, row)
		resp.KPIs.count(row.Status)
		if row.Overall != nil {
			sum, count = sum+*row.Overall, count+1
		}
		for i, v := range row.Scores {
			if v != nil && !row.SoFar[i] {
				sums[i], counts[i] = sums[i]+*v, counts[i]+1
			}
		}
	}
	if count > 0 {
		avg := average(sum, count)
		resp.OverallAvg = &avg
	}
	for i, c := range s.columns {
		comp := Competency{ID: c.id, Slug: c.slug, Label: c.label, Position: c.position, AvgTone: "muted"}
		if counts[i] > 0 {
			avg := average(sums[i], counts[i])
			comp.Avg = &avg
			switch bands.Of(float64(avg)) {
			case bands.Ready, bands.CarryOn:
				comp.AvgTone = "green"
			case bands.Practice:
				comp.AvgTone = "yellow"
			default:
				comp.AvgTone = "red"
			}
		}
		resp.Competencies = append(resp.Competencies, comp)
	}
}
