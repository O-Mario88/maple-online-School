package learning

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// What an assignment is for and how it is marked, kept as records so marking, the learner's pages and the Skill Tree
// can read them: its topic and learning outcomes, the school term it belongs to, and its rubric.

var (
	errUnknownTopic  = errors.New("no such topic in the curriculum")
	errOtherOutcomes = errors.New("a learning outcome belongs to another topic")
)

const (
	maxOutcomes          = 100
	maxRubricLines       = 20
	maxRubricName        = 200
	maxRubricDescription = 1000
	defaultRubricLevels  = 4
	minRubricLevels      = 2
	maxRubricLevels      = 6
	fullWeight           = 100
)

// Alignment is an assignment's place in the curriculum and its rubric, as the teacher's builder sends them.
type Alignment struct {
	Topic    int64 // 0 for work tied to no topic
	Outcomes []int64
	Rubric   []RubricLine
}

// RubricLine is one criterion of the rubric. Outcome is the learning outcome a mark on it speaks for, 0 for none.
type RubricLine struct {
	Name, Description string
	Weight            float64
	Levels            int16
	Outcome           int64
}

// chosenAlignment reads builder_config.curriculum and builder_config.rubric.
func chosenAlignment(cfg json.RawMessage) (Alignment, string) {
	var body struct {
		Curriculum *struct {
			Topic    *int64  `json:"topic_id"`
			Outcomes []int64 `json:"outcome_ids"`
		} `json:"curriculum"`
		Rubric []struct {
			Name        string  `json:"criteria"`
			Description string  `json:"description"`
			Weight      float64 `json:"weight"`
			Levels      *int16  `json:"levels"`
			Outcome     int64   `json:"outcome_id"`
		} `json:"rubric"`
	}
	if err := json.Unmarshal(cfg, &body); err != nil {
		return Alignment{}, "The curriculum and the rubric could not be read."
	}
	var out Alignment
	if c := body.Curriculum; c != nil {
		if c.Topic != nil {
			out.Topic = *c.Topic
		}
		ids, ok := distinctIDs(c.Outcomes)
		if !ok || out.Topic < 0 || len(ids) > maxOutcomes {
			return Alignment{}, "Choose the topic and learning outcomes from the curriculum."
		}
		if len(ids) > 0 && out.Topic == 0 {
			return Alignment{}, "Choose the topic the learning outcomes belong to."
		}
		out.Outcomes = ids
	}
	if len(body.Rubric) > maxRubricLines {
		return Alignment{}, fmt.Sprintf("A rubric holds up to %d criteria.", maxRubricLines)
	}
	total := 0.0
	for _, r := range body.Rubric {
		line := RubricLine{Name: strings.TrimSpace(r.Name), Description: strings.TrimSpace(r.Description), Weight: math.Round(r.Weight*100) / 100, Levels: defaultRubricLevels, Outcome: r.Outcome}
		if r.Levels != nil {
			line.Levels = *r.Levels
		}
		if problem := line.problem(out.Outcomes); problem != "" {
			return Alignment{}, problem
		}
		total += line.Weight
		out.Rubric = append(out.Rubric, line)
	}
	if len(out.Rubric) > 0 && math.Round(total*100) != fullWeight*100 {
		return Alignment{}, "The rubric’s weights must add up to 100%."
	}
	return out, ""
}

// problem says why a rubric line can't be kept, "" when it can.
func (l RubricLine) problem(outcomes []int64) string {
	switch {
	case l.Name == "" || utf8.RuneCountInString(l.Name) > maxRubricName:
		return "Name each criterion of the rubric, in up to 200 characters."
	case utf8.RuneCountInString(l.Description) > maxRubricDescription:
		return "Describe a criterion in up to 1,000 characters."
	case l.Weight <= 0 || l.Weight > fullWeight:
		return "Give each criterion of the rubric a weight above 0%."
	case l.Levels < minRubricLevels || l.Levels > maxRubricLevels:
		return "A criterion has from 2 to 6 levels."
	}
	if l.Outcome == 0 {
		return ""
	}
	for _, id := range outcomes {
		if id == l.Outcome {
			return ""
		}
	}
	return "A criterion can only assess a learning outcome chosen for the assignment."
}

// align keeps the work's topic, outcomes, rubric and term, once the classes it is set for are kept. It gives back the
// topic and the term as they stand.
func align(ctx context.Context, q *dbgen.Queries, work int64, in Alignment) (topic, term pgtype.Int8, err error) {
	if in.Topic != 0 {
		found, err := q.SetAssessmentTopic(ctx, dbgen.SetAssessmentTopicParams{AssessmentID: work, Topic: in.Topic})
		if err != nil {
			return topic, term, fmt.Errorf("set the assignment's topic: %w", err)
		}
		if found == 0 {
			return topic, term, errUnknownTopic
		}
		topic = pgtype.Int8{Int64: in.Topic, Valid: true}
	}
	if len(in.Outcomes) > 0 {
		kept, err := q.AddAssessmentOutcomes(ctx, dbgen.AddAssessmentOutcomesParams{AssessmentID: work, Outcomes: in.Outcomes})
		if err != nil {
			return topic, term, fmt.Errorf("set the assignment's outcomes: %w", err)
		}
		if kept != int64(len(in.Outcomes)) {
			return topic, term, errOtherOutcomes
		}
	}
	for i, l := range in.Rubric {
		weight, err := toNumeric(l.Weight)
		if err != nil {
			return topic, term, err
		}
		if err := q.AddAssessmentRubricLine(ctx, dbgen.AddAssessmentRubricLineParams{
			AssessmentID: work, Position: int16(i + 1), Name: l.Name, Description: l.Description, Weight: weight, Levels: l.Levels,
			CompetencyID: pgtype.Int8{Int64: l.Outcome, Valid: l.Outcome != 0},
		}); err != nil {
			return topic, term, fmt.Errorf("add a rubric line: %w", err)
		}
	}
	term, err = q.SetAssessmentTerm(ctx, work)
	if err != nil {
		return topic, term, fmt.Errorf("set the assignment's term: %w", err)
	}
	return topic, term, nil
}
