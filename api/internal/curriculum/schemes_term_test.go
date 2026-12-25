package curriculum

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

func TestTopicsAreLaidOverTheTermsWeeksByTheirPeriods(t *testing.T) {
	topic := func(name string, periods int32) dbgen.SchemeTopicsRow {
		return dbgen.SchemeTopicsRow{Name: name, Periods: periods}
	}
	for name, c := range map[string]struct {
		weeks  int32
		topics []dbgen.SchemeTopicsRow
		want   string
	}{
		"S1 Mathematics, Term 1":         {12, []dbgen.SchemeTopicsRow{topic("A", 15), topic("B", 15)}, "1A3 2A3 3A3 4A3 5A3 6B3 7B3 8B3 9B3 10B3"},
		"two short topics share a week":  {2, []dbgen.SchemeTopicsRow{topic("A", 3), topic("B", 5)}, "1A3 1B1 2B4"},
		"no periods, a week each":        {12, []dbgen.SchemeTopicsRow{topic("A", 0), topic("B", 0)}, "1A0 2B0"},
		"some with, some without":        {3, []dbgen.SchemeTopicsRow{topic("A", 4), topic("B", 0), topic("C", 4)}, "1A4 2B0 3C4"},
		"never past the last week":       {20, manyTopics(25), "last 20"},
		"no topics":                      {12, nil, ""},
		"more periods than a week holds": {1, []dbgen.SchemeTopicsRow{topic("A", 90)}, "1A40 2A40 3A10"},
	} {
		got := planWeeks(c.topics, c.weeks)
		if c.want == "last 20" {
			if len(got) != 25 || got[24].Week != 20 {
				t.Errorf("%s: %v", name, got)
			}
			continue
		}
		var said []string
		for _, w := range got {
			said = append(said, fmt.Sprintf("%d%s%d", w.Week, w.Topic.Name, w.Periods))
		}
		if s := strings.Join(said, " "); s != c.want {
			t.Errorf("%s: %s, want %s", name, s, c.want)
		}
	}
}

func manyTopics(n int) []dbgen.SchemeTopicsRow {
	return make([]dbgen.SchemeTopicsRow, n)
}

func TestATermKeepsItsOwnTopicsAndThoseWithoutATerm(t *testing.T) {
	all := []dbgen.SchemeTopicsRow{{Name: "one", Term: 1}, {Name: "two", Term: 2}, {Name: "any"}, {Name: "chosen", Term: 2, ChoiceGroup: "x"}}
	for term, want := range map[int32]string{2: "two any", 1: "one any", 0: "one two any"} {
		var got []string
		for _, x := range termTopics(all, term) {
			got = append(got, x.Name)
		}
		if s := strings.Join(got, " "); s != want {
			t.Errorf("term %d: %s, want %s", term, s, want)
		}
	}
	if len(all) != 4 || all[0].Name != "one" {
		t.Errorf("the topics read are left as they were: %v", all)
	}
}

func TestATermsWeeksAndNumber(t *testing.T) {
	day := func(s string) pgtype.Date {
		d, err := time.Parse(time.DateOnly, s)
		return pgtype.Date{Time: d, Valid: err == nil}
	}
	for _, c := range []struct {
		start, end string
		want       int32
	}{{"2026-02-02", "2026-02-08", 1}, {"2026-02-02", "2026-02-09", 2}, {"2026-02-10", "2026-05-01", 12}, {"2026-01-01", "2026-12-31", 20}, {"", "2026-05-01", 20}} {
		if got := weeksBetween(day(c.start), day(c.end)); got != c.want {
			t.Errorf("%s to %s: %d weeks, want %d", c.start, c.end, got, c.want)
		}
	}
	for name, want := range map[string]int32{"Term 3 2026": 3, "2027 term 1": 1, "Semester 2": 2, "First term": 0, "Term 12": 0} {
		if got := termNamed(name); got != want {
			t.Errorf("%s: %d, want %d", name, got, want)
		}
	}
}
