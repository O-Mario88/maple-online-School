package schooltimetable_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/schooltimetable"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func (s world) exec(t *testing.T, query string, args ...any) {
	t.Helper()
	if _, err := s.Pool.Exec(t.Context(), query, args...); err != nil {
		t.Fatal(err)
	}
}

// stream makes class P the Senior 1 stream and class Q its Mathematics class, taught by B, with one learner in both.
// It returns the learner and the curriculum's Mathematics.
func (s world) stream(t *testing.T) (learner, maths int64) {
	t.Helper()
	s1 := s.ClassLevelNamed("S1")
	maths = scalar[int64](t, s.World, `SELECT id FROM curriculum_subject WHERE name = 'Mathematics' ORDER BY id LIMIT 1`)
	teaches := scalar[int64](t, s.World, `INSERT INTO institutions_institutionsubject (is_offered, custom_name, institution_id, subject_id)
		VALUES (true, 'Mathematics', $1, $2) RETURNING id`, s.school, maths)
	s.exec(t, `UPDATE classes_class SET class_level_id = $2, is_stream = true WHERE id = $1`, s.p, s1)
	s.exec(t, `UPDATE classes_class SET class_level_id = $2, institution_subject_id = $3 WHERE id = $1`, s.q, s1, teaches)
	s.exec(t, `INSERT INTO school_subject_periods (institution_id, class_level_id, subject_id, periods) VALUES ($1, $2, $3, 2)`, s.school, s1, maths)
	t.Cleanup(func() {
		ctx := context.Background()
		if _, err := s.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = NULL WHERE id = $1`, s.q); err != nil {
			t.Errorf("cleanup the subject's class: %v", err)
		}
		if _, err := s.Pool.Exec(ctx, `DELETE FROM institutions_institutionsubject WHERE id = $1`, teaches); err != nil {
			t.Errorf("cleanup the school's subject: %v", err)
		}
	})
	learner = s.Person("student", "student", s.school)
	s.Enrol(s.p, learner)
	s.Enrol(s.q, learner)
	return learner, maths
}

func TestAClassIsOfferedItsCompulsorySubjectsAndTheMatrixsPeriods(t *testing.T) {
	s := setup(t)
	_, maths := s.stream(t)
	s.days(t, [3]string{"08:00", "08:40", ""}, [3]string{"08:40", "09:20", ""})

	page := s.call(t, http.MethodGet, fmt.Sprintf("?class=%d", s.p), nil, http.StatusOK)
	offered := false
	for _, sub := range list(page, "subjects") {
		offered = offered || testkit.ID(sub) == maths
	}
	if !offered {
		t.Fatalf("Mathematics is compulsory in S1, so S1's timetable offers it: %v", page["subjects"])
	}
	if first := list(s.call(t, http.MethodGet, fmt.Sprintf("?class=%d", s.q), nil, http.StatusOK), "subjects")[0]; testkit.ID(first) != maths {
		t.Fatalf("a Mathematics class is offered Mathematics first: %v", first)
	}
	left := list(page, "unscheduled")
	if len(left) != 1 || id(left[0], "subject") != maths || left[0]["periods"] != float64(2) {
		t.Fatalf("the two periods a week saved in the subject matrix are still to place: %v", left)
	}

	placed := s.call(t, http.MethodPost, "schedule/", map[string]any{"class": s.p, "subject": maths}, http.StatusCreated)
	if id(placed, "teacher") != s.b {
		t.Fatalf("Mathematics is taught by the teacher of its Mathematics class: %v", placed)
	}
	s.call(t, http.MethodPost, "lessons/", map[string]any{"class": s.q, "subject": maths, "day": 1, "start": "08:00", "end": "08:40"}, http.StatusCreated)
	if left := list(s.call(t, http.MethodGet, fmt.Sprintf("?class=%d", s.p), nil, http.StatusOK), "unscheduled"); len(left) != 0 {
		t.Fatalf("a lesson of the Mathematics class is one of the stream's two: %v", left)
	}

	s.call(t, http.MethodPut, "requirements/", map[string]any{"class": s.p, "requirements": []map[string]any{{"subject": s.eng, "periods": 1}}}, http.StatusOK)
	own := list(s.call(t, http.MethodGet, fmt.Sprintf("?class=%d", s.p), nil, http.StatusOK), "unscheduled")
	if len(own) != 1 || id(own[0], "subject") != s.eng {
		t.Fatalf("the class's own periods a week stand in place of the matrix's: %v", own)
	}
}

func TestALearnersTwoClassesAreNeverAtOnce(t *testing.T) {
	s := setup(t)
	_, maths := s.stream(t)
	s.days(t, [3]string{"08:00", "08:40", ""}, [3]string{"08:40", "09:20", ""})
	s.call(t, http.MethodPost, "lessons/", map[string]any{"class": s.p, "subject": s.eng, "teacher": s.a, "day": 0, "start": "08:00", "end": "08:40"}, http.StatusCreated)

	at := map[string]any{"class": s.q, "subject": maths, "teacher": s.b, "day": 0, "start": "08:00", "end": "08:40"}
	if code, out := s.Call(s.head, http.MethodPost, s.path("lessons/"), at); code != http.StatusConflict || out["code"] != "clash" {
		t.Fatalf("the stream's learners in two lessons at once: want 409 clash, got %d %v", code, out)
	}
	stored := s.slot(t, s.q, maths, s.b, s.r2, 0, "08:00", "08:40")
	found := list(s.call(t, http.MethodGet, "", nil, http.StatusOK), "conflicts")
	if len(found) != 1 || found[0]["kind"] != "learners" {
		t.Fatalf("two lessons already stored at once are a conflict: %v", found)
	}
	moved := s.call(t, http.MethodPost, fmt.Sprintf("conflicts/%d/resolve/", stored), nil, http.StatusOK)
	if moved["day"] != float64(0) || moved["start"] != "08:40" {
		t.Fatalf("resolved into the learners' next free period: %v", moved)
	}

	s.exec(t, `UPDATE classes_classenrollment SET status = 'withdrawn' WHERE enrolled_class_id = $1`, s.q)
	if code, out := s.Call(s.head, http.MethodPost, s.path("lessons/"), at); code != http.StatusCreated {
		t.Fatalf("with no learner in both, both can be at 8:00: want 201, got %d %v", code, out)
	}
}

func TestALearnerSeesTheirClassesLessons(t *testing.T) {
	s := setup(t)
	learner, maths := s.stream(t)
	stranger := s.Person("student", "student", s.school)
	s.exec(t, `UPDATE scheduling_academicterm SET start_date = '2027-02-01', end_date = '2027-04-30' WHERE id = $1`, s.term)
	english := s.slot(t, s.p, s.eng, s.a, s.r1, 0, "08:00", "08:40")
	s.slot(t, s.q, maths, s.b, s.r2, 2, "09:00", "09:40")
	s.exec(t, `INSERT INTO school_timetable_covers (slot_id, on_date, teacher_id) VALUES ($1, '2027-03-01', $2)`, english, s.c)

	week := func(who int64, date string) []map[string]any {
		t.Helper()
		code, out := s.Call(who, http.MethodGet, "/api/v1/learner/timetable/?week="+date, nil)
		if code != http.StatusOK {
			t.Fatalf("the learner's week: %d %v", code, out)
		}
		return list(out, "lessons")
	}
	got := week(learner, "2027-03-03")
	if len(got) != 2 {
		t.Fatalf("the stream's lesson and the subject class's: %v", got)
	}
	if got[0]["date"] != "2027-03-01" || got[0]["start"] != "08:00" || got[0]["room"] != "Room 1" || got[1]["date"] != "2027-03-03" || got[1]["name"] != "Mathematics" {
		t.Fatalf("in order, with where they are: %v", got)
	}
	cover := scalar[string](t, s.World, `SELECT full_name FROM accounts_user WHERE id = $1`, s.c)
	if got[0]["teacher"] != cover {
		t.Fatalf("the teacher covering that day: %v", got[0])
	}
	if out := week(learner, "2027-05-05"); len(out) != 0 {
		t.Fatalf("no lessons after the term ends: %v", out)
	}
	if out := week(stranger, "2027-03-03"); len(out) != 0 {
		t.Fatalf("a learner in neither class: %v", out)
	}
	if code, _ := s.Call(learner, http.MethodGet, "/api/v1/learner/timetable/?week=soon", nil); code != http.StatusBadRequest {
		t.Fatalf("a week that isn't a date: want 400, got %d", code)
	}
	if code, _ := s.Call(0, http.MethodGet, "/api/v1/learner/timetable/", nil); code != http.StatusUnauthorized {
		t.Fatalf("signed out: want 401, got %d", code)
	}
}

func TestWhatAClassesLearnersHaveAtATime(t *testing.T) {
	s := setup(t)
	_, maths := s.stream(t)
	s.exec(t, `UPDATE scheduling_academicterm SET start_date = '2027-02-01', end_date = '2027-04-30' WHERE id = $1`, s.term)
	english := s.slot(t, s.p, s.eng, s.a, s.r1, 0, "08:00", "08:40")
	s.slot(t, s.p, maths, s.b, s.r1, 0, "10:00", "10:40")
	s.slot(t, s.q, maths, s.b, s.r2, 0, "12:00", "12:40")

	at := func(day, clock string, minutes int) []int64 {
		t.Helper()
		from, err := time.ParseInLocation("2006-01-02 15:04", day+" "+clock, schoolday.Zone)
		if err != nil {
			t.Fatal(err)
		}
		found, err := schooltimetable.ClassmatesAt(t.Context(), s.Pool, s.q, from, from.Add(time.Duration(minutes)*time.Minute))
		if err != nil {
			t.Fatal(err)
		}
		return found
	}
	if got := at("2027-03-01", "08:30", 60); len(got) != 1 || got[0] != english {
		t.Errorf("the stream's English is in the way: %v", got)
	}
	for _, free := range [][2]string{{"2027-03-01", "08:40"}, {"2027-03-02", "08:30"}, {"2027-05-03", "08:30"}, {"2027-03-01", "10:00"}, {"2027-03-01", "12:00"}} {
		if got := at(free[0], free[1], 40); len(got) != 0 {
			t.Errorf("after it, on another day, out of term, and at the class's own subject there is nothing else: %v %v", free, got)
		}
	}
}
