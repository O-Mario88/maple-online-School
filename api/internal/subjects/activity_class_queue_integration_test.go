package subjects

import (
	"fmt"
	"net/http"
	"testing"
)

// The teacher's marking workspace opens on the class's submissions for one activity (Edwin's design of 24 December
// 2026): every learner with a place in a class of the activity's level and subject today, and where their work
// stands. The server works the standing out, so a screen never guesses it: nothing handed in (missing once the due
// date has passed), waiting to be marked, handed in again after being returned, returned, assessed, or assessed with
// a follow-up the learner still owes. A draft is the learner's own until they hand it in, so it is never named.
func TestATeacherReadsWhereEachLearnerOfTheClassStandsOnAnActivity(t *testing.T) {
	fw := newFollowUpWorld(t)
	waiting, drafting, absent, left := fw.classmate(t), fw.classmate(t), fw.classmate(t), fw.classmate(t)
	queue := func(user int64) (int, map[string]any) {
		return fw.staff(user, http.MethodGet, fmt.Sprintf("%d/submissions/", fw.source), nil)
	}
	rows := func() map[int64]map[string]any {
		t.Helper()
		code, out := queue(fw.teacher2)
		if code != http.StatusOK {
			t.Fatalf("the class's submissions = %d %v", code, out)
		}
		byLearner := map[int64]map[string]any{}
		for _, r := range list(out["results"]) {
			byLearner[num(r["learner"])] = r
		}
		return byLearner
	}
	assess := func(attempt int64, outcome string, marks any) {
		t.Helper()
		results := []map[string]any{{"criterion_id": fw.criteria[0], "level": "developing", "marks": marks}, {"criterion_id": fw.criteria[1], "level": "developing", "marks": 4}}
		if outcome == "returned" {
			results = []map[string]any{{"criterion_id": fw.criteria[0], "level": "developing"}, {"criterion_id": fw.criteria[1], "level": "developing"}}
		}
		if code, body := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt),
			map[string]any{"outcome": outcome, "feedback": "Read.", "criteria": results}); code != http.StatusCreated {
			t.Fatalf("%s = %d %v", outcome, code, body)
		}
	}

	assessed := fw.does(t, fw.learner, fw.source)
	assess(assessed, "assessed", 8)
	handedIn := fw.does(t, waiting, fw.source)
	fw.does(t, left, fw.source)
	fw.exec(`UPDATE classes_classenrollment SET status = 'withdrawn' WHERE enrolled_class_id = $1 AND student_id = $2`, fw.class, left)
	if code, body := fw.as(drafting, http.MethodPut, fmt.Sprintf("activities/%d/attempt/", fw.source), map[string]any{"plan": "Not yet."}); code != http.StatusOK {
		t.Fatalf("a draft = %d %v", code, body)
	}

	code, out := queue(fw.teacher2)
	if code != http.StatusOK {
		t.Fatalf("the class's submissions = %d %v", code, out)
	}
	if a, _ := out["activity"].(map[string]any); a == nil || a["title"] != "Sharing water fairly" || num(a["total_marks"]) != 15 || a["subject_name"] != fw.mathsName {
		t.Errorf("the activity above the queue = %v", out["activity"])
	}
	got := rows()
	if len(got) != 4 {
		t.Fatalf("the queue lists %d learners, want the four with a place in the class today: %v", len(got), got)
	}
	if _, listed := got[left]; listed {
		t.Errorf("a learner who left the class is still listed: %v", got[left])
	}
	want := func(who string, learner int64, status string, attempt any, score any) {
		t.Helper()
		r := got[learner]
		if r == nil {
			t.Errorf("%s is not listed", who)
			return
		}
		if r["status"] != status {
			t.Errorf("%s stands at %v, want %s", who, r["status"], status)
		}
		switch a := attempt.(type) {
		case nil:
			if r["attempt_id"] != nil || r["submitted_at"] != nil {
				t.Errorf("%s has handed nothing in, yet the queue names work: %v", who, r)
			}
		case int64:
			if num(r["attempt_id"]) != a || r["submitted_at"] == nil {
				t.Errorf("%s's work = %v, want attempt %d with when it came in", who, r, a)
			}
		}
		switch s := score.(type) {
		case nil:
			if r["score"] != nil {
				t.Errorf("%s has a score before the work is assessed: %v", who, r["score"])
			}
		case int:
			if r["score"] == nil || num(r["score"]) != int64(s) || num(r["max"]) != 15 {
				t.Errorf("%s's score = %v out of %v, want %d out of 15", who, r["score"], r["max"], s)
			}
		}
	}
	want("the assessed learner", fw.learner, "assessed", assessed, 12)
	want("the learner whose work waits", waiting, "awaiting", handedIn, nil)
	want("the learner with a draft", drafting, "not_handed_in", nil, nil)
	want("the learner who has not begun", absent, "not_handed_in", nil, nil)
	if got[fw.learner]["name"] == "" || got[fw.learner]["class_name"] != "P5 Mathematics" {
		t.Errorf("a row names its learner and class: %v", got[fw.learner])
	}

	// Once the due date has passed, work that never came in is missing.
	fw.exec(`UPDATE learning_activities SET due_at = now() - interval '1 day' WHERE id = $1`, fw.source)
	got = rows()
	want("the learner with a draft, past the due date", drafting, "missing", nil, nil)
	want("the learner who has not begun, past the due date", absent, "missing", nil, nil)
	want("the learner whose work waits, past the due date", waiting, "awaiting", handedIn, nil)

	// Returned work says so, and comes back as handed in again.
	assess(handedIn, "returned", nil)
	got = rows()
	want("the learner whose work was returned", waiting, "returned", handedIn, nil)
	fw.does(t, waiting, fw.source)
	got = rows()
	want("the learner who handed in again", waiting, "resubmitted", handedIn, nil)

	// A corrected assessment's marks are the ones that stand.
	corrected := map[string]any{"reason": "A valid method was overlooked.", "feedback": "Read again.", "criteria": []map[string]any{
		{"criterion_id": fw.criteria[0], "level": "demonstrating", "marks": 10}, {"criterion_id": fw.criteria[1], "level": "developing", "marks": 4}}}
	if code, body := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/correction/", assessed), corrected); code != http.StatusCreated {
		t.Fatalf("correct = %d %v", code, body)
	}
	got = rows()
	want("the learner whose assessment was corrected", fw.learner, "assessed", assessed, 14)

	// A follow-up the learner still owes shows on their row from the day it opens until it is done or cancelled.
	code, read := fw.schedule(assessed, map[string]any{"activity_id": fw.task})
	if code != http.StatusCreated {
		t.Fatalf("schedule = %d %v", code, read)
	}
	up := num(list(read["follow_ups"])[0]["id"])
	got = rows()
	want("the learner whose follow-up has not opened", fw.learner, "assessed", assessed, 14)
	fw.window(up, "-1 day", "3 days")
	got = rows()
	want("the learner whose follow-up is open", fw.learner, "follow_up", assessed, 14)
	if code, body := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("follow-ups/%d/cancel/", up), map[string]any{"reason": "Competency already demonstrated."}); code != http.StatusOK && code != http.StatusCreated {
		t.Fatalf("cancel = %d %v", code, body)
	}
	got = rows()
	want("the learner whose follow-up was cancelled", fw.learner, "assessed", assessed, 14)

	// Only those who may manage the activity read its queue.
	if code, body := queue(fw.outsider); code != http.StatusNotFound {
		t.Errorf("another school's teacher reading the queue = %d %v", code, body)
	}
	if code, body := queue(fw.learner); code == http.StatusOK {
		t.Errorf("a learner read the class's queue: %v", body)
	}
	if code, body := fw.staff(fw.teacher2, http.MethodGet, "0/submissions/", nil); code != http.StatusNotFound {
		t.Errorf("the queue of no activity = %d %v", code, body)
	}
}

// The design names the class by its stream ("Senior 1 East"). The queue says each learner's stream at the activity's
// level in their school, as the school's records have it: none for a learner in no stream, never a stream of another
// level, and not one the learner has left.
func TestTheClassQueueSaysEachLearnersStream(t *testing.T) {
	fw := newFollowUpWorld(t)
	inStream, left, older := fw.classmate(t), fw.classmate(t), fw.classmate(t)
	stream := func(title string, level int64) int64 {
		return fw.scalar(`INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id, is_stream)
			VALUES ($1, 'institution', true, now(), $2, $3, $4, true) RETURNING id`, title, level, fw.school, fw.teacher)
	}
	enrol := func(class, learner int64, status string) {
		fw.exec(`INSERT INTO classes_classenrollment (enrolled_class_id, student_id, status, enrolled_at) VALUES ($1, $2, $3, now())`, class, learner, status)
	}
	east := stream("Senior 1 East", fw.level)
	enrol(east, inStream, "active")
	enrol(east, left, "withdrawn")
	enrol(stream("Senior 2 East", fw.scalar(`SELECT id FROM curriculum_classlevel WHERE id <> $1 ORDER BY id LIMIT 1`, fw.level)), older, "active")

	code, out := fw.staff(fw.teacher2, http.MethodGet, fmt.Sprintf("%d/submissions/", fw.source), nil)
	if code != http.StatusOK {
		t.Fatalf("the class's submissions = %d %v", code, out)
	}
	want := map[int64]string{inStream: "Senior 1 East", left: "", older: "", fw.learner: ""}
	for _, row := range list(out["results"]) {
		stream, said := row["stream"].(string)
		if w, ok := want[num(row["learner"])]; ok && (!said || stream != w) {
			t.Errorf("learner %d's stream = %v, want %q", num(row["learner"]), row["stream"], w)
		}
		delete(want, num(row["learner"]))
	}
	if len(want) != 0 {
		t.Errorf("not listed: %v", want)
	}
}

// The teacher's list of activities and the work that waits say what each is marked out of, so the app opens the marking
// workspace for work that carries marks and keeps the other screen for work assessed by level alone.
func TestTheTeachersListsSayWhatWorkIsMarkedOutOf(t *testing.T) {
	fw := newFollowUpWorld(t)
	attempt := fw.does(t, fw.learner, fw.source)
	said := func(path, id string, of int64) any {
		t.Helper()
		code, out := fw.staff(fw.teacher2, http.MethodGet, path, nil)
		for _, r := range list(out["results"]) {
			if num(r[id]) == of {
				if _, told := r["total_marks"]; !told {
					t.Errorf("%q does not say what it is marked out of: %v", path, r)
				}
				return r["total_marks"]
			}
		}
		t.Fatalf("%q = %d without %d: %v", path, code, of, out)
		return nil
	}
	if got := said("attempts/", "id", attempt); got != float64(15) {
		t.Errorf("the waiting work is marked out of %v, want 15", got)
	}
	if got := said("", "id", fw.source); got != float64(15) {
		t.Errorf("the activity is marked out of %v, want 15", got)
	}
	fw.exec(`UPDATE assessment_rubric_criteria SET max_marks = NULL WHERE rubric_id = (SELECT rubric_id FROM learning_activities WHERE id = $1)`, fw.source)
	if got := said("attempts/", "id", attempt); got != nil {
		t.Errorf("work assessed by level alone is marked out of %v", got)
	}
	if got := said("", "id", fw.source); got != nil {
		t.Errorf("an activity assessed by level alone is marked out of %v", got)
	}
}
