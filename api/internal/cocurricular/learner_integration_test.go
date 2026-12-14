package cocurricular

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
)

const learnerPath = "/api/v1/learner/co-curricular/"

// learnerNamed is the record of one learner in the learner view, or nil.
func learnerNamed(page map[string]any, id int64) map[string]any {
	for _, l := range list(page, "learners") {
		if int64(l["id"].(float64)) == id {
			return l
		}
	}
	return nil
}

// A learner reads the record their patrons keep, in the guideline's words, and joins an activity open to their class
// from their portfolio; their approved parents read the same record (docs/curriculum-ncdc.md section 14, N8b). Nothing
// in it is a score, a grade or a mark.
func TestALearnerAndTheirParentsReadTheCoCurricularRecord(t *testing.T) {
	w := setupWorld(t)
	school := w.School("Co-curricular")
	term := w.Term(school)
	head := w.Person("teacher", "headteacher", school)
	patron := w.Person("teacher", "subject_teacher", school)
	learner := w.Person("student", "student", school)
	inClass(t, w, learner, "S1")
	senior := w.Person("student", "student", school)
	inClass(t, w, senior, "S3")
	elsewhere := w.Person("student", "student", w.School("Elsewhere"))
	inClass(t, w, elsewhere, "S1")
	parent := w.Person("parent", "parent", school)
	w.LinkParent(parent, learner, "approved")
	stranger := w.Person("parent", "parent", school)

	programme := fmt.Sprintf("/api/v1/schools/%d/co-curricular/", school)
	_, page := w.Call(head, http.MethodPost, programme, club(w, patron))
	clubID := int64(activityNamed(page, "Environment Club")["id"].(float64))
	debate := map[string]any{"kind": "debate", "name": "Debating Society", "meeting_day": 5, "start_time": "14:55", "end_time": "16:30", "patron_ids": []int64{patron}}
	if code, page := w.Call(head, http.MethodPost, programme, debate); code != http.StatusCreated {
		t.Fatalf("the head adds a debate open to every class: %d %v", code, page)
	}

	code, page := w.Call(learner, http.MethodGet, learnerPath, nil)
	if code != http.StatusOK || page["can_join"] != true {
		t.Fatalf("a learner reads their own record and may join: %d %v", code, page)
	}
	mine := learnerNamed(page, learner)
	if mine == nil || len(list(mine, "activities")) != 0 {
		t.Fatalf("before joining, the learner belongs to nothing: %v", page)
	}
	var open []string
	for _, a := range list(mine, "open") {
		open = append(open, a["name"].(string))
	}
	if !slices.Equal(open, []string{"Environment Club", "Debating Society"}) {
		t.Errorf("an S1 learner may join the club open to S1 and the debate open to every class, in the week's order: %v", open)
	}
	_, page = w.Call(senior, http.MethodGet, learnerPath, nil)
	if got := list(learnerNamed(page, senior), "open"); len(got) != 1 || got[0]["name"] != "Debating Society" {
		t.Errorf("an S3 learner may join only the debate: %v", got)
	}

	join := fmt.Sprintf("%s%d/join/", learnerPath, clubID)
	for name, user := range map[string]int64{"a learner in a class it is not open to": senior, "another school's learner": elsewhere, "its patron": patron, "a parent": parent} {
		if code, b := w.Call(user, http.MethodPost, join, nil); code != http.StatusForbidden && code != http.StatusNotFound {
			t.Errorf("%s may not join the club: %d %v", name, code, b)
		}
	}
	code, page = w.Call(learner, http.MethodPost, join, nil)
	if code != http.StatusOK {
		t.Fatalf("the learner joins the club: %d %v", code, page)
	}
	mine = learnerNamed(page, learner)
	if got := list(mine, "activities"); len(got) != 1 || got[0]["name"] != "Environment Club" || got[0]["kind"] != "club" {
		t.Errorf("the learner now belongs to the club: %v", got)
	}
	if got := list(mine, "open"); len(got) != 1 || got[0]["name"] != "Debating Society" {
		t.Errorf("the club is no longer offered to join: %v", got)
	}
	if code, b := w.Call(learner, http.MethodPost, join, nil); code != http.StatusOK {
		t.Errorf("joining twice changes nothing: %d %v", code, b)
	}

	record := map[string]any{"term_id": term, "attendance": "good", "participation": "active", "interest": "high", "teamwork": "outstanding",
		"initiative": "occasionally", "skills": "good", "conduct": "exemplary", "comment": "Kept the seedling log."}
	if code, b := w.Call(patron, http.MethodPut, fmt.Sprintf("/api/v1/co-curricular/%d/records/%d/", clubID, learner), record); code != http.StatusOK {
		t.Fatalf("the patron describes the learner: %d %v", code, b)
	}

	for who, user := range map[string]int64{"the learner": learner, "their parent": parent} {
		code, page := w.Call(user, http.MethodGet, learnerPath, nil)
		if code != http.StatusOK {
			t.Fatalf("%s reads the record: %d %v", who, code, page)
		}
		acts := list(learnerNamed(page, learner), "activities")
		if len(acts) != 1 {
			t.Fatalf("%s sees the club: %v", who, page)
		}
		records := list(acts[0], "records")
		if len(records) != 1 || records[0]["term_name"] != "Term 3" || records[0]["comment"] != "Kept the seedling log." {
			t.Fatalf("%s sees the term's record: %v", who, records)
		}
		words := map[string]string{}
		for _, word := range list(records[0], "words") {
			words[word["area"].(string)] = word["word"].(string)
			if _, numeric := word["word"].(float64); numeric {
				t.Errorf("a record holds words, never numbers: %v", word)
			}
		}
		if words["participation"] != "Active" || words["conduct"] != "Exemplary" || len(words) != 7 {
			t.Errorf("%s reads the guideline's words, leadership left out as the patron did: %v", who, words)
		}
		for _, key := range []string{"score", "grade", "mark"} {
			if _, ok := records[0][key]; ok {
				t.Errorf("the record carries no %s: %v", key, records[0])
			}
		}
	}
	_, page = w.Call(parent, http.MethodGet, learnerPath, nil)
	if page["can_join"] != false || len(list(learnerNamed(page, learner), "open")) != 0 {
		t.Errorf("a parent reads the record but does not join for the child: %v", page)
	}
	if code, page := w.Call(stranger, http.MethodGet, learnerPath, nil); code != http.StatusOK || len(list(page, "learners")) != 0 {
		t.Errorf("a parent with no approved link sees no one: %d %v", code, page)
	}
	if code, page := w.Call(patron, http.MethodGet, learnerPath, nil); code != http.StatusOK || len(list(page, "learners")) != 0 {
		t.Errorf("a teacher has no learner record of their own: %d %v", code, page)
	}

	// Taken off the club, the learner keeps the record their patron wrote.
	if code, b := w.Call(patron, http.MethodDelete, fmt.Sprintf("/api/v1/co-curricular/%d/members/%d/", clubID, learner), nil); code != http.StatusOK {
		t.Fatalf("the patron takes the learner off: %d %v", code, b)
	}
	_, page = w.Call(learner, http.MethodGet, learnerPath, nil)
	acts := list(learnerNamed(page, learner), "activities")
	if len(acts) != 1 || acts[0]["member"] != false || len(list(acts[0], "records")) != 1 {
		t.Errorf("the record stays with the learner after they leave: %v", acts)
	}
}

// Before a term's report cards are published, a school's leaders see which learners with a card have no co-curricular
// record that term, and whether they belong to any activity (N8b).
func TestLeadersSeeWhoHasNoCoCurricularRecordBeforeReports(t *testing.T) {
	w := setupWorld(t)
	school := w.School("Co-curricular")
	term := w.Term(school)
	head := w.Person("teacher", "headteacher", school)
	patron := w.Person("teacher", "subject_teacher", school)
	described := w.Person("student", "student", school)
	inClass(t, w, described, "S1")
	waiting := w.Person("student", "student", school)
	inClass(t, w, waiting, "S1")
	unplaced := w.Person("student", "student", school)
	inClass(t, w, unplaced, "S2")
	noCard := w.Person("student", "student", school)
	inClass(t, w, noCard, "S2")
	// Marked this term with no card yet: report cards are written when the class's are published.
	marked := w.Person("student", "student", school)
	inClass(t, w, marked, "S2")
	class := w.Class(school, head)
	w.Enrol(class, marked)
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO grading_subjectgrade (student_id, assigned_class_id, term_id, formative_score, summative_score,
		  total_score, grade_letter, descriptor, finalized_by_id, finalized_at) VALUES ($1, $2, $3, 0, 70, 70, 'B', 'Very good', $4, now())`,
		marked, class, term, head); err != nil {
		t.Fatalf("mark: %v", err)
	}
	for _, l := range []int64{described, waiting, unplaced} {
		if _, err := w.Pool.Exec(t.Context(), `INSERT INTO grading_reportcard (institution_id, student_id, term_id, is_published, generated_at)
			VALUES ($1, $2, $3, false, now())`, school, l, term); err != nil {
			t.Fatalf("report card: %v", err)
		}
	}

	programme := fmt.Sprintf("/api/v1/schools/%d/co-curricular/", school)
	_, page := w.Call(head, http.MethodPost, programme, club(w, patron))
	clubID := int64(activityNamed(page, "Environment Club")["id"].(float64))
	for _, l := range []int64{described, waiting} {
		if code, b := w.Call(patron, http.MethodPost, fmt.Sprintf("/api/v1/co-curricular/%d/members/", clubID), map[string]any{"learner_id": l}); code != http.StatusCreated {
			t.Fatalf("add member: %d %v", code, b)
		}
	}
	record := map[string]any{"term_id": term, "attendance": "good", "participation": "active", "interest": "high", "teamwork": "outstanding",
		"initiative": "occasionally", "skills": "good", "conduct": "exemplary"}
	if code, b := w.Call(patron, http.MethodPut, fmt.Sprintf("/api/v1/co-curricular/%d/records/%d/", clubID, described), record); code != http.StatusOK {
		t.Fatalf("record: %d %v", code, b)
	}

	path := fmt.Sprintf("%sunrecorded/?term=%d", programme, term)
	code, page := w.Call(head, http.MethodGet, path, nil)
	if code != http.StatusOK {
		t.Fatalf("the head reads who has no record: %d %v", code, page)
	}
	got := map[int64]bool{}
	for _, l := range list(page, "learners") {
		got[int64(l["id"].(float64))] = l["placed"].(bool)
	}
	if len(got) != 3 || got[waiting] != true || got[unplaced] != false || got[marked] != false {
		t.Errorf("the learner waiting for their patron, the one in no activity and the one marked before publishing, not the described one nor one with neither card nor mark: %v", got)
	}
	if code, b := w.Call(patron, http.MethodGet, path, nil); code != http.StatusForbidden {
		t.Errorf("a patron does not read the school's list: %d %v", code, b)
	}
}
