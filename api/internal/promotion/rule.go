// Package promotion works out how ready a learner is for the next class, and carries a school's decision about it from
// the class teacher to the Director of Studies and the Headteacher (Edwin, 1 January 2027). Maple recommends; at a
// school, people decide. Its targets are Maple's own starting points, not NCDC's or the Ministry's.
package promotion

import "math"

// Recommendation is what Maple suggests for a learner at the end of a year.
type Recommendation string

// The recommendations, from the learner's evidence.
const (
	Promote      Recommendation = "promote"
	Enrichment   Recommendation = "promote_enrichment"
	Support      Recommendation = "promote_support"
	Conditional  Recommendation = "conditional"
	Repeat       Recommendation = "repeat"
	Insufficient Recommendation = "insufficient"
)

// Count is how many were done or met, out of how many. Of 0 means there was nothing to do, which is never a failure.
type Count struct {
	Met int `json:"met"`
	Of  int `json:"of"`
}

// SubjectMark is a compulsory subject's average over the year, nil when it has no mark.
type SubjectMark struct {
	SubjectID int64    `json:"subject_id"`
	Name      string   `json:"name"`
	Mark      *float64 `json:"mark"`
}

// Evidence is what the year's released records say about a learner. Outcomes counts only those assessed.
type Evidence struct {
	Average     *float64      `json:"average"`
	Outcomes    Count         `json:"outcomes"`
	Compulsory  []SubjectMark `json:"compulsory"`
	Critical    []string      `json:"critical"`
	Projects    Count         `json:"projects"`
	Assessments Count         `json:"assessments"`
}

// Targets are the percentages a learner is measured against.
type Targets struct {
	Average     int `json:"average"`
	Outcomes    int `json:"outcomes"`
	Compulsory  int `json:"compulsory"`
	Projects    int `json:"projects"`
	Assessments int `json:"assessments"`
}

// Starting are Maple's targets until a school sets its own. Edwin set the 60% average on 1 January 2027.
var Starting = Targets{Average: 60, Outcomes: 70, Compulsory: 40, Projects: 100, Assessments: 100}

const enrichmentFrom = 80

// Recommend reads the evidence against the targets. A missing mark is never a zero: it leaves the learner undecided.
func (t Targets) Recommend(e Evidence) Recommendation {
	if e.Average == nil {
		return Insufficient
	}
	for _, s := range e.Compulsory {
		if s.Mark == nil {
			return Insufficient
		}
	}
	switch {
	case shown(*e.Average) < t.Average:
		return Repeat
	case !e.Projects.reaches(t.Projects) || !e.Assessments.reaches(t.Assessments):
		return Conditional
	case len(t.Below(e)) > 0 || !e.Outcomes.reaches(t.Outcomes) || len(e.Critical) > 0:
		return Support
	case shown(*e.Average) >= enrichmentFrom:
		return Enrichment
	}
	return Promote
}

// Below are the compulsory subjects whose mark is under the target.
func (t Targets) Below(e Evidence) []SubjectMark {
	out := []SubjectMark{}
	for _, s := range e.Compulsory {
		if s.Mark != nil && shown(*s.Mark) < t.Compulsory {
			out = append(out, s)
		}
	}
	return out
}

func (c Count) reaches(percent int) bool { return c.Of == 0 || c.Met*100 >= percent*c.Of }

// shown is a mark as people read it, so a learner shown 60% is never told they are below 60%.
func shown(mark float64) int { return int(math.Round(mark)) }

// Band names how an average reads, in the words of Edwin's brief.
func Band(average *float64) string {
	if average == nil {
		return "Marks missing"
	}
	switch m := shown(*average); {
	case m >= enrichmentFrom:
		return "Exceptional"
	case m >= 70:
		return "Very good"
	case m >= 60:
		return "Good"
	case m >= 50:
		return "Satisfactory"
	case m >= 40:
		return "Developing"
	}
	return "Significant gaps"
}
