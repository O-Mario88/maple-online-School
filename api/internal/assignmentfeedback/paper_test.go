package assignmentfeedback

import (
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/setpapers"
)

func TestAPapersResultIsShownQuestionByQuestion(t *testing.T) {
	lines := []setpapers.Line{{Label: "Multiple choice", Keys: []string{"q1", "q2"}, Max: 3}, {Label: "Question 3", Keys: []string{"q3"}, Max: 4}}
	got := questionsOf(lines, map[string]float64{"q1": 2, "q3": 3})
	if len(got) != 2 || got[0].Label != "Multiple choice" || got[0].Score != 2 || got[0].Max != 3 || got[1].Label != "Question 3" || got[1].Score != 3 || got[1].Max != 4 {
		t.Errorf("the lines = %+v", got)
	}
}
