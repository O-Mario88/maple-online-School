// Package workband says in words what a mark on one piece of work means. The teacher who gives the mark and the learner
// who reads it get the same words, from the scale the learner's class is graded on: the school's own, or else the one
// its curriculum uses.
package workband

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/gradescale"
	"github.com/O-Mario88/maple-online-School/api/internal/knec"
)

// kenyaTrack is Kenya's competency based curriculum, whose levels KNEC sets.
const kenyaTrack = "KE_KICD_CBE"

// comfortable is how far above the pass mark a mark is good rather than only enough.
const comfortable = 10

// The tones a band is drawn in.
const (
	good    = "good"
	warning = "warning"
	danger  = "danger"
)

// Band is what every percentage at or above Min is called, until a higher band begins.
type Band struct {
	Min float64 `json:"min"`
	// Label is how the teacher reads it, with the letter where the scale has one: "B (Very Good)".
	Label string `json:"label"`
	// Level is the same without the letter, or the letter where the scale has no words.
	Level string `json:"level"`
	// Verdict is what the learner is told beside it.
	Verdict string `json:"verdict"`
	Tone    string `json:"tone"`
}

// noGrade is Uganda's word for a total too low for a grade. It isn't used on a piece of work, which has been marked.
const noGrade = "Ungraded"

// praise are the descriptors that read as praise for a piece of work.
var praise = map[string]bool{"outstanding": true, "excellent": true, "very good": true, "good": true}

// Of is a grading scale as bands for one piece of work, highest first.
func Of(s gradescale.Scale) []Band {
	out := make([]Band, len(s.Bands))
	for i, b := range s.Bands {
		label, level := b.Grade.Letter, b.Grade.Letter
		if b.Grade.Descriptor != "" && b.Grade.Descriptor != noGrade {
			label, level = b.Grade.Letter+" ("+b.Grade.Descriptor+")", b.Grade.Descriptor
		}
		tone, verdict := danger, "Let's work on this"
		switch {
		case b.Min >= s.PassMark+comfortable:
			tone, verdict = good, "Well done"
			if words := strings.ToLower(b.Grade.Descriptor); praise[words] {
				verdict = strings.ToUpper(words[:1]) + words[1:] + " work"
			}
		case b.Min >= s.PassMark:
			tone, verdict = warning, "Keep going"
		}
		out[i] = Band{Min: b.Min, Label: label, Level: level, Verdict: verdict, Tone: tone}
	}
	return out
}

// Kenya is the levels KNEC reports by, highest first.
func Kenya() []Band {
	words := map[string]Band{
		"EE": {Label: "Exceeding Expectations", Verdict: "Excellent work", Tone: good},
		"ME": {Label: "Meeting Expectations", Verdict: "Good work", Tone: good},
		"AE": {Label: "Approaching Expectations", Verdict: "Keep going", Tone: warning},
		"BE": {Label: "Below Expectations", Verdict: "Let's work on this", Tone: danger},
	}
	var out []Band
	for _, l := range knec.KJSEALevels() {
		b := words[l.Level]
		b.Min, b.Level = float64(l.From), b.Label
		out = append(out, b)
	}
	return out
}

// For is the band a percentage reaches, or the lowest when it reaches none.
func For(bands []Band, percent float64) Band {
	if len(bands) == 0 {
		return Band{}
	}
	mark := gradescale.Round(percent)
	for _, b := range bands {
		if mark >= b.Min {
			return b
		}
	}
	return bands[len(bands)-1]
}

// ForWork is the bands for the class a piece of work was set to: the learner's own class where it reached several, or
// the first with no learner (0). Work with no class is read on Uganda's scale, as report cards are.
func ForWork(ctx context.Context, db gradescale.Querier, assessment, learner int64) ([]Band, error) {
	var class int64
	var track string
	err := db.QueryRow(ctx, `
		SELECT c.id, COALESCE(tr.code, '')
		FROM assessment_classes ac
		LEFT JOIN teacher_class_spaces sp ON sp.id = ac.space_id
		JOIN classes_class c ON c.id = COALESCE(ac.class_id, sp.class_id)
		LEFT JOIN curriculum_classlevel l ON l.id = c.class_level_id
		LEFT JOIN curriculum_educationlevel el ON el.id = l.level_id
		LEFT JOIN curriculum_curriculumtrack tr ON tr.id = el.track_id
		WHERE ac.assessment_id = $1
		ORDER BY EXISTS (SELECT 1 FROM classes_classenrollment e WHERE e.enrolled_class_id = c.id AND e.status = 'active' AND e.student_id = $2) DESC, ac.id
		LIMIT 1`, assessment, learner).Scan(&class, &track)
	if errors.Is(err, pgx.ErrNoRows) {
		return Of(gradescale.NCDC), nil
	}
	if err != nil {
		return nil, fmt.Errorf("the class the work was set to: %w", err)
	}
	own, found, err := gradescale.ForClass(ctx, db, class)
	if err != nil {
		return nil, err
	}
	if found {
		return Of(own), nil
	}
	if track == kenyaTrack {
		return Kenya(), nil
	}
	usual, err := gradescale.Usual(ctx, db, class)
	if err != nil {
		return nil, err
	}
	return Of(usual), nil
}
