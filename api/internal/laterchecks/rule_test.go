package laterchecks

import (
	"testing"
	"time"
)

var maple = Schedule{Policy: Maple}

func TestADayIsTheSchoolsDay(t *testing.T) {
	late := time.Date(2027, 1, 2, 21, 30, 0, 0, time.UTC) // half past midnight in Kampala
	if got := DayOf(late).String(); got != "2027-01-03" {
		t.Errorf("DayOf = %s", got)
	}
}

func TestASkillComesBackAtTheSetDaysAndNearTheEndOfTerm(t *testing.T) {
	term := Schedule{Policy: Maple, TermEnds: []Day{50, 170}}
	for name, c := range map[string]struct {
		s           Schedule
		shown, last Day
		want        Day
		more        bool
	}{
		"two days on":                        {maple, 100, 100, 102, true},
		"then a week":                        {maple, 100, 102, 107, true},
		"a late check takes the ones passed": {maple, 100, 110, 121, true},
		"after the last there is no more":    {maple, 100, 145, 0, false},
		"two weeks before the term ends":     {term, 120, 145, 156, true},
		"shown in the last two weeks":        {term, 160, 205, 0, false},
		"a school's own days":                {Schedule{Policy: Policy{Days: []int{5, 30}}}, 100, 105, 130, true},
	} {
		if got, more := c.s.Next(c.shown, c.last); got != c.want || more != c.more {
			t.Errorf("%s: %d %v, want %d %v", name, got, more, c.want, c.more)
		}
	}
}

func TestWhatALearnersWorkSaysOfATopic(t *testing.T) {
	good := func(on Day) Work { return Work{Topic: 1, On: on, Good: true, First: true} }
	again := func(on Day) Work { return Work{Topic: 1, On: on, Good: true} }
	poor := func(on Day) Work { return Work{Topic: 1, On: on, First: true} }
	for name, c := range map[string]struct {
		work []Work
		want *Standing
	}{
		"nothing shown yet":                        {[]Work{poor(10)}, nil},
		"a second try can't first show it":         {[]Work{poor(10), again(10)}, nil},
		"shown":                                    {[]Work{good(10)}, &Standing{Topic: 1, Shown: 10, Last: 10, Due: 12}},
		"harder work before a check is nothing":    {[]Work{good(10), poor(11)}, &Standing{Topic: 1, Shown: 10, Last: 10, Due: 12}},
		"shown again, on a try seen before":        {[]Work{good(10), again(12)}, &Standing{Topic: 1, Shown: 10, Last: 12, Due: 17}},
		"slipped":                                  {[]Work{good(10), poor(13)}, &Standing{Topic: 1, Shown: 10, Last: 10, Missed: 13}},
		"the answers just seen don't mend it":      {[]Work{good(10), poor(13), again(13)}, &Standing{Topic: 1, Shown: 10, Last: 10, Missed: 13}},
		"other questions the same day do":          {[]Work{good(10), poor(13), good(13)}, &Standing{Topic: 1, Shown: 13, Last: 13, Due: 15}},
		"shown again after a slip, it starts over": {[]Work{good(10), poor(13), again(15)}, &Standing{Topic: 1, Shown: 15, Last: 15, Due: 17}},
		"kept to the end":                          {[]Work{good(10), again(12), again(17), again(31), again(55)}, &Standing{Topic: 1, Shown: 10, Last: 55}},
	} {
		got := maple.Standings(c.work)
		if (c.want == nil) != (len(got) == 0) || (c.want != nil && got[0] != *c.want) {
			t.Errorf("%s: %+v, want %+v", name, got, c.want)
		}
	}
}

func TestAtMostOneCheckADay(t *testing.T) {
	waiting, older, slip := Standing{Topic: 1, Shown: 90, Last: 90, Due: 97}, Standing{Topic: 2, Shown: 80, Last: 80, Due: 92}, Standing{Topic: 3, Shown: 70, Last: 77, Missed: 91}
	check, slipped := Today([]Standing{waiting, older, slip}, 100)
	if check == nil || check.Topic != 2 || len(slipped) != 1 {
		t.Errorf("the longest waiting comes first: %+v %+v", check, slipped)
	}
	if check, _ := Today([]Standing{waiting}, 96); check != nil {
		t.Errorf("asked before its day: %+v", check)
	}
	for name, did := range map[string]Standing{"shown again today": {Topic: 4, Shown: 90, Last: 100, Due: 111}, "missed today": {Topic: 4, Shown: 90, Last: 90, Missed: 100}} {
		if check, _ := Today([]Standing{waiting, did}, 100); check != nil {
			t.Errorf("%s: a second one is asked for: %+v", name, check)
		}
	}
	if check, _ := Today([]Standing{waiting, {Topic: 4, Shown: 100, Last: 100, Due: 102}}, 100); check == nil {
		t.Error("something new learned today is no check")
	}
}
