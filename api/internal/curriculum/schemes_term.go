package curriculum

import (
	"regexp"
	"slices"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// plannedWeek is a topic in one week of a scheme started from the curriculum; Periods is 0 where the syllabus gives none.
type plannedWeek struct {
	Week    int32
	Periods int32
	Topic   dbgen.SchemeTopicsRow
}

// termTopics are the topics a scheme for the curriculum's term covers, in the curriculum's order: that term's, and any
// the curriculum gives no term. An unknown term (0) leaves the whole year. A group of the school's choice is left out:
// Maple does not pick for the school.
func termTopics(topics []dbgen.SchemeTopicsRow, term int32) []dbgen.SchemeTopicsRow {
	return slices.DeleteFunc(slices.Clone(topics), func(t dbgen.SchemeTopicsRow) bool {
		return t.ChoiceGroup != "" || (term > 0 && t.Term > 0 && t.Term != term)
	})
}

// planWeeks lays the topics over the term's weeks. The syllabus gives a topic's periods for the whole of it, so each
// week holds the fewest that fit them all in the term, a long topic runs over several weeks and two short ones may
// share one. A topic without periods takes a week of its own. The teacher moves them from there.
func planWeeks(topics []dbgen.SchemeTopicsRow, weeks int32) []plannedWeek {
	var periods, untimed int32
	for _, t := range topics {
		periods += t.Periods
		if t.Periods == 0 {
			untimed++
		}
	}
	timed := max(weeks-untimed, 1)
	aWeek := min(max((periods+timed-1)/timed, 1), maxSchemePeriods)
	out := []plannedWeek{}
	week, room := int32(0), int32(0)
	next := func() { week, room = min(week+1, maxSchemeWeek), aWeek }
	for _, t := range topics {
		if t.Periods == 0 {
			next()
			out, room = append(out, plannedWeek{Week: week, Topic: t}), 0
			continue
		}
		for left := t.Periods; left > 0; {
			if room == 0 {
				next()
			}
			now := min(left, room)
			out = append(out, plannedWeek{Week: week, Periods: now, Topic: t})
			left, room = left-now, room-now
		}
	}
	return out[:min(len(out), maxSchemeWeeks)]
}

// weeksBetween is how many weeks a term has, at most what a scheme holds; one without dates has them all.
func weeksBetween(start, end pgtype.Date) int32 {
	if !start.Valid || !end.Valid || end.Time.Before(start.Time) {
		return maxSchemeWeek
	}
	const week = 7 * 24 * time.Hour
	return int32(min((end.Time.Sub(start.Time)+24*time.Hour+week-1)/week, maxSchemeWeek))
}

var termNumber = regexp.MustCompile(`(?i)\b(?:term|semester)\s*([1-3])\b`)

// termNamed is the number in a term's name ("Term 2 2027"), or 0.
func termNamed(name string) int32 {
	m := termNumber.FindStringSubmatch(name)
	if m == nil {
		return 0
	}
	n, _ := strconv.Atoi(m[1])
	return int32(n)
}
