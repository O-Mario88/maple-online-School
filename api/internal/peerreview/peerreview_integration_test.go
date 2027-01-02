package peerreview_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/assignmentwork"
	"github.com/O-Mario88/maple-online-School/api/internal/peerreview"
	"github.com/O-Mario88/maple-online-School/api/internal/teachergrading"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// room is a class of three who were set one piece of work, due tomorrow.
type room struct {
	*testkit.World
	teacher, other int64
	learners       []int64
	work           int64
	path           string
}

func newRoom(t *testing.T) room {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	peerreview.NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	assignmentwork.NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	teachergrading.NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	school := w.School("Review School")
	rm := room{World: w, teacher: w.Person("teacher", "subject_teacher", school), other: w.Person("teacher", "subject_teacher", school)}
	class := w.Class(school, rm.teacher)
	for range 3 {
		learner := w.Person("student", "student", school)
		w.Enrol(class, learner)
		rm.learners = append(rm.learners, learner)
	}
	rm.work = rm.id(`INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, due_at, peer_review, builder_config)
		VALUES ('assignment', 'teacher', 20, now(), $1, 'Which garden is largest?', true, 'The garden', now() + interval '1 day', true, '{"allow_late":true,"allow_resubmit":true}') RETURNING id`, rm.teacher)
	rm.run(`INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, rm.work, class)
	rm.run(`INSERT INTO assessment_rubric_lines (assessment_id, position, name, description, weight, levels) VALUES ($1, 1, 'Explains why', 'Gives a reason', 100, 4)`, rm.work)
	rm.path = fmt.Sprintf("/api/v1/learner/assignments/%d", rm.work)
	return rm
}

func (r room) run(sql string, args ...any) {
	r.T.Helper()
	if _, err := r.Pool.Exec(context.Background(), sql, args...); err != nil {
		r.T.Fatal(err)
	}
}

func (r room) id(sql string, args ...any) (id int64) {
	r.T.Helper()
	if err := r.Pool.QueryRow(context.Background(), sql, args...).Scan(&id); err != nil {
		r.T.Fatal(err)
	}
	return id
}

func (r room) handIn(i int) {
	r.T.Helper()
	if code, out := r.Call(r.learners[i], http.MethodPost, r.path+"/submit/", map[string]any{"solution": fmt.Sprintf("Answer number %d", i)}); code != http.StatusCreated {
		r.T.Fatalf("hand in = %d %v", code, out)
	}
}

func (r room) due() {
	r.T.Helper()
	r.run(`UPDATE assessments_assessment SET due_at = now() - interval '1 minute' WHERE id = $1`, r.work)
}

func (r room) page(i int, method string) map[string]any {
	r.T.Helper()
	code, out := r.Call(r.learners[i], method, r.path+"/peer-review/", nil)
	if code != http.StatusOK {
		r.T.Fatalf("%s the review page = %d %v", method, code, out)
	}
	return out
}

func (r room) give(i int, id any, strengths string) (int, map[string]any) {
	r.T.Helper()
	return r.Call(r.learners[i], http.MethodPut, fmt.Sprintf("%s/peer-review/%v/", r.path, id),
		map[string]any{"strengths": strengths, "improve": "Say why it is a square.", "criteria": map[string]string{"c1": "partly"}})
}

func (r room) told(user int64) int64 {
	return r.id(`SELECT count(*) FROM inbox_notifications WHERE user_id = $1 AND title LIKE 'Review a classmate%'`, user)
}

func TestReviewingWaitsForTheDueTimeAndTheLearnersOwnWork(t *testing.T) {
	r := newRoom(t)
	r.handIn(0)
	r.handIn(1)
	if got := r.page(0, http.MethodPost); got["wait"] != "due" || got["work"] != nil {
		t.Errorf("before it is due: %v", got)
	}
	if err := peerreview.TellOpened(t.Context(), r.Pool); err != nil || r.told(r.learners[0]) != 0 {
		t.Errorf("told before it opened: %v", err)
	}
	r.due()
	// A learner who could still hand in late reads nobody's answers first.
	if got := r.page(2, http.MethodPost); got["wait"] != "hand_in" || got["work"] != nil || got["instructions"] != "" {
		t.Errorf("without handing in: %v", got)
	}
	for range 2 {
		if err := peerreview.TellOpened(t.Context(), r.Pool); err != nil {
			t.Fatal(err)
		}
	}
	if a, b := r.told(r.learners[0]), r.told(r.learners[2]); a != 1 || b != 0 {
		t.Errorf("the one who handed in was told %d times, the one who didn't %d", a, b)
	}
	if code, _ := r.Call(r.teacher, http.MethodGet, r.path+"/peer-review/", nil); code != http.StatusForbidden {
		t.Errorf("a teacher opened the learners' page: %d", code)
	}
	stranger := r.Person("student", "", 0)
	if code, _ := r.Call(stranger, http.MethodPost, r.path+"/peer-review/", nil); code != http.StatusNotFound {
		t.Errorf("a learner outside the class: %d", code)
	}
	r.run(`UPDATE assessments_assessment SET peer_review = false WHERE id = $1`, r.work)
	if code, _ := r.Call(r.learners[0], http.MethodPost, r.path+"/peer-review/", nil); code != http.StatusNotFound {
		t.Errorf("work without reviewing: %d", code)
	}
}

func TestALearnerReviewsTwoClassmatesWithoutNames(t *testing.T) {
	r := newRoom(t)
	for i := range 3 {
		r.handIn(i)
	}
	r.due()
	first := r.page(0, http.MethodPost)
	work, _ := first["work"].(map[string]any)
	if work == nil || first["wanted"] != 2.0 || work["solution"] == "Answer number 0" || !strings.HasPrefix(fmt.Sprint(work["solution"]), "Answer number") {
		t.Fatalf("the first work to read: %v", first)
	}
	raw, err := json.Marshal(first)
	if err != nil {
		t.Fatal(err)
	}
	for i, learner := range r.learners {
		var name string
		if err := r.Pool.QueryRow(context.Background(), `SELECT full_name FROM accounts_user WHERE id = $1`, learner).Scan(&name); err != nil {
			t.Fatal(err)
		}
		if name != "" && strings.Contains(string(raw), name) {
			t.Errorf("learner %d is named: %s", i, raw)
		}
	}
	if again := r.page(0, http.MethodPost)["work"].(map[string]any); again["review_id"] != work["review_id"] {
		t.Error("asking again opened another classmate's work")
	}
	// Reading a classmate's answer ends the learner's own attempts.
	if code, out := r.Call(r.learners[0], http.MethodPost, r.path+"/submit/", map[string]any{"solution": "Changed after reading"}); code != http.StatusConflict || out["code"] != "reviewing" {
		t.Errorf("handed in again after reading: %d %v", code, out)
	}
	if code, out := r.give(0, work["review_id"], "Good"); code != http.StatusBadRequest || out["code"] != "incomplete" {
		t.Errorf("an empty review = %d %v", code, out)
	}
	if code, _ := r.give(1, work["review_id"], "Your reason is clear."); code == http.StatusOK {
		t.Error("another learner gave this review")
	}
	code, next := r.give(0, work["review_id"], "Your reason is clear.")
	if code != http.StatusOK || next["given"] != 1.0 || next["work"] != nil || next["wait"] != "" {
		t.Fatalf("give the review = %d %v", code, next)
	}
	if code, _ := r.give(0, work["review_id"], "I changed my mind."); code != http.StatusConflict {
		t.Errorf("a review given twice = %d", code)
	}
	second := r.page(0, http.MethodPost)["work"].(map[string]any)
	if second["solution"] == work["solution"] {
		t.Error("the same classmate's work came twice")
	}
	if _, done := r.give(0, second["review_id"], "Your drawing is clear."); done["wait"] != "finished" || done["given"] != 2.0 {
		t.Errorf("after both: %v", done)
	}
}

func TestTheTeacherReadsReviewsFirstAndCanHoldOneBack(t *testing.T) {
	r := newRoom(t)
	r.handIn(0)
	r.handIn(1)
	r.due()
	work := r.page(0, http.MethodPost)["work"].(map[string]any)
	if code, out := r.give(0, work["review_id"], "Your reason is clear."); code != http.StatusOK || out["wait"] != "finished" {
		t.Fatalf("give = %d %v", code, out)
	}
	theirs := r.id(`SELECT id FROM assessments_submission WHERE assessment_id = $1 AND student_id = $2`, r.work, r.learners[1])
	reads := func() int {
		t.Helper()
		got, err := peerreview.For(t.Context(), r.Pool, r.work, theirs)
		if err != nil {
			t.Fatal(err)
		}
		return len(got)
	}
	if reads() != 0 {
		t.Error("the classmate reads it before their mark")
	}
	_, board := r.Call(r.teacher, http.MethodGet, fmt.Sprintf("/api/v1/teacher/grading/?assignment=%d", r.work), nil)
	var seen, wrote int
	for _, s := range board["submissions"].([]any) {
		sub := s.(map[string]any)
		seen += len(sub["peer_reviews"].([]any))
		wrote += int(sub["reviews_given"].(float64))
	}
	if seen != 1 || wrote != 1 {
		t.Errorf("the teacher sees %d reviews and %d given", seen, wrote)
	}
	r.run(`INSERT INTO grading_graderecord (submission_id, score, graded_at, marked_by_id) VALUES ($1, 15, now(), $2)`, theirs, r.teacher)
	if reads() != 1 {
		t.Error("the review didn't come with the mark")
	}
	decide := func(who int64, decision string) int {
		code, _ := r.Call(who, http.MethodPut, fmt.Sprintf("/api/v1/teacher/peer-reviews/%v/decision/", work["review_id"]), map[string]any{"decision": decision})
		return code
	}
	if code := decide(r.other, peerreview.Held); code != http.StatusNotFound {
		t.Errorf("another teacher decided: %d", code)
	}
	if code := decide(r.learners[1], peerreview.Shared); code != http.StatusNotFound {
		t.Errorf("a learner decided: %d", code)
	}
	if code := decide(r.teacher, peerreview.Held); code != http.StatusOK || reads() != 0 {
		t.Errorf("hold it back = %d, and it is read %d times", code, reads())
	}
	if code := decide(r.teacher, peerreview.Shared); code != http.StatusOK || reads() != 1 {
		t.Errorf("share it = %d, and it is read %d times", code, reads())
	}
	// One that comes after the mark waits for the teacher to have read it.
	r.run(`UPDATE peer_reviews SET decision = NULL, given_at = now() + interval '1 minute' WHERE id = $1`, work["review_id"])
	if reads() != 0 {
		t.Error("a review given after the mark went out unread")
	}
}
