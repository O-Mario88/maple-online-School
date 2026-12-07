package activities

import (
	"context"
	"fmt"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// A learner's construct record in an Advanced Secondary subject (docs/curriculum-ncdc.md section 11, N5d). The
// Assessment Framework combines the items on a construct by their bases (p. 16): their scores are added and their
// bases counted, and the total reads as a performance level as one item's does (NR11). Each level carries a grade
// weight (Table 5) and, once every construct has one, the subject's average weight gives the letter grade (Table 6,
// p. 18). The record is the school's, from its Activities of Integration and reported to parents; it is never a
// UNEB result or prediction.

// gradeBands are Table 6's lowest average weight for each letter grade, in tenths, highest grade first.
var gradeBands = []struct {
	grade  string
	tenths int
}{{"A", 46}, {"B", 37}, {"C", 28}, {"D", 19}, {"E", 10}}

// GradeWeight is a performance level's grade weight (Table 5): 5 for Exceptional down to 1 for Elementary, 0 for none.
func GradeWeight(level string) int {
	for i, l := range performanceLevels {
		if l == level {
			return i + 1
		}
	}
	return 0
}

// SubjectGrade is the letter grade of a subject's construct weights (Table 6) and their average to one decimal place,
// which is how the table prints its ranges: 3.33 reads as 3.3, a C. No weights give no grade.
func SubjectGrade(weights []int) (string, float64) {
	if len(weights) == 0 {
		return "", 0
	}
	sum := 0
	for _, w := range weights {
		sum += w
	}
	n := len(weights)
	tenths := (20*sum + n) / (2 * n) // 10·sum/n rounded half up, in whole numbers
	for _, b := range gradeBands {
		if tenths >= b.tenths {
			return b.grade, float64(tenths) / 10
		}
	}
	return gradeBands[len(gradeBands)-1].grade, float64(tenths) / 10
}

// Descriptor is what a construct's performance level describes, in Maple's words, with the guideline's pages.
type Descriptor struct {
	Text  string `json:"text"`
	Pages string `json:"pages"`
}

// RecordConstruct is one of a subject's constructs.
type RecordConstruct struct {
	ID     int64
	Number int32
	Name   string
}

// ConstructScore is a learner's assessed Activities of Integration on a construct: how many, their scores added and
// their bases counted.
type ConstructScore struct {
	Activities, Total, Bases int
}

// ConstructLevel is one construct of the learner's record: the combined result and its level, the level's grade
// weight and descriptor. Without an assessed activity on it, Result and Descriptor are nil and Weight 0.
type ConstructLevel struct {
	ID         int64        `json:"id"`
	Number     int32        `json:"number"`
	Name       string       `json:"name"`
	Activities int          `json:"activities"`
	Result     *BasesResult `json:"result"`
	Weight     int          `json:"weight"`
	Descriptor *Descriptor  `json:"descriptor"`
}

// ConstructRecord is a learner's record in a subject assessed by constructs. Grade and AverageWeight wait until
// every construct has a level.
type ConstructRecord struct {
	Constructs    []ConstructLevel `json:"constructs"`
	Assessed      int              `json:"assessed"`
	AverageWeight *float64         `json:"average_weight"`
	Grade         string           `json:"grade"`
}

// BuildRecord combines a learner's scores on a subject's constructs into their record.
func BuildRecord(constructs []RecordConstruct, scores map[int64]ConstructScore, descriptors map[int64]map[string]Descriptor) ConstructRecord {
	record := ConstructRecord{Constructs: make([]ConstructLevel, 0, len(constructs))}
	weights := make([]int, 0, len(constructs))
	for _, k := range constructs {
		level := ConstructLevel{ID: k.ID, Number: k.Number, Name: k.Name}
		if s, ok := scores[k.ID]; ok && s.Bases > 0 {
			level.Activities = s.Activities
			level.Result = &BasesResult{Total: s.Total, Min: s.Bases, Max: maxBasisScore * s.Bases, Level: BasesLevel(s.Total, s.Bases)}
			level.Weight = GradeWeight(level.Result.Level)
			if d, ok := descriptors[k.ID][level.Result.Level]; ok {
				level.Descriptor = &d
			}
			weights = append(weights, level.Weight)
		}
		record.Constructs = append(record.Constructs, level)
	}
	record.Assessed = len(weights)
	if len(constructs) > 0 && len(weights) == len(constructs) {
		grade, average := SubjectGrade(weights)
		record.Grade, record.AverageWeight = grade, &average
	}
	return record
}

// ConstructRecords reads the construct records of learners in a subject on a curriculum version, by learner. A
// subject without constructs on the version gives nil: it is not assessed by constructs, or its guidelines are awaited.
func ConstructRecords(ctx context.Context, q *dbgen.Queries, versionID, subjectID int64, learners []int64) (map[int64]ConstructRecord, error) {
	rows, err := q.RecordConstructs(ctx, dbgen.RecordConstructsParams{VersionID: versionID, SubjectID: subjectID})
	if err != nil {
		return nil, fmt.Errorf("record constructs: %w", err)
	}
	if len(rows) == 0 {
		return nil, nil
	}
	constructs := make([]RecordConstruct, len(rows))
	ids := make([]int64, len(rows))
	for i, r := range rows {
		constructs[i] = RecordConstruct{ID: r.ID, Number: int32(r.Number), Name: r.Name}
		ids[i] = r.ID
	}
	descRows, err := q.RecordDescriptors(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("record descriptors: %w", err)
	}
	descriptors := map[int64]map[string]Descriptor{}
	for _, d := range descRows {
		if descriptors[d.ConstructID] == nil {
			descriptors[d.ConstructID] = map[string]Descriptor{}
		}
		descriptors[d.ConstructID][d.Level] = Descriptor{Text: d.Descriptor, Pages: d.Pages}
	}
	scoreRows, err := q.RecordScores(ctx, dbgen.RecordScoresParams{LearnerIds: learners, ConstructIds: ids})
	if err != nil {
		return nil, fmt.Errorf("record scores: %w", err)
	}
	scores := make(map[int64]map[int64]ConstructScore, len(learners))
	for _, s := range scoreRows {
		if scores[s.LearnerID] == nil {
			scores[s.LearnerID] = map[int64]ConstructScore{}
		}
		scores[s.LearnerID][s.ConstructID] = ConstructScore{Activities: int(s.Activities), Total: int(s.Total), Bases: int(s.Bases)}
	}
	out := make(map[int64]ConstructRecord, len(learners))
	for _, l := range learners {
		out[l] = BuildRecord(constructs, scores[l], descriptors)
	}
	return out, nil
}
