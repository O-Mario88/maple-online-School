package studyrecs

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

func (s world) lastNote(t *testing.T, user int64, kind string) (title, body, link string) {
	t.Helper()
	if err := s.w.Pool.QueryRow(context.Background(), `SELECT title, body, link FROM inbox_notifications WHERE user_id = $1 AND kind = $2 ORDER BY id DESC LIMIT 1`,
		user, kind).Scan(&title, &body, &link); err != nil {
		t.Fatalf("last note: %v", err)
	}
	return title, body, link
}

// Fault A25: a teacher set study with a way for the parent to help, and the parent was never told of either.
func TestAParentIsToldWhatWasSetAndHowToHelp(t *testing.T) {
	s := newWorld(t)
	s.publish(t, s.teacher, "told", s.rec([]int64{s.learner}, nil))
	if n := s.w.Notes(s.parent, "assignment"); n != 1 {
		t.Fatalf("the learner's parent is told once: %d", n)
	}
	_, body, link := s.lastNote(t, s.parent, "assignment")
	if !strings.Contains(body, "Algebra in Context") || !strings.Contains(body, "ask why a minus sign changes both terms") || link != fmt.Sprintf("/family/academics?learner=%d", s.learner) {
		t.Errorf("what was set, how to help and where: %q %q", body, link)
	}
	if strings.Contains(body, "Watch the sign") {
		t.Errorf("the teacher's own note stays theirs: %q", body)
	}
	if n := s.w.Notes(s.otherParent, "assignment"); n != 0 {
		t.Errorf("nobody else's parent is told: %d", n)
	}
}

func TestAParentIsNotToldWhenTheTeacherSaysNotTo(t *testing.T) {
	s := newWorld(t)
	if code, _ := s.publish(t, s.teacher, "untold", s.rec([]int64{s.learner}, map[string]any{"tell_parents": false})); code != http.StatusCreated {
		t.Fatalf("setting it: %d", code)
	}
	if n := s.w.Notes(s.parent, "assignment"); n != 0 {
		t.Errorf("the parent is told %d times", n)
	}
}

func TestTheTeacherHearsOnceThatAFamilyHelped(t *testing.T) {
	s := newWorld(t)
	_, pub := s.publish(t, s.teacher, "helped", s.rec([]int64{s.learner}, nil))
	act := fmt.Sprintf("/api/v1/parent/children/%d/study-support/%d/tried/", s.learner, num(pub["id"]))
	for range 2 {
		if code, res := s.w.Call(s.parent, http.MethodPost, act, nil); code != http.StatusCreated {
			t.Fatalf("we did this: %d %v", code, res)
		}
	}
	if n := s.w.Notes(s.teacher, "study"); n != 1 {
		t.Fatalf("told once: %d", n)
	}
	if title, body, _ := s.lastNote(t, s.teacher, "study"); title != "A parent helped with your study task" || !strings.Contains(body, "Equations with brackets") {
		t.Errorf("what the teacher reads: %q %q", title, body)
	}
}

func TestAParentIsRemindedAtTheTimeTheyChose(t *testing.T) {
	s := newWorld(t)
	ctx := context.Background()
	_, pub := s.publish(t, s.teacher, "time", s.rec([]int64{s.learner}, nil))
	support := fmt.Sprintf("/api/v1/parent/children/%d/study-support/", s.learner)
	plan := func(at string) int {
		code, _ := s.w.Call(s.parent, http.MethodPost, fmt.Sprintf("%s%d/schedule/", support, num(pub["id"])), map[string]any{"scheduled_for": at})
		return code
	}
	now := time.Now()
	if plan("") != http.StatusBadRequest || plan(now.Add(-time.Hour).Format(time.RFC3339)) != http.StatusBadRequest {
		t.Error("a time still to come is needed")
	}
	first, second := now.Add(2*time.Hour), now.Add(26*time.Hour)
	if plan(first.Format(time.RFC3339)) != http.StatusCreated || plan(second.Format(time.RFC3339)) != http.StatusCreated {
		t.Fatal("a time is kept")
	}
	_, got := s.w.Call(s.parent, http.MethodGet, support, nil)
	actions := got["results"].([]any)[0].(map[string]any)["actions"].([]any)
	if at, _ := time.Parse(time.RFC3339, fmt.Sprint(actions[len(actions)-1].(map[string]any)["scheduled_for"])); !at.Equal(second.Truncate(time.Second)) {
		t.Errorf("the page reads the time chosen: %v", actions)
	}
	tell := func(at time.Time) int {
		t.Helper()
		if _, err := RemindFamilies(ctx, s.w.Pool, at); err != nil {
			t.Fatalf("remind: %v", err)
		}
		return s.w.Notes(s.parent, "reminder")
	}
	if n := tell(first.Add(time.Minute)); n != 0 {
		t.Errorf("a time that was changed reminds nobody: %d", n)
	}
	if n := tell(second.Add(time.Minute)); n != 1 {
		t.Errorf("reminded at the time chosen: %d", n)
	}
	if n := tell(second.Add(2 * time.Minute)); n != 1 {
		t.Errorf("reminded once: %d", n)
	}
	if _, body, link := s.lastNote(t, s.parent, "reminder"); !strings.Contains(body, "quiet minutes") || link != fmt.Sprintf("/family/academics?learner=%d", s.learner) {
		t.Errorf("the reminder says what to do: %q %q", body, link)
	}
}

func TestAFamilyThatAlreadyHelpedIsNotReminded(t *testing.T) {
	s := newWorld(t)
	_, pub := s.publish(t, s.teacher, "done", s.rec([]int64{s.learner}, nil))
	base := fmt.Sprintf("/api/v1/parent/children/%d/study-support/%d/", s.learner, num(pub["id"]))
	at := time.Now().Add(time.Hour)
	s.w.Call(s.parent, http.MethodPost, base+"schedule/", map[string]any{"scheduled_for": at.Format(time.RFC3339)})
	s.w.Call(s.parent, http.MethodPost, base+"tried/", nil)
	if _, err := RemindFamilies(context.Background(), s.w.Pool, at.Add(time.Minute)); err != nil {
		t.Fatal(err)
	}
	if n := s.w.Notes(s.parent, "reminder"); n != 0 {
		t.Errorf("done, so nothing to remind them of: %d", n)
	}
}

// What was set at one time is one thing to a parent: they say once that they have seen it or helped, and neither word
// touches the learner's work.
func TestAParentSaysOnceThatTheyHaveSeenWhatWasSetTogether(t *testing.T) {
	s := newLoop(t)
	_, one := s.publish(t, s.teacher, "seen-1", s.rec([]int64{s.learner}, map[string]any{"competency_id": s.profit}))
	two := s.id(t, `INSERT INTO study_recommendations (author_id, school_id, idempotency_key, subject, skill, goal, criterion, purpose, resource_kind, resource_title, effort_minutes, due_on, review_on, competency_id)
		SELECT author_id, school_id, 'seen-2', subject, skill, goal, criterion, purpose, 'video', 'Watch it', 10, due_on, review_on, competency_id FROM study_recommendations WHERE id = $1 RETURNING id`, num(one["id"]))
	s.run(t, `INSERT INTO study_recommendation_recipients (recommendation_id, learner_id) VALUES ($1, $2)`, two, s.learner)
	s.publish(t, s.other, "seen-3", s.rec([]int64{s.learner}, map[string]any{"competency_id": s.percent}))
	mother := s.w.Person("parent", "", 0)
	s.w.LinkParent(mother, s.learner, "approved")
	support := fmt.Sprintf("/api/v1/parent/children/%d/study-support/", s.learner)
	notes := s.w.Notes(s.teacher, "study")
	for range 2 {
		if code, res := s.w.Call(s.parent, http.MethodPost, fmt.Sprintf("%s%d/seen/", support, num(one["id"])), nil); code != http.StatusCreated {
			t.Fatalf("seen: %d %v", code, res)
		}
	}
	seen := func(who int64) (n int, together map[string]int) {
		_, got := s.w.Call(who, http.MethodGet, support, nil)
		together = map[string]int{}
		for _, r := range got["results"].([]any) {
			rec := r.(map[string]any)
			together[rec["set_together"].(string)]++
			if rec["state"] != "assigned" {
				t.Errorf("a parent's word marked the work: %v", rec["state"])
			}
			for _, a := range rec["actions"].([]any) {
				if act := a.(map[string]any); act["action"] == "seen" && act["mine"] == true {
					n++
				}
			}
		}
		return n, together
	}
	if n, sets := seen(s.parent); n != 2 || len(sets) != 2 {
		t.Errorf("seen once for each of the two set together: %d, sets %v", n, sets)
	}
	if n, _ := seen(mother); n != 0 {
		t.Errorf("one parent's word is not the other's: %d", n)
	}
	if n := s.w.Notes(s.teacher, "study"); n != notes {
		t.Errorf("the teacher gets no notice of it: %d", n-notes)
	}
	s.w.Call(s.parent, http.MethodPost, fmt.Sprintf("%s%d/tried/", support, num(one["id"])), nil)
	s.w.Call(s.parent, http.MethodPost, fmt.Sprintf("%s%d/tried/", support, two), nil)
	if n := s.w.Notes(s.teacher, "study"); n != notes+1 {
		t.Errorf("told once that they helped with both: %d", n-notes)
	}
}

func TestAParentReadsTheMarkBeforeAndWhatImprovedAfter(t *testing.T) {
	s := newLoop(t)
	give := func(submission int64, score int) {
		s.run(t, `INSERT INTO grading_graderecord (submission_id, score, teacher_feedback, graded_at, rubric_scores) VALUES ($1, $2, '', now(), '{}')`, submission, score)
	}
	give(s.marked(t, s.learner, s.profit, "developing", "First", -3), 8)
	s.publish(t, s.teacher, "better", s.rec([]int64{s.learner}, map[string]any{"competency_id": s.profit, "review_on": "2027-01-06"}))
	support := fmt.Sprintf("/api/v1/parent/children/%d/study-support/", s.learner)
	_, got := s.w.Call(s.parent, http.MethodGet, support, nil)
	rec := got["results"].([]any)[0].(map[string]any)
	if num(rec["before_percent"]) != 40 || rec["topic"] != "Profit and loss (study test)" || rec["review_on"] != "2027-01-06" || len(got["improved"].([]any)) != 0 {
		t.Errorf("before the check: %v, improved %v", rec, got["improved"])
	}
	s.run(t, `UPDATE study_recommendations SET created_at = now() - interval '1 day' WHERE author_id = $1`, s.teacher)
	give(s.marked(t, s.learner, s.profit, "demonstrating", "Second", 0), 15)
	_, got = s.w.Call(s.parent, http.MethodGet, support, nil)
	better := got["improved"].([]any)
	if len(got["results"].([]any)) != 0 || len(better) != 1 {
		t.Fatalf("after the check: %v, improved %v", got["results"], better)
	}
	if b := better[0].(map[string]any); num(b["before"]) != 40 || num(b["after"]) != 75 || b["next_on"] == "" || b["kept"] != false {
		t.Errorf("what improved: %v", b)
	}
	if _, other := s.w.Call(s.otherParent, http.MethodGet, support, nil); other["improved"] != nil {
		t.Errorf("another family reads it: %v", other)
	}
}

// The curriculum writes an outcome as a sentence, and its full stop stood in the middle of everybody's notice.
func TestANoticeKeepsNoFullStopInsideItsSentence(t *testing.T) {
	s := newWorld(t)
	_, pub := s.publish(t, s.teacher, "stopped", s.rec([]int64{s.learner}, map[string]any{"skill": "Solve equations with brackets."}))
	s.w.Call(s.parent, http.MethodPost, fmt.Sprintf("/api/v1/parent/children/%d/study-support/%d/request_help/", s.learner, num(pub["id"])), nil)
	for who, to := range map[string]struct {
		id   int64
		kind string
	}{"learner": {s.learner, "study"}, "parent": {s.parent, "assignment"}, "teacher": {s.teacher, "study"}} {
		title, body, _ := s.lastNote(t, to.id, to.kind)
		if !strings.Contains(title+body, "quations with brackets") || strings.Contains(title+"|"+body, "brackets.,") || strings.Contains(body, "..") || strings.HasSuffix(title, ".") {
			t.Errorf("the %s reads %q: %q", who, title, body)
		}
	}
}
