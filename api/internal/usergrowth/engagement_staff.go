package usergrowth

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// The records behind the figures on classes, marking and families. Each answers a day, an item, an amount, and the
// country and school it belongs to.
const (
	schoolOf = `(SELECT m.institution_id FROM institutions_institutionmembership m WHERE m.user_id = u.id AND m.status = 'active' ORDER BY m.joined_at, m.id LIMIT 1)`

	// Whoever was excused wasn't expected.
	attendanceRecords = `SELECT (la.recorded_at AT TIME ZONE 'Africa/Kampala')::date, x.item, 1::bigint, i.country_code, i.id
		FROM lessons_lessonattendance la JOIN lessons_lesson l ON l.id = la.lesson_id JOIN classes_class c ON c.id = l.parent_class_id
		JOIN institutions_institution i ON i.id = c.institution_id, LATERAL (VALUES ('expected'), ('attended')) x(item)
		WHERE EXISTS (SELECT 1 FROM live_sessions_livesession s WHERE s.lesson_id = l.id) AND la.status <> 'excused' AND (x.item = 'expected' OR la.status <> 'absent')`
	gradingRecords = `SELECT (g.graded_at AT TIME ZONE 'Africa/Kampala')::date, x.item,
		  CASE x.item WHEN 'pieces' THEN 1 ELSE GREATEST(0, extract(epoch FROM g.graded_at - s.submitted_at) / 60) END::bigint, u.country_code, ` + schoolOf + `
		FROM grading_graderecord g JOIN assessments_submission s ON s.id = g.submission_id AND s.submitted_at IS NOT NULL
		JOIN accounts_user u ON u.id = s.student_id, LATERAL (VALUES ('pieces'), ('minutes')) x(item)`
	lessonRecords = `SELECT (s.scheduled_start AT TIME ZONE 'Africa/Kampala')::date, '', 1::bigint, i.country_code, i.id
		FROM live_sessions_livesession s JOIN lessons_lesson l ON l.id = s.lesson_id JOIN classes_class c ON c.id = l.parent_class_id
		JOIN institutions_institution i ON i.id = c.institution_id WHERE s.status = 'completed' AND s.scheduled_start IS NOT NULL`
	digestRecords = `SELECT (d.created_at AT TIME ZONE 'Africa/Kampala')::date, x.item, 1::bigint, u.country_code,
		  (SELECT m.institution_id FROM institutions_institutionmembership m WHERE m.user_id = d.student_id AND m.status = 'active' ORDER BY m.joined_at, m.id LIMIT 1)
		FROM digest_links d JOIN accounts_user u ON u.id = d.parent_id, LATERAL (VALUES ('sent'), ('opened')) x(item)
		WHERE x.item = 'sent' OR d.opened_at IS NOT NULL`
	replyRecords = `SELECT (m.created_at AT TIME ZONE 'Africa/Kampala')::date, '', 1::bigint, u.country_code,
		  (SELECT ms.institution_id FROM accounts_parentprofile pp JOIN parent_portal_parentstudentlink l ON l.parent_profile_id = pp.id AND l.consent_status = 'approved'
		     JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id JOIN institutions_institutionmembership ms ON ms.user_id = sp.user_id AND ms.status = 'active'
		   WHERE pp.user_id = u.id ORDER BY ms.joined_at, ms.id LIMIT 1)
		FROM parent_chat_messages m JOIN parent_message_threads t ON t.id = m.thread_id JOIN accounts_user u ON u.id = t.parent_user_id WHERE m.sender_side = 'me'`
)

// readStaff counts live attendance, marking, lessons, digests and parents' replies. They follow the region, the school
// and whether people are at one; a role, class, curriculum or platform doesn't divide them.
func (h *Handler) readStaff(ctx context.Context, seg segment, win dayWindow, out *Engagement, counts *engagementCounts) error {
	read := map[string]map[string]beforeAndNow{}
	for measure, records := range map[string]string{
		"live_attendance": attendanceRecords, "grading": gradingRecords, "lessons": lessonRecords, "digests": digestRecords, "replies": replyRecords,
	} {
		got, err := h.tallyOf(ctx, measure, records, seg, win)
		if err != nil {
			return err
		}
		read[measure] = got
	}
	live, grading, digests := read["live_attendance"], read["grading"], read["digests"]
	counts.Attendance = attendanceCount{Expected: live["expected"].Now, Attended: live["attended"].Now}
	counts.Grading = gradingCount{Minutes: grading["minutes"].Now, Pieces: grading["pieces"].Now, MinutesBefore: grading["minutes"].Before, PiecesBefore: grading["pieces"].Before}
	counts.Digests = digestCount{Sent: digests["sent"].Now, Opened: digests["opened"].Now, SentBefore: digests["sent"].Before, OpenedBefore: digests["opened"].Before}
	counts.Lessons, counts.Replies = read["lessons"][""], read["replies"][""]
	out.Lessons, out.Replies = counts.Lessons.Now, counts.Replies.Now
	return nil
}

// tallyOf adds up a measure in the window and the one before. Up to the last day Maple brought forward for it, that
// history is what counts; after it, the records are. The history doesn't know schools, so one school's are its records.
func (h *Handler) tallyOf(ctx context.Context, measure, records string, seg segment, win dayWindow) (map[string]beforeAndNow, error) {
	var a arguments
	name := a.add(measure)
	from, through, before := a.add(win.from()), a.add(win.through), a.add(win.from().AddDate(0, 0, -win.days))
	recordsOf, historyOf := "true", "h.measure = "+name
	if seg.countries != nil {
		c := a.add(seg.countries)
		recordsOf, historyOf = recordsOf+" AND r.country = ANY("+c+")", historyOf+" AND h.country = ANY("+c+")"
	}
	switch seg.context {
	case "school":
		recordsOf, historyOf = recordsOf+" AND r.school IS NOT NULL", historyOf+" AND h.context = 'school'"
	case "independent":
		recordsOf, historyOf = recordsOf+" AND r.school IS NULL", historyOf+" AND h.context = 'independent'"
	}
	if seg.school != 0 {
		recordsOf, historyOf = recordsOf+" AND r.school = "+a.add(seg.school), "false AND "+historyOf
	} else {
		recordsOf += " AND r.day > COALESCE((SELECT max(day) FROM growth_history WHERE measure = " + name + "), '-infinity'::date)"
	}
	rows, err := h.pool.Query(ctx, `WITH r (day, item, amount, country, school) AS (`+records+`), t AS (
			SELECT r.day, r.item, r.amount FROM r WHERE `+recordsOf+` UNION ALL SELECT h.day, h.item, h.amount FROM growth_history h WHERE `+historyOf+`)
		SELECT item, COALESCE(sum(amount) FILTER (WHERE day >= `+from+`::date), 0)::bigint, COALESCE(sum(amount) FILTER (WHERE day < `+from+`::date), 0)::bigint
		FROM t WHERE day >= `+before+`::date AND day <= `+through+`::date GROUP BY item`, a.list...)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", measure, err)
	}
	out := map[string]beforeAndNow{}
	var item string
	var n beforeAndNow
	if _, err := pgx.ForEachRow(rows, []any{&item, &n.Now, &n.Before}, func() error {
		out[item] = n
		return nil
	}); err != nil {
		return nil, fmt.Errorf("%s: %w", measure, err)
	}
	return out, nil
}
