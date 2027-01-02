package family

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerwork"
)

// Acceptance audit A75: a signed-in parent was shown the public page that asks them to find their link.
func TestAParentReadsTheirChildsWeek(t *testing.T) {
	f := newFamilies(t)
	parent := f.w.Person("parent", "", 0)
	f.w.LinkParent(parent, f.student, "approved")
	class := f.w.Class(f.school, f.teacher)
	f.w.Enrol(class, f.student)
	// Its own outcome, since a new database has no curriculum yet.
	level := f.w.ClassLevel()
	subject := f.id(t, `INSERT INTO curriculum_subject (name) VALUES ('Week Test ' || $1::text) RETURNING id`, fmt.Sprint(f.student))
	version := f.id(t, `INSERT INTO curriculum_curriculumversion (version_label, is_active, release_date, track_id)
		SELECT 'week-test', false, current_date, e.track_id FROM curriculum_classlevel l JOIN curriculum_educationlevel e ON e.id = l.level_id WHERE l.id = $1 RETURNING id`, level)
	topic := f.id(t, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Percentages', 1, $1, $2) RETURNING id`, level, subject)
	outcome := f.id(t, `INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id) VALUES ('Work out a percentage', $1, $2) RETURNING id`, version, topic)
	t.Cleanup(func() {
		for _, q := range []string{`DELETE FROM lessons_lessonattendance WHERE student_id = $1`, `DELETE FROM competency_evidence WHERE learner_id = $1`} {
			_, _ = f.w.Pool.Exec(context.Background(), q, f.student)
		}
		_, _ = f.w.Pool.Exec(context.Background(), `DELETE FROM parent_teacher_meetings WHERE parent_user_id = $1`, parent)
		_, _ = f.w.Pool.Exec(context.Background(), `DELETE FROM curriculum_topiccompetency WHERE id = $1`, outcome)
		_, _ = f.w.Pool.Exec(context.Background(), `DELETE FROM curriculum_topic WHERE id = $1`, topic)
		_, _ = f.w.Pool.Exec(context.Background(), `DELETE FROM curriculum_curriculumversion WHERE id = $1`, version)
		_, _ = f.w.Pool.Exec(context.Background(), `DELETE FROM curriculum_subject WHERE id = $1`, subject)
	})
	week := func(user int64, query string) map[string]any {
		t.Helper()
		code, page := f.w.Call(user, http.MethodGet, weekPrefix+query, nil)
		if code != http.StatusOK {
			t.Fatalf("week%s: %d %v", query, code, page)
		}
		return page
	}
	tally := func(page map[string]any, key string) [2]float64 {
		m := page[key].(map[string]any)
		return [2]float64{m["done"].(float64), m["of"].(float64)}
	}

	empty := week(parent, "")
	if empty["current"] != true || tally(empty, "lessons") != [2]float64{} || tally(empty, "work") != [2]float64{} || len(empty["marked"].([]any)) != 0 || len(empty["weeks"].([]any)) != earlierWeeks+1 {
		t.Errorf("a week with no records: %v", empty)
	}

	now := time.Now()
	soonAfterMonday := time.Until(weekStart(now).Add(time.Second))
	f.mark(t, f.work(t, class, "Percentages", "Mathematics", soonAfterMonday), 16, 0, "Well done")
	f.work(t, class, "Fractions", "Mathematics", soonAfterMonday)
	f.work(t, class, "Last month's essay", "English", -30*24*time.Hour)
	f.work(t, class, "Percentage profit", "Mathematics", 48*time.Hour)
	for i, status := range []string{"present", "absent"} {
		lesson := f.id(t, `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, created_at, parent_class_id) VALUES ('L', 'live', now(), now(), $1) RETURNING id`, class)
		f.exec(t, `INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id) VALUES ($1, $2, now(), $3, $4)`, status, i, lesson, f.student)
	}
	f.exec(t, `INSERT INTO competency_evidence (learner_id, competency_id, level, source_kind, source_id, recorded_at)
		VALUES ($1, $2, 'demonstrating', 'activity_of_integration', 1, now())`, f.student, outcome)
	asked := now.In(kampala).Add(24 * time.Hour).Format(meetingWhen)
	f.exec(t, `INSERT INTO parent_teacher_meetings (parent_user_id, teacher_name, child_label, when_label) VALUES ($1, 'T', '', $2), ($1, 'T2', 'Somebody Else', $2)`, parent, asked)

	page := week(parent, "")
	if tally(page, "lessons") != [2]float64{1, 2} || tally(page, "work") != [2]float64{1, 2} {
		t.Errorf("lessons and work: %v %v", page["lessons"], page["work"])
	}
	if m := page["marked"].([]any); len(m) != 1 || m[0].(map[string]any)["title"] != "Percentages" || m[0].(map[string]any)["score"] != 16.0 || m[0].(map[string]any)["subject"] != "Mathematics" || m[0].(map[string]any)["at"] == nil {
		t.Errorf("marked: %v", m)
	}
	if len(page["new_skills"].([]any)) != 1 {
		t.Errorf("new skills: %v", page["new_skills"])
	}
	ahead := page["coming_up"].([]any)
	if len(ahead) != 2 || ahead[0].(map[string]any)["kind"] != "meeting" || ahead[0].(map[string]any)["asked"] != true || ahead[1].(map[string]any)["title"] != "Percentage profit" || ahead[1].(map[string]any)["subject"] != "Mathematics" {
		t.Errorf("coming up, soonest first and only this child's: %v", ahead)
	}

	before := weekStart(now).AddDate(0, 0, -7).Format(time.DateOnly)
	last := week(parent, "?week="+before)
	if last["current"] != false || last["week"].(map[string]any)["from"] != before || tally(last, "work") != [2]float64{} || len(last["coming_up"].([]any)) != 0 {
		t.Errorf("the week before: %v", last)
	}
	if odd := week(parent, "?week=1999-01-04&child_id=nobody"); odd["current"] != true {
		t.Errorf("a week that isn't listed opens this one: %v", odd["week"])
	}
	// Nobody else's child: a parent with none linked is given an empty week.
	if other := week(f.w.Person("parent", "", 0), ""); other["selected_child_id"] != "" || len(other["children"].([]any)) != 0 {
		t.Errorf("a parent with no child: %v", other)
	}
}

func TestWorkNotYetDueCountsOnlyOnceItIsIn(t *testing.T) {
	now := time.Date(2026, 12, 31, 12, 0, 0, 0, kampala)
	from := weekStart(now)
	at := func(d int) *time.Time { v := from.AddDate(0, 0, d); return &v }
	got := workIn([]learnerwork.Work{
		{DueAt: at(1), State: "due"}, {DueAt: at(5), State: "due"}, {DueAt: at(5), State: "submitted"}, {DueAt: at(7), State: "graded"}, {State: "graded"},
	}, from, from.AddDate(0, 0, 7), now)
	if got != (WeekTally{Done: 1, Of: 2}) {
		t.Errorf("got %+v", got)
	}
}
