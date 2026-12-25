// Package squadweek is what a study squad did this week, from its learners' own records: the practice questions they
// solved in the squad's subject, the days most of them practised, and what happened in their room. The learner's squad
// page drew these from stored figures that nothing worked out (academic workflow audit of 24 December 2026, F-62). It is
// practice, shown as practice: no mark, level or teacher's judgement is made from it.
package squadweek

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

const (
	// eachSolves is the week's goal for each learner in the squad, until a teacher can set one.
	eachSolves = 10
	// lookBack is how many days a streak is followed back.
	lookBack = 90
	weekDays = 7
)

// The state of a day of the week, as the page draws it.
const (
	done   = "done"
	today  = "today"
	missed = "missed"
	next   = "next"
)

// Solved is how many different questions a learner got right this week and this month.
type Solved struct{ Week, Month int }

// Week is a squad's week so far, Monday to Sunday in Uganda.
type Week struct {
	Solved                        map[int64]Solved
	Target, DaysLeft              int
	StreakDays                    int
	Days                          []string
	Sessions, Resources, Messages int
}

// Total is what the squad solved together this week.
func (w Week) Total() int {
	total := 0
	for _, s := range w.Solved {
		total += s.Week
	}
	return total
}

// Label is the week's goal in words.
func (w Week) Label() string { return fmt.Sprintf("Solve %d practice questions together", w.Target) }

// DB is a pool or a transaction.
type DB interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// practised is what the learners in squad $1 today tried in its subject since the day $2: each question of an exercise,
// and each past paper as a whole. A timed paper counts once it is handed in.
const practised = `
	WITH squad AS (
	  SELECT i.subject_id AS subject, u.name::text AS named FROM study_squads s
	    LEFT JOIN classes_class c ON c.id = s.class_id LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
	    LEFT JOIN curriculum_subject u ON u.id = i.subject_id WHERE s.id = $1
	), tried AS (
	  SELECT m.user_id, (a.submitted_at AT TIME ZONE 'Africa/Kampala')::date AS day, 'exercise ' || a.exercise_id || ' ' || r.key AS what,
	         CASE WHEN r.value ->> 'correct' = 'true' THEN 1 ELSE 0 END AS solved
	    FROM squad CROSS JOIN study_squad_standing_members m JOIN exercise_attempts a ON a.learner_id = m.user_id
	    JOIN exercises x ON x.id = a.exercise_id AND (squad.subject IS NULL OR x.subject_id = squad.subject)
	    CROSS JOIN LATERAL jsonb_each(CASE jsonb_typeof(a.results) WHEN 'object' THEN a.results ELSE '{}'::jsonb END) r
	   WHERE m.squad_id = $1 AND a.submitted_at >= $2::date::timestamp AT TIME ZONE 'Africa/Kampala'
	  UNION ALL
	  SELECT m.user_id, (a.created_at AT TIME ZONE 'Africa/Kampala')::date, 'paper ' || a.paper_id, a.correct
	    FROM squad CROSS JOIN study_squad_standing_members m JOIN practice_attempts a ON a.user_id = m.user_id
	    JOIN practice_papers p ON p.id = a.paper_id AND (squad.subject IS NULL OR lower(p.subject_name) = lower(squad.named))
	   WHERE m.squad_id = $1 AND a.answered > 0 AND (a.completed OR a.mode = 'practice') AND a.created_at >= $2::date::timestamp AT TIME ZONE 'Africa/Kampala'
	)`

// Of reads the squad's week at now.
func Of(ctx context.Context, db DB, squad int64, now time.Time) (Week, error) {
	local := now.In(schoolday.Zone)
	day := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, time.UTC)
	since := (int(day.Weekday()) + weekDays - 1) % weekDays
	monday, first := day.AddDate(0, 0, -since), day.AddDate(0, 0, 1-day.Day())
	out := Week{Solved: map[int64]Solved{}, DaysLeft: weekDays - since}

	from := monday
	if first.Before(from) {
		from = first
	}
	// A question got right twice is one question; a paper gone over again counts at its best.
	rows, err := db.Query(ctx, practised+`, best AS (
		  SELECT user_id, what, max(solved) FILTER (WHERE day >= $3::date) AS week, max(solved) FILTER (WHERE day >= $4::date) AS month FROM tried GROUP BY 1, 2)
		SELECT m.user_id, COALESCE(sum(b.week), 0)::int, COALESCE(sum(b.month), 0)::int
		  FROM study_squad_standing_members m LEFT JOIN best b ON b.user_id = m.user_id WHERE m.squad_id = $1 GROUP BY 1`, squad, from, monday, first)
	if err != nil {
		return out, fmt.Errorf("what a squad solved: %w", err)
	}
	var who int64
	var s Solved
	if _, err := pgx.ForEachRow(rows, []any{&who, &s.Week, &s.Month}, func() error {
		out.Solved[who] = s
		return nil
	}); err != nil {
		return out, fmt.Errorf("what a squad solved: %w", err)
	}
	out.Target = eachSolves * len(out.Solved)

	kept, err := keptDays(ctx, db, squad, day.AddDate(0, 0, -lookBack), len(out.Solved))
	if err != nil {
		return out, err
	}
	out.StreakDays, out.Days = streak(kept, day, monday)

	if err := db.QueryRow(ctx, `SELECT
		(SELECT count(*)::int FROM study_squad_sessions e WHERE e.squad_id = $1 AND e.status <> 'cancelled' AND e.starts_at BETWEEN ($2::date::timestamp AT TIME ZONE 'Africa/Kampala') AND $3),
		(SELECT count(*)::int FROM study_squad_resources r WHERE r.squad_id = $1 AND r.given_at >= $2::date::timestamp AT TIME ZONE 'Africa/Kampala'),
		(SELECT count(*)::int FROM study_squad_messages g WHERE g.squad_id = $1 AND g.activity_id IS NULL AND g.removed_at IS NULL AND g.held_at IS NULL
		    AND g.created_at >= $2::date::timestamp AT TIME ZONE 'Africa/Kampala')`, squad, monday, now).Scan(&out.Sessions, &out.Resources, &out.Messages); err != nil {
		return out, fmt.Errorf("what happened in a squad: %w", err)
	}
	return out, nil
}

// keptDays are the days on which at least half the squad practised.
func keptDays(ctx context.Context, db DB, squad int64, from time.Time, members int) (map[time.Time]bool, error) {
	rows, err := db.Query(ctx, practised+` SELECT day FROM tried GROUP BY day HAVING count(DISTINCT user_id) * 2 >= $3::int`, squad, from, max(members, 1))
	if err != nil {
		return nil, fmt.Errorf("the days a squad practised: %w", err)
	}
	out := map[time.Time]bool{}
	var day time.Time
	if _, err := pgx.ForEachRow(rows, []any{&day}, func() error {
		out[day.UTC()] = true
		return nil
	}); err != nil {
		return nil, fmt.Errorf("the days a squad practised: %w", err)
	}
	return out, nil
}

// streak is how many days running the squad kept, today among them once it is kept, and each day of this week.
func streak(kept map[time.Time]bool, day, monday time.Time) (days int, week []string) {
	at := day
	if !kept[at] {
		at = at.AddDate(0, 0, -1)
	}
	for ; kept[at]; at = at.AddDate(0, 0, -1) {
		days++
	}
	for i := range weekDays {
		d := monday.AddDate(0, 0, i)
		switch {
		case kept[d]:
			week = append(week, done)
		case d.Equal(day):
			week = append(week, today)
		case d.Before(day):
			week = append(week, missed)
		default:
			week = append(week, next)
		}
	}
	return days, week
}
