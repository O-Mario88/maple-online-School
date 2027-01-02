package classresults

import (
	"slices"
	"testing"
)

func TestWhatMarksRoseAfterIsOfferedFirstAndNothingIsDropped(t *testing.T) {
	video, practice, book, activity := StudyOption{Kind: "video", Title: "video"}, StudyOption{Kind: "exercise", Title: "practice"},
		StudyOption{Kind: "library_item", What: "Textbook", Title: "book"}, StudyOption{Kind: "activity", What: "Activity", Title: "activity"}
	options := []StudyOption{video, practice, activity, book}
	n := func(v int) *int { return &v }
	for name, c := range map[string]struct {
		kinds         []Help
		order, picked []string
	}{
		"nothing known":            {nil, []string{"video", "practice", "activity", "book"}, []string{"video", "practice"}},
		"too few to say":           {[]Help{{Kind: helpTextbook, Learners: 4}}, []string{"video", "practice", "activity", "book"}, []string{"video", "practice"}},
		"marks fell after it":      {[]Help{{Kind: helpTextbook, Learners: 9, Change: n(-6)}}, []string{"video", "practice", "activity", "book"}, []string{"video", "practice"}},
		"rose after a textbook":    {[]Help{{Kind: helpTextbook, Learners: 9, Change: n(20)}, {Kind: helpVideo, Learners: 9, Change: n(5)}}, []string{"book", "video", "practice", "activity"}, []string{"book", "practice"}},
		"rose most after practice": {[]Help{{Kind: helpPractice, Learners: 9, Change: n(20)}}, []string{"practice", "video", "activity", "book"}, []string{"practice", "video"}},
	} {
		rise := rises(c.kinds)
		got := suggest(wentWell(options, rise), forSupport, rise)
		order, picked := []string{}, []string{}
		for _, o := range got {
			order = append(order, o.Title)
			if o.Suggested {
				picked = append(picked, o.Title)
			}
		}
		if !slices.Equal(order, c.order) || !slices.Equal(picked, c.picked) {
			t.Errorf("%s: %v with %v picked, want %v with %v", name, order, picked, c.order, c.picked)
		}
	}
}
