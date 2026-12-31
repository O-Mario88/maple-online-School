// Package knec holds the Kenya National Examinations Council's arithmetic for the CBE assessments
// (docs/kenya-assessment-chain.md, A4). The weights and bands are KNEC's own:
//   - KJSEA: 60% Grade 9 summative, 20% Grades 7 and 8 school-based assessment, 20% KPSEA (KJSEA Regulations 13.5).
//   - KCBE: 15% Grade 10 SBA, 15% Grade 11 SBA, 70% Grade 12 summative (Roll-out of CBA in Senior School, 7.0).
//   - KJSEA's eight performance bands (KJSEA Regulations 13.1, Table 2). They are KJSEA's, not KCBE's: KNEC has not
//     published KCBE bands, so a KCBE composite carries no band.
//
// KNEC never combines a learner's subjects into one aggregate or computes pathway strength from a public formula
// (KJSEA Regulations 13.3, 13.4), so neither is offered here.
package knec

import "fmt"

// KJSEA's contributions to a subject's final score.
const (
	kjseaKPSEAWeight = 0.20
	kjseaSBAWeight   = 0.20
	kjseaGrade9      = 0.60
)

// KCBE's contributions to a subject's final score.
const (
	kcbeGrade10SBA = 0.15
	kcbeGrade11SBA = 0.15
	kcbeGrade12    = 0.70
)

const maxPercent = 100

// KJSEAInput is a learner's three contributions to one KJSEA subject, each out of 100. The Grades 7 and 8 SBA is
// the validated combined component, never each year weighted on its own.
type KJSEAInput struct {
	KPSEAPercent          float64
	SBAGrades7And8Percent float64
	KJSEAGrade9Percent    float64
}

// KCBEInput is a learner's three contributions to one KCBE subject, each out of 100.
type KCBEInput struct {
	SBAGrade10Percent  float64
	SBAGrade11Percent  float64
	KCBEGrade12Percent float64
}

// KJSEAComposite is a subject's KJSEA score: 20% KPSEA, 20% Grades 7 and 8 SBA and 60% Grade 9.
func KJSEAComposite(in KJSEAInput) (float64, error) {
	if err := inRange(in.KPSEAPercent, in.SBAGrades7And8Percent, in.KJSEAGrade9Percent); err != nil {
		return 0, err
	}
	return kjseaKPSEAWeight*in.KPSEAPercent + kjseaSBAWeight*in.SBAGrades7And8Percent + kjseaGrade9*in.KJSEAGrade9Percent, nil
}

// KCBEComposite is a subject's KCBE score: 15% Grade 10 SBA, 15% Grade 11 SBA and 70% Grade 12.
func KCBEComposite(in KCBEInput) (float64, error) {
	if err := inRange(in.SBAGrade10Percent, in.SBAGrade11Percent, in.KCBEGrade12Percent); err != nil {
		return 0, err
	}
	return kcbeGrade10SBA*in.SBAGrade10Percent + kcbeGrade11SBA*in.SBAGrade11Percent + kcbeGrade12*in.KCBEGrade12Percent, nil
}

func inRange(scores ...float64) error {
	for _, s := range scores {
		if s < 0 || s > maxPercent {
			return fmt.Errorf("score %v is outside 0 to 100", s)
		}
	}
	return nil
}

// Band is one of KJSEA's eight performance bands: EE1 within Exceeding Expectation, and its points.
type Band struct {
	Code   string `json:"code"`
	Level  string `json:"level"`
	Points int    `json:"points"`
}

// kjseaBands are KJSEA's bands from the highest, each with its lowest integer score.
var kjseaBands = []struct {
	from int
	band Band
}{
	{90, Band{"EE1", "EE", 8}}, {75, Band{"EE2", "EE", 7}}, {58, Band{"ME1", "ME", 6}}, {41, Band{"ME2", "ME", 5}},
	{31, Band{"AE1", "AE", 4}}, {21, Band{"AE2", "AE", 3}}, {11, Band{"BE1", "BE", 2}}, {0, Band{"BE2", "BE", 1}},
}

// Level is one of KNEC's four levels and the lowest score that reaches it.
type Level struct {
	Level string
	From  int
}

// KJSEALevels are the four levels the bands belong to, highest first.
func KJSEALevels() []Level {
	var out []Level
	for _, b := range kjseaBands {
		if n := len(out); n > 0 && out[n-1].Level == b.band.Level {
			out[n-1].From = b.from
			continue
		}
		out = append(out, Level{b.band.Level, b.from})
	}
	return out
}

// KJSEABand is the KJSEA band of an integer score from 0 to 100.
func KJSEABand(score int) (Band, error) {
	if score < 0 || score > maxPercent {
		return Band{}, fmt.Errorf("score %d is outside 0 to 100", score)
	}
	for _, b := range kjseaBands {
		if score >= b.from {
			return b.band, nil
		}
	}
	return Band{}, fmt.Errorf("score %d has no band", score)
}
