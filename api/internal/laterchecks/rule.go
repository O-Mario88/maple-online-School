// Package laterchecks decides when a learner who has shown a skill is asked to show it again (Edwin, 2 January 2027):
// at 2, 7, 21 and 45 days and near the end of term, at most one a day. A school may change its own learners' days; every
// learner with no school follows Maple's. The days are Maple's own, never NCDC's or UNEB's. A check is there to remember
// by: it changes no mark.
package laterchecks

import (
	"cmp"
	"slices"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

// beforeTermEnds leaves a learner time to study what has slipped before the term is over.
const beforeTermEnds = 14

// Policy is the days after a skill is first shown, the soonest first, and whether it is asked for near the end of term.
type Policy struct {
	Version   int   `json:"version"`
	Days      []int `json:"days"`
	EndOfTerm bool  `json:"end_of_term"`
}

// Maple is the policy of every learner with no school, and of a school until it sets its own. It is version 0.
var Maple = Policy{Days: []int{2, 7, 21, 45}, EndOfTerm: true}

// Day is a day on the schools' clock, counted from 1 January 1970.
type Day int

const secondsADay = 24 * 60 * 60

// DayOf is the school day of an instant.
func DayOf(t time.Time) Day {
	_, offset := t.In(schoolday.Zone).Zone()
	return Day((t.Unix() + int64(offset)) / secondsADay)
}

// String is the day as YYYY-MM-DD.
func (d Day) String() string {
	return time.Unix(int64(d)*secondsADay, 0).UTC().Format(time.DateOnly)
}

// Schedule is a policy with the last days of the learner's terms, the earliest first.
type Schedule struct {
	Policy
	TermEnds []Day
}

// Next is the day a skill first shown on one day, and last shown on another, is to be shown again; false when nothing
// more is asked. A check done late takes the place of the ones it has passed.
func (s Schedule) Next(shown, last Day) (Day, bool) {
	days := make([]Day, 0, len(s.Days)+1)
	for _, n := range s.Days {
		days = append(days, shown+Day(n))
	}
	if s.EndOfTerm {
		if i := slices.IndexFunc(s.TermEnds, func(end Day) bool { return end >= shown }); i >= 0 {
			days = append(days, s.TermEnds[i]-beforeTermEnds)
		}
	}
	slices.Sort(days)
	i := slices.IndexFunc(days, func(d Day) bool { return d > last && d > shown })
	if i < 0 {
		return 0, false
	}
	return days[i], true
}

// Work is one piece of a learner's own work on a topic. First is whether it was their first try at it: a later try has
// already seen the answers, so it can't be what first showed the skill.
type Work struct {
	Topic       int64
	On          Day
	Good, First bool
}

// Standing is where one topic has got to for a learner.
type Standing struct {
	Topic int64
	Shown Day // when they first showed it, or showed it again after it slipped
	Last  Day // when they last did
	// Due is the day it is to be shown again, 0 where nothing more is asked.
	Due Day
	// Missed is the day a check didn't show it, 0 unless it has slipped and not been shown since.
	Missed Day
}

// Standings reads each topic's work, oldest first. Work between two checks says nothing either way: a learner may meet
// something harder on the same topic without having forgotten it.
func (s Schedule) Standings(work []Work) []Standing {
	of := map[int64]*Standing{}
	order := []int64{}
	for _, w := range work {
		at := of[w.Topic]
		switch {
		case at == nil:
			if w.Good && w.First {
				of[w.Topic] = s.start(w)
				order = append(order, w.Topic)
			}
		case at.Missed != 0:
			// On the same day, only questions they hadn't met before: the answers to the others have just been seen.
			if w.Good && (w.On > at.Missed || w.First) {
				*at = *s.start(w)
			}
		case at.Due == 0 || w.On < at.Due:
		case w.Good:
			at.Last = w.On
			at.Due, _ = s.Next(at.Shown, w.On)
		default:
			at.Missed, at.Due = w.On, 0
		}
	}
	out := make([]Standing, 0, len(order))
	for _, topic := range order {
		out = append(out, *of[topic])
	}
	return out
}

func (s Schedule) start(w Work) *Standing {
	due, _ := s.Next(w.On, w.On)
	return &Standing{Topic: w.Topic, Shown: w.On, Last: w.On, Due: due}
}

// Today is what the learner is asked for on a day: at most one topic to show again, the longest waiting, and none once
// they have done one; and the topics that slipped, the latest first.
func Today(all []Standing, today Day) (check *Standing, slipped []Standing) {
	done := false
	for i, s := range all {
		done = done || s.Missed == today || (s.Last == today && s.Last != s.Shown)
		if s.Missed != 0 {
			slipped = append(slipped, s)
		}
		if s.Due != 0 && s.Due <= today && (check == nil || s.Due < check.Due) {
			check = &all[i]
		}
	}
	if done {
		check = nil
	}
	slices.SortStableFunc(slipped, func(a, b Standing) int { return cmp.Compare(b.Missed, a.Missed) })
	return check, slipped
}
