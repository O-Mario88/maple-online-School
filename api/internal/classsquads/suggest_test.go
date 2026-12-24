package classsquads

import (
	"strings"
	"testing"
)

func TestWhyCountsLearnersAndNamesNobody(t *testing.T) {
	outcome := int64(7)
	outcomes := []Outcome{{ID: outcome, Text: "Work out a profit."}}
	group := func(basis string, shown, needs, unassessed int) grouped {
		return grouped{Learners: make([]int, shown+needs+unassessed), Basis: basis, Focus: &outcome, Shown: shown, Needs: needs, Unassessed: unassessed}
	}
	for want, g := range map[string]grouped{
		"All 5 need more practice on “Work out a profit”. Nobody in the squad has shown it yet, so start it with them.":                                        group("gaps", 0, 5, 0),
		"3 of these 4 need more practice on “Work out a profit”. 1 has no assessed work on it yet.":                                                            group("revision", 0, 3, 1),
		"1 of these 5 has shown “Work out a profit” and 2 need more practice on it, so they can explain it to one another. 2 have no assessed work on it yet.": group("mixed", 1, 2, 2),
		"There is too little assessed work on this topic to go by, so learners were shared out evenly.":                                                        {Learners: make([]int, 3), Basis: "even", Unassessed: 3},
		"Nobody here was assessed as needing more practice on this topic.":                                                                                     {Learners: make([]int, 3), Basis: "mixed", Unassessed: 1},
	} {
		if got := why(byPython, "recommended", g, outcomes); got != want {
			t.Errorf("why = %q\nwant  %q", got, want)
		}
	}
}

func TestASquadsNameKeepsItsNumberApartFromTheTopics(t *testing.T) {
	long := strings.Repeat("a", maxName)
	for _, c := range []struct {
		topic  string
		number int
		want   string
	}{
		{"Business Arithmetic", 2, "Business Arithmetic 2"},
		{"Algebra 1", 2, "Algebra 1 squad 2"},
		{long, 10, long[:maxName-3] + " 10"},
		{long + "1", 3, long[:maxName-8] + " squad 3"},
	} {
		if got := squadName(c.topic, c.number); got != c.want {
			t.Errorf("squadName(%q, %d) = %q, want %q", c.topic, c.number, got, c.want)
		}
	}
}
