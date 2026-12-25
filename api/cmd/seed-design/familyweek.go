package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The parent's Attendance page reads the child's own registers, so the design's week is stored as the records behind
// it: the gate's scans, the school's daily register and what the parent told the school. The page opens on the first
// linked child, who has the design's week up to yesterday; today's gate belongs to the school's Attendance page.

// familyDay is one day of the design's week, by its weekday.
type familyDay struct {
	arrived string // "07:42", or "" for a day away
	late    bool
	reason  string // what the parent told the school, or ""
	note    string
}

// familyDays reads the design's feed: "Arrived 08:21 · bus delay" or "Sick · excused by you".
func familyDays(raw json.RawMessage) (map[string]familyDay, error) {
	var fam familyExtrasExport
	if err := json.Unmarshal(raw, &fam); err != nil {
		return nil, fmt.Errorf("parse the attendance feed: %w", err)
	}
	out := map[string]familyDay{}
	for _, d := range fam.AttendanceFeed {
		said, more, _ := strings.Cut(d.Detail, " · ")
		day := familyDay{late: d.Status == "late"}
		if clock, ok := strings.CutPrefix(said, "Arrived "); ok {
			day.arrived = clock
			if more != "" {
				day.reason, day.note = "Family", more
			}
		} else {
			day.reason = said
		}
		weekday, _, _ := strings.Cut(d.Day, " ")
		out[weekday] = day
	}
	if len(out) != schoolDays {
		return nil, fmt.Errorf("the attendance feed has %d school days, want %d", len(out), schoolDays)
	}
	return out, nil
}

func seedFamilyWeek(ctx context.Context, pool *pgxpool.Pool, exported pagesExport, parentEmail string, now time.Time) error {
	days, err := familyDays(exported.Pages["family"])
	if err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var parent, child, school, term int64
		var by *int64
		if err := tx.QueryRow(ctx, `
			SELECT pp.user_id, sp.user_id, r.institution_id, r.term_id, r.recorded_by_id
			  FROM parent_portal_parentstudentlink l JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
			  JOIN accounts_user p ON p.id = pp.user_id AND p.email = $1
			  JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
			  JOIN LATERAL (SELECT institution_id, term_id, recorded_by_id FROM attendance_dailyregister
			                 WHERE student_id = sp.user_id ORDER BY record_date DESC, id DESC LIMIT 1) r ON true
			 WHERE l.consent_status = 'approved' ORDER BY l.id LIMIT 1`, parentEmail).Scan(&parent, &child, &school, &term, &by); err != nil {
			return fmt.Errorf("the parent's first child on a register: %w", err)
		}
		today := now.In(schoolZone).Format(time.DateOnly)
		for _, date := range schoolDaysSoFar(mondayOf(now), now) {
			on, err := time.ParseInLocation(time.DateOnly, date, schoolZone)
			if err != nil {
				return err
			}
			if date == today {
				continue
			}
			if err := storeFamilyDay(ctx, tx, days[on.Format("Mon")], on, parent, child, school, term, by); err != nil {
				return fmt.Errorf("%s: %w", date, err)
			}
		}
		return nil
	})
}

func storeFamilyDay(ctx context.Context, tx pgx.Tx, d familyDay, on time.Time, parent, child, school, term int64, by *int64) error {
	date, status := on.Format(time.DateOnly), "present"
	switch {
	case d.arrived == "":
		status = "absent"
	case d.late:
		status = "late"
	}
	if _, err := tx.Exec(ctx, `INSERT INTO attendance_dailyregister (record_date, status, notes, created_at, institution_id, recorded_by_id, student_id, term_id)
		VALUES ($1, $2, '', now(), $3, $4, $5, $6) ON CONFLICT (student_id, record_date) DO NOTHING`, date, status, school, by, child, term); err != nil {
		return fmt.Errorf("the register: %w", err)
	}
	if d.arrived != "" {
		at, err := time.ParseInLocation("2006-01-02 15:04", date+" "+d.arrived, schoolZone)
		if err != nil {
			return fmt.Errorf("the time %q: %w", d.arrived, err)
		}
		result := "ok"
		if d.late {
			result = "late"
		}
		if _, err := tx.Exec(ctx, `INSERT INTO school_gate_scans (school_id, person_id, person_role, mode, result, scanned_at, client_key)
			SELECT $1, $2, 'student', 'entry', $3, $4, $5 WHERE NOT EXISTS (SELECT 1 FROM school_gate_scans WHERE client_key = $5)`,
			school, child, result, at, "design-family-"+date); err != nil {
			return fmt.Errorf("the gate: %w", err)
		}
	}
	if d.reason == "" {
		return nil
	}
	if _, err := tx.Exec(ctx, `INSERT INTO family_absence_excuses (parent_user_id, child_user_id, reason, note, excuse_date)
		SELECT $1, $2, $3, $4, $5::date WHERE NOT EXISTS (SELECT 1 FROM family_absence_excuses WHERE parent_user_id = $1 AND child_user_id = $2 AND excuse_date = $5::date)`,
		parent, child, d.reason, d.note, date); err != nil {
		return fmt.Errorf("what the parent said: %w", err)
	}
	return nil
}
