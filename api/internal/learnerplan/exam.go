package learnerplan

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// The exam a learner's plan aims at until they choose for themselves: their own class's, in the year they reach it.

const (
	ugandan = "UG_CBC"
	// examMonth is when UNEB's PLE, UCE and UACE are sat or under way.
	examMonth = time.November
	// dateForm is how a target date is written: "Nov 2029".
	dateForm = "Jan 2006"
)

// ugandanExams are UNEB's by the last class that sits each, as curriculum_classlevel numbers them: P7, S4 and S6.
var ugandanExams = []struct {
	lastGrade int
	name      string
}{{7, "PLE"}, {11, "UCE"}, {13, "UACE"}}

// place is the learner's class: its curriculum's track and its number in it. Zero where Maple does not know it.
type place struct {
	track string
	grade int
}

// exam is the exam ahead of the class and the date it falls on, "" where there is none ahead.
func (p place) exam(now time.Time) (name, date string) {
	if p.track != ugandan || p.grade == 0 {
		return "", ""
	}
	for _, e := range ugandanExams {
		if p.grade > e.lastGrade {
			continue
		}
		year := now.Year() + e.lastGrade - p.grade
		if year == now.Year() && now.Month() > examMonth {
			return e.name, "" // sat this year already
		}
		return e.name, fmt.Sprintf("%s %d", examMonth.String()[:3], year)
	}
	return "", ""
}

// offer is t with the learner's own exam date among the ones to choose from.
func (p place) offer(t Template, now time.Time) Template {
	out := t
	if _, date := p.exam(now); date != "" {
		out.Targets = withDate(t.Targets, date)
	}
	return out
}

// keeping is t with what the learner chose before among the choices. The offer moves on, with the new year above all,
// and a plan made earlier can still be changed: every change saves the whole plan.
func (t Template) keeping(m Mine) Template {
	out := t
	out.Goals, out.Targets = with(t.Goals, m.Goal), withDate(t.Targets, m.Target)
	out.Lengths, out.Styles, out.Addable = with(t.Lengths, m.Weeks), with(t.Styles, m.Style), with(t.Addable, m.Subjects...)
	return out
}

// with is list with each of own it lacks at the end. The list itself is left alone, as it is every learner's.
func with[T comparable](list []T, own ...T) []T {
	out := slices.Clone(list)
	for _, x := range own {
		var none T
		if x != none && !slices.Contains(out, x) {
			out = append(out, x)
		}
	}
	return out
}

// withDate is dates ("Nov 2029") with date in its place among them.
func withDate(dates []string, date string) []string {
	out := with(dates, date)
	slices.SortStableFunc(out, func(a, b string) int {
		x, errX := time.Parse(dateForm, a)
		y, errY := time.Parse(dateForm, b)
		if errX != nil || errY != nil {
			return 0
		}
		return x.Compare(y)
	})
	return out
}

// fresh is the plan of a learner who hasn't set one: their own exam and its date where the offer has them, else its
// first choices, and its usual length.
func (p place) fresh(t Template, now time.Time) Mine {
	weeks := t.Weeks
	if weeks == 0 {
		weeks = first(t.Lengths)
	}
	m := Mine{Goal: first(t.Goals), Target: first(t.Targets), Weeks: weeks, Style: first(t.Styles)}
	name, date := p.exam(now)
	if i := slices.IndexFunc(t.Goals, func(g string) bool { return name != "" && slices.Contains(strings.Fields(g), name) }); i >= 0 {
		m.Goal = t.Goals[i]
	}
	if date != "" {
		m.Target = date
	}
	return tidy(m)
}

// placeOf is the learner's class: their home class at school, else another class of theirs, else the one they chose
// when they set up their account.
func (h *Handler) placeOf(ctx context.Context, userID int64) (place, error) {
	var p place
	err := h.pool.QueryRow(ctx, `
		SELECT tr.code, cl.internal_canonical_grade FROM (
		  SELECT c.class_level_id AS level, CASE WHEN c.institution_subject_id IS NULL THEN 0 ELSE 1 END AS choice, e.enrolled_at AS at
		    FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		   WHERE e.student_id = $1 AND e.status = 'active' AND c.institution_id IS NOT NULL
		  UNION ALL
		  SELECT s.class_level_id, 2, NULL FROM account_setups s WHERE s.account_id = $1 AND s.class_level_id IS NOT NULL
		) own
		JOIN curriculum_classlevel cl ON cl.id = own.level
		JOIN curriculum_educationlevel el ON el.id = cl.level_id
		JOIN curriculum_curriculumtrack tr ON tr.id = el.track_id
		ORDER BY own.choice, own.at DESC NULLS LAST LIMIT 1`, userID).Scan(&p.track, &p.grade)
	if errors.Is(err, pgx.ErrNoRows) {
		return place{}, nil
	}
	if err != nil {
		return place{}, fmt.Errorf("read the learner's class: %w", err)
	}
	return p, nil
}
