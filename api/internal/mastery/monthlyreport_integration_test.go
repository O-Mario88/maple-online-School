package mastery

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"
)

// The monthly "Your Investment in Learning" report on the parent's Fees & learning progress page (Edwin, 18 Dec
// 2026) comes from the child's records for the month: skills newly mastered, marks that rose, teachers' feedback on
// marked work, and the Skill Tree's weakest skills, where help at home counts.
func TestTheParentsMonthlyReportComesFromTheChildsMonth(t *testing.T) {
	iw := newIntelWorld(t)
	ctx := context.Background()
	var school, subject int64
	if err := iw.w.Pool.QueryRow(ctx, `SELECT c.institution_id, s.subject_id FROM classes_class c
		JOIN institutions_institutionsubject s ON s.id = c.institution_subject_id WHERE c.id = $1`, iw.class).Scan(&school, &subject); err != nil {
		t.Fatal(err)
	}
	var term, grade int64
	if err := iw.w.Pool.QueryRow(ctx, `INSERT INTO scheduling_academicterm (name, start_date, end_date, is_active, institution_id)
		VALUES ('Term 3 2026', current_date - 30, current_date + 30, true, $1) RETURNING id`, school).Scan(&term); err != nil {
		t.Fatal(err)
	}
	if err := iw.w.Pool.QueryRow(ctx, `INSERT INTO grading_subjectgrade (formative_score, summative_score, total_score, finalized_at, assigned_class_id, student_id, term_id, subject_id)
		VALUES (62, 62, 62, now(), $1, $2, $3, $4) RETURNING id`, iw.class, iw.learner, term, subject).Scan(&grade); err != nil {
		t.Fatal(err)
	}
	for _, q := range []string{
		// The mark was 62 at the start of the month and is 78 now.
		`UPDATE grading_subjectgrade_history SET recorded_at = date_trunc('month', now()) WHERE subjectgrade_id = $1`,
		`UPDATE grading_subjectgrade SET total_score = 78 WHERE id = $1`,
	} {
		if _, err := iw.w.Pool.Exec(ctx, q, grade); err != nil {
			t.Fatal(err)
		}
	}
	for _, q := range []string{
		`UPDATE learner_mastery_history SET recorded_at = now() WHERE learner_id = $1`,
		`UPDATE grading_graderecord g SET teacher_feedback = 'Check your units.' FROM assessments_submission s, assessments_assessment a
		 WHERE s.id = g.submission_id AND a.id = s.assessment_id AND s.student_id = $1 AND a.title = 'Motion homework'`,
	} {
		if _, err := iw.w.Pool.Exec(ctx, q, iw.learner); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() {
		_, _ = iw.w.Pool.Exec(context.Background(), `DELETE FROM grading_subjectgrade WHERE id = $1`, grade)
		_, _ = iw.w.Pool.Exec(context.Background(), `DELETE FROM scheduling_academicterm WHERE id = $1`, term)
	})

	path := fmt.Sprintf("/api/v1/parent/children/%d/monthly-report/", iw.learner)
	code, body := iw.w.Call(iw.parent, http.MethodGet, path, nil)
	if code != http.StatusOK {
		t.Fatalf("monthly report = %d %v", code, body)
	}
	now := time.Now()
	if body["month"] != now.Format("2006-01") || body["month_name"] != now.Format("January 2006") || body["child_name"] != "Test" {
		t.Errorf("month = %v / %v, child %v", body["month"], body["month_name"], body["child_name"])
	}
	first := func(key string) map[string]any {
		t.Helper()
		list, _ := body[key].([]any)
		if len(list) != 1 {
			t.Fatalf("%s = %v, want one", key, body[key])
		}
		m, _ := list[0].(map[string]any)
		return m
	}
	if m := first("mastered"); m["topic"] != "Measurement" || m["subject"] != iw.subjectName {
		t.Errorf("mastered = %v", m)
	}
	if m := first("improvements"); m["subject"] != iw.subjectName || number(t, m, "from_pct") != 62 || number(t, m, "to_pct") != 78 {
		t.Errorf("improvements = %v", m)
	}
	var teacher string
	if err := iw.w.Pool.QueryRow(ctx, `SELECT full_name FROM accounts_user WHERE id = $1`, iw.teacher).Scan(&teacher); err != nil {
		t.Fatal(err)
	}
	if m := first("feedback"); m["work"] != "Motion homework" || m["comment"] != "Check your units." || m["teacher"] != teacher || m["subject"] != iw.subjectName {
		t.Errorf("feedback = %v", m)
	}
	if m := first("support"); m["topic"] != "Motion" || m["subject"] != iw.subjectName {
		t.Errorf("support = %v", m)
	}

	// Last month had none of this month's work.
	last := now.AddDate(0, -1, -now.Day()+1).Format("2006-01")
	_, before := iw.w.Call(iw.parent, http.MethodGet, path+"?month="+last, nil)
	for _, key := range []string{"mastered", "improvements", "feedback"} {
		if list, _ := before[key].([]any); len(list) != 0 {
			t.Errorf("last month's %s = %v", key, list)
		}
	}

	// A month to come, or not a month, is refused; another parent gets nothing.
	for _, month := range []string{now.AddDate(0, 1, -now.Day()+1).Format("2006-01"), "December"} {
		if code, _ := iw.w.Call(iw.parent, http.MethodGet, path+"?month="+month, nil); code != http.StatusBadRequest {
			t.Errorf("month %q = %d", month, code)
		}
	}
	if code, _ := iw.w.Call(iw.w.Person("parent", "", 0), http.MethodGet, path, nil); code != http.StatusForbidden {
		t.Errorf("another parent = %d", code)
	}
}
