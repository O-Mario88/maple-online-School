package main

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/squadsession"
)

// sessionDays are the days of the week the sample's sessions name, such as "Mon, 2 Nov • 7:00 PM – 8:00 PM".
var sessionDays = map[string]time.Weekday{"Sun": time.Sunday, "Mon": time.Monday, "Tue": time.Tuesday, "Wed": time.Wednesday,
	"Thu": time.Thursday, "Fri": time.Friday, "Sat": time.Saturday}

const reminderLead = 15 * time.Minute

// comingAt is the next time after now that falls on a sample session's day and hours.
func comingAt(when string, now time.Time) (starts, ends time.Time, err error) {
	day, hours, ok := strings.Cut(when, " • ")
	from, to, ok2 := strings.Cut(hours, " – ")
	weekday, ok3 := sessionDays[strings.SplitN(day, ",", 2)[0]]
	if !ok || !ok2 || !ok3 {
		return starts, ends, fmt.Errorf("the sample session's time %q is not a day and its hours", when)
	}
	f, err := time.Parse("3:04 PM", from)
	if err != nil {
		return starts, ends, fmt.Errorf("the sample session's start: %w", err)
	}
	t, err := time.Parse("3:04 PM", to)
	if err != nil {
		return starts, ends, fmt.Errorf("the sample session's end: %w", err)
	}
	local := now.In(schoolday.Zone)
	ahead := (int(weekday) - int(local.Weekday()) + 7) % 7
	starts = time.Date(local.Year(), local.Month(), local.Day()+ahead, f.Hour(), f.Minute(), 0, 0, schoolday.Zone)
	if !starts.After(now) {
		starts = starts.AddDate(0, 0, 7)
	}
	return starts, starts.Add(t.Sub(f)), nil
}

// signedInLast puts the learner whose page this is after the others, so that their own Remind Me is still to press
// wherever the others already make up the sample's count.
func signedInLast(members []string, me string) []string {
	out := make([]string, 0, len(members))
	for _, m := range members {
		if m != me {
			out = append(out, m)
		}
	}
	if contains(members, me) {
		out = append(out, me)
	}
	return out
}

// seedSquadSessions plans the sample's sessions on their next day, with a reminder for each learner who is going.
func seedSquadSessions(ctx context.Context, pool *pgxpool.Pool, squad int64, sample any, members []string, accounts map[string]int64) error {
	list, _ := sample.([]any)
	for i, x := range list {
		m, _ := x.(map[string]any)
		title := asString(m["title"])
		starts, ends, err := comingAt(asString(m["when"]), time.Now())
		if err != nil {
			return err
		}
		var id int64
		if err := pool.QueryRow(ctx, `
			INSERT INTO study_squad_sessions (squad_id, ref_key, when_label, title, question, starts_at, ends_at, respond_by, sort_order)
			VALUES ($1, $2, '', $3, $4, $5, $6, $7, $8)
			ON CONFLICT (squad_id, ref_key) DO UPDATE SET title = EXCLUDED.title, question = EXCLUDED.question, starts_at = EXCLUDED.starts_at,
			       ends_at = EXCLUDED.ends_at, respond_by = EXCLUDED.respond_by RETURNING id`,
			squad, asString(m["id"]), title, "Which step of this is hardest for you, and what have you tried?", starts, ends, ends.AddDate(0, 0, 2), i+1).Scan(&id); err != nil {
			return fmt.Errorf("seed the session %q: %w", title, err)
		}
		going := asStrings(m["going"])
		for _, key := range members {
			if len(going) >= asInt(m["count"]) {
				break
			}
			if !contains(going, key) {
				going = append(going, key)
			}
		}
		for _, key := range going {
			account, ok := accounts[key]
			if !ok {
				continue
			}
			if _, err := pool.Exec(ctx, `INSERT INTO learner_reminders (user_id, item, title, starts_at, send_at) VALUES ($1, $2, $3, $4, $5)
				ON CONFLICT (user_id, item) DO UPDATE SET starts_at = EXCLUDED.starts_at, send_at = EXCLUDED.send_at, sent_at = NULL`,
				account, squadsession.ReminderItem(id), title, starts, starts.Add(-reminderLead)); err != nil {
				return fmt.Errorf("seed a reminder of %q: %w", title, err)
			}
		}
	}
	return nil
}
