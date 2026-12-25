package yearend

import (
	"errors"
	"fmt"
	"math"

	"github.com/O-Mario88/maple-online-School/api/internal/knec"
	"github.com/O-Mario88/maple-online-School/api/internal/reports"
)

// Kind is what a piece of the year's work was.
type Kind string

// The kinds of work a year's result is made of.
const (
	KindTest       Kind = "test"
	KindAssignment Kind = "assignment"
	KindActivity   Kind = "activity" // an Activity of Integration
	KindProject    Kind = "project"
)

// Mark is one assessed piece of the year's work in a subject, as a fraction of its maximum.
type Mark struct {
	Kind     Kind
	Fraction float64
}

// Result is a subject's year. Below Advanced Secondary: the formative score out of 20, the summative out of 80 and
// their total out of 100, graded on NCDC's 8-level scale. In Advanced Secondary: the letter grade of its constructs'
// average grade weight, out of 5.
type Result struct {
	Formative     float64  `json:"formative"`
	Summative     float64  `json:"summative"`
	Total         float64  `json:"total"`
	Grade         string   `json:"grade"`
	Descriptor    string   `json:"descriptor"`
	AverageWeight *float64 `json:"average_weight,omitempty"`
}

// Line is the subject's result as the certificate lists it.
func (r Result) Line(subject string) string {
	if r.AverageWeight != nil {
		return fmt.Sprintf("%s: %s (average %.1f of 5)", subject, r.Grade, *r.AverageWeight)
	}
	return fmt.Sprintf("%s: %s, %s (%.1f of 100)", subject, r.Grade, r.Descriptor, r.Total)
}

// ErrNoSummative and ErrNoFormative say a subject's year lacks one of its two parts, so it has no result yet.
var (
	ErrNoSummative = errors.New("no marked test this year")
	ErrNoFormative = errors.New("no assessed activity, project or assignment this year")
)

const (
	formativeOutOf = 20
	summativeOutOf = 80
)

// LowerSecondaryYear is NCDC's end-of-year result for the new Lower Secondary curriculum (letter CD/ADM/25/37,
// 7 Nov 2022): the year's tests make the summative score out of 80, its Activities of Integration, projects and
// assignments the formative score out of 20, each the average of its pieces.
func LowerSecondaryYear(marks []Mark) (Result, error) {
	var formative, summative []float64
	for _, m := range marks {
		f := math.Max(0, math.Min(1, m.Fraction))
		if m.Kind == KindTest {
			summative = append(summative, f)
		} else {
			formative = append(formative, f)
		}
	}
	if len(summative) == 0 {
		return Result{}, ErrNoSummative
	}
	if len(formative) == 0 {
		return Result{}, ErrNoFormative
	}
	f, s := tenth(mean(formative)*formativeOutOf), tenth(mean(summative)*summativeOutOf)
	band := reports.Band(f + s)
	return Result{Formative: f, Summative: s, Total: band.Total, Grade: band.Grade, Descriptor: band.Descriptor}, nil
}

// LevelFraction reads one of Maple's three formative levels as 1, 2 or 3 out of 3.
func LevelFraction(level string) (float64, bool) {
	switch level {
	case "further_practice":
		return 1.0 / 3, true
	case "developing":
		return 2.0 / 3, true
	case "demonstrating":
		return 1, true
	}
	return 0, false
}

func mean(xs []float64) float64 {
	sum := 0.0
	for _, x := range xs {
		sum += x
	}
	return sum / float64(len(xs))
}

func tenth(x float64) float64 { return math.Round(x*10) / 10 }

// ErrNoWork says a subject has no assessed work this year, so it has no result yet.
var ErrNoWork = errors.New("no assessed work this year")

// knecLevels are what KNEC's four performance levels say.
var knecLevels = map[string]string{
	"EE": "Exceeding Expectation", "ME": "Meeting Expectation", "AE": "Approaching Expectation", "BE": "Below Expectation",
}

// KenyaYear is a Kenyan subject's year (Edwin, 23 Dec 2026): KNEC publishes no year-end rule for school-based
// assessment, so the year's tests, assignments, activities and projects are averaged out of 100 and read on KNEC's
// eight performance levels (KJSEA Regulations 13.1, Table 2). It is Maple's year-end record, never a KNEC result.
func KenyaYear(marks []Mark) (Result, error) {
	if len(marks) == 0 {
		return Result{}, ErrNoWork
	}
	sum := 0.0
	for _, m := range marks {
		sum += math.Max(0, math.Min(1, m.Fraction))
	}
	percent := 100 * sum / float64(len(marks))
	band, err := knec.KJSEABand(int(math.Round(percent)))
	if err != nil {
		return Result{}, fmt.Errorf("the year's band: %w", err)
	}
	return Result{Total: tenth(percent), Grade: band.Code, Descriptor: knecLevels[band.Level]}, nil
}
