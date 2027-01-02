package originality

import (
	"fmt"
	"strings"
	"testing"
	"time"
)

const (
	garden = "A square garden uses the fencing best because every side is the same length, so the area grows fastest when the length and the width are equal. I tried five shapes and the square was largest."
	market = "I drew three rectangles on squared paper and counted the squares inside each of them. The long thin one held the fewest, and the one closest to a square held the most, which surprised me."
	task   = "A farmer has forty metres of fencing. Find the shape of the garden that gives the largest area, and explain how you know that no other shape can do better than yours."
)

func find(works []Work, given string) map[int64]Result { return Compare(works, given) }

func TestCopiedWordingIsFoundInBothPieces(t *testing.T) {
	copied := "My answer.\n\n" + strings.ToUpper(garden[:1]) + strings.ReplaceAll(garden[1:], "I tried five shapes", "We tried six shapes")
	got := find([]Work{{1, "Liam", garden}, {2, "Sarah", copied}, {3, "Dora", market}}, task)
	for id, other := range map[int64]string{1: "Sarah", 2: "Liam"} {
		m := got[id].Matches
		if !got[id].Compared || len(m) != 1 || m[0].StudentName != other || m[0].Percent < 70 || len(m[0].Passages) == 0 || !strings.Contains(m[0].Passages[0], "every side is the same length, so the area grows") {
			t.Errorf("piece %d: %+v", id, got[id])
		}
	}
	if !got[3].Compared || len(got[3].Matches) != 0 {
		t.Errorf("work in its own words: %+v", got[3])
	}
}

// Learners repeat the question, give the same short answers and use everyday phrases. None of that is copying.
func TestWhatIsNotCopying(t *testing.T) {
	for name, works := range map[string][]Work{
		"the question written out again": {{1, "Liam", task + " " + market}, {2, "Sarah", task + " " + garden}},
		"the same short answer":          {{1, "Liam", "40 / 4 = 10 so each side is 10 m and the area is 100"}, {2, "Sarah", "40 / 4 = 10 so each side is 10 m and the area is 100"}},
		"one everyday phrase":            {{1, "Liam", market + " That is how I worked it out."}, {2, "Sarah", garden + " That is how I worked it out."}},
		"nothing typed":                  {{1, "Liam", ""}, {2, "Sarah", ""}},
	} {
		for id, r := range find(works, task) {
			if len(r.Matches) != 0 || r.Matches == nil {
				t.Errorf("%s: piece %d: %+v", name, id, r)
			}
		}
	}
	if find([]Work{{1, "Liam", "Ten."}}, task)[1].Compared {
		t.Error("one word was called compared")
	}
}

// A big class that all copied one long piece is the most there is to compare, as the marking page opens.
func TestAWholeClassIsComparedQuickly(t *testing.T) {
	var long strings.Builder
	for i := range 400 {
		fmt.Fprintf(&long, "sentence %d says something a little different about gardens. ", i)
	}
	works := make([]Work, 120)
	for i := range works {
		works[i] = Work{int64(i + 1), fmt.Sprint(i), long.String()}
	}
	began := time.Now()
	got := Compare(works, task)
	if took := time.Since(began); took > 20*time.Second { // two seconds on a quiet machine
		t.Errorf("took %s", took)
	}
	if m := got[1].Matches; len(m) != maxMatches || m[0].Percent != 100 || len([]rune(m[0].Passages[0])) > maxPassage+1 {
		t.Errorf("%d matches", len(m))
	}
}

// Words the task gave are left out of the count as well as the total, so the share is never more than it is.
func TestTheShareLeavesOutTheTasksWordsOnBothSides(t *testing.T) {
	given := "The square is ten metres by ten metres wide."
	shared := "I tried five by fifteen and then eight by twelve, and each time the area grew as the two sides came closer together"
	works := []Work{
		{ID: 1, Name: "Liam", Text: shared + " ten metres by ten metres so that settles the whole question for me"},
		{ID: 2, Name: "Sarah", Text: shared + " ten metres by ten metres which holds more than anything else I drew today"},
	}
	// Liam typed 23 words of Sarah's, 5 of the task's and 8 of nobody's.
	got := Compare(works, given)[1].Matches
	if len(got) != 1 || got[0].Percent != 74 {
		t.Fatalf("23 of Liam's own 31 words are shared, got %+v", got)
	}
}
