package subjects

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/reports"
)

// assessedOn publishes an Activity of Integration on one of the world's topics assessing a construct, has the
// learner hand it in and the subject teacher score its five bases.
func (aw activityWorld) assessedOn(topic int, construct int64, scores []int) {
	aw.w.T.Helper()
	body := aw.water(true)
	body["title"] = fmt.Sprintf("Activity on construct %d", construct)
	body["topic_ids"], body["competency_ids"], body["construct_id"] = []int64{aw.topics[topic]}, []int64{aw.outcomes[topic]}, construct
	body["rubric"] = map[string]any{"objective": "Uses the topic to decide", "bases": fiveBases(), "criteria": []any{
		map[string]any{"name": "Uses the topic", "competency_id": aw.outcomes[topic], "evidence": "Their working", "max_marks": 10,
			"descriptors": map[string]string{"further_practice": "With help", "developing": "Mostly", "demonstrating": "Fully"}}}}
	code, created := aw.staff(aw.teacher2, http.MethodPost, "", body)
	if code != http.StatusCreated {
		aw.w.T.Fatalf("create = %d %v", code, created)
	}
	path := fmt.Sprintf("activities/%d/", num(created["id"]))
	aw.learnerCall(http.MethodPut, path+"attempt/", map[string]any{"response": "My plan.", "evidence": map[string]any{
		"data_calculations": map[string]string{"text": "Worked out"}, "recommended_solution": map[string]string{"text": "Do this."}}})
	if code, body := aw.learnerCall(http.MethodPost, path+"attempt/submit/", nil); code != http.StatusOK {
		aw.w.T.Fatalf("submit = %d %v", code, body)
	}
	attempt := aw.scalar(`SELECT id FROM activity_attempts WHERE activity_id = $1`, num(created["id"]))
	rubric, _ := created["rubric"].(map[string]any)
	criterion := num(list(rubric["criteria"])[0]["id"])
	code, assessed := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt), map[string]any{
		"outcome": "assessed", "basis_scores": scores, "criteria": []map[string]any{{"criterion_id": criterion, "level": "developing"}}})
	if code != http.StatusCreated {
		aw.w.T.Fatalf("assess = %d %v", code, assessed)
	}
}

func recordOf(v any) (map[string]any, []map[string]any) {
	record, _ := v.(map[string]any)
	return record, list(record["constructs"])
}

func (aw activityWorld) subjectProgressPage() (int, map[string]any) {
	return aw.w.Call(aw.learner, http.MethodGet, fmt.Sprintf("/api/v1/learner/progress/subjects/class-%d/", aw.class), nil)
}

func TestALearnersConstructsGiveTheSubjectGradeWhereTheSchoolReadsIt(t *testing.T) {
	aw := newActivityWorld(t)
	r := chi.NewRouter()
	NewHandler(aw.w.Pool, library.NewPostgresStore(aw.w.Pool), aw.w.Auth.RequireUser).Mount(r)
	reports.NewHandler(reports.NewPostgresStore(aw.w.Pool), aw.w.Ids, aw.w.Auth.RequireUser).Mount(r)
	aw.w.Router = r
	constructs := aw.byConstructs()
	aw.exec(`INSERT INTO curriculum_construct_descriptors (construct_id, level, descriptor, pages)
		VALUES ($1, 'outstanding', 'Uses numbers to decide well in a new situation.', '72')`, constructs[0])
	progress := func() (map[string]any, []map[string]any) {
		code, page := aw.subjectProgressPage()
		if code != http.StatusOK {
			t.Fatalf("subject progress = %d %v", code, page)
		}
		return recordOf(page["constructs"])
	}

	record, levels := progress()
	if len(levels) != 2 || levels[0]["result"] != nil || num(record["assessed"]) != 0 || record["grade"] != "" {
		t.Fatalf("before any assessed activity = %v", record)
	}

	aw.assessedOn(0, constructs[0], []int{4, 3, 3, 2, 3}) // 15 of 20, Outstanding
	record, levels = progress()
	result, _ := levels[0]["result"].(map[string]any)
	descriptor, _ := levels[0]["descriptor"].(map[string]any)
	if result["level"] != "outstanding" || num(levels[0]["weight"]) != 4 || num(levels[0]["activities"]) != 1 ||
		descriptor["text"] != "Uses numbers to decide well in a new situation." || descriptor["pages"] != "72" {
		t.Fatalf("construct 1 = %v", levels[0])
	}
	if num(record["assessed"]) != 1 || record["grade"] != "" || record["average_weight"] != nil {
		t.Fatalf("no grade until both constructs have a level: %v", record)
	}

	aw.assessedOn(1, constructs[1], []int{2, 2, 1, 2, 1}) // 8 of 20, Basic
	record, levels = progress()
	if result, _ := levels[1]["result"].(map[string]any); result["level"] != "basic" || num(levels[1]["weight"]) != 2 ||
		levels[1]["descriptor"] != nil {
		t.Fatalf("construct 2 = %v", levels[1])
	}
	if record["grade"] != "C" || record["average_weight"] != 3.0 {
		t.Fatalf("weights 4 and 2 average 3, a C: %v", record)
	}

	// The class teacher reads the class's records; a teacher of another school cannot.
	path := fmt.Sprintf("/api/v1/grading/constructs/?class=%d", aw.class)
	code, class := aw.w.Call(aw.teacher, http.MethodGet, path, nil)
	learners := list(class["learners"])
	if code != http.StatusOK || class["by_constructs"] != true || len(learners) != 1 || num(learners[0]["student"]) != aw.learner {
		t.Fatalf("class constructs = %d %v", code, class)
	}
	if mine, _ := recordOf(learners[0]["record"]); mine["grade"] != "C" {
		t.Fatalf("the class view should give the learner's grade: %v", learners[0])
	}
	if code, _ := aw.w.Call(aw.outsider, http.MethodGet, path, nil); code != http.StatusNotFound {
		t.Errorf("another school's teacher = %d", code)
	}

	// The term report card the family reads carries the subject's record.
	term, head, parent := aw.w.Term(aw.school), aw.w.Person("institution", "headteacher", aw.school), aw.w.Person("parent", "parent", aw.school)
	aw.w.LinkParent(parent, aw.learner, "approved")
	if code, body := aw.w.Call(aw.teacher, http.MethodPost, "/api/v1/grading/subjects/", map[string]any{"class": aw.class, "term": term,
		"entries": []map[string]any{{"student": aw.learner, "formative_score": "15", "summative_score": "60"}}}); code != http.StatusOK {
		t.Fatalf("marks = %d %v", code, body)
	}
	if code, body := aw.w.Call(aw.teacher, http.MethodPost, "/api/v1/grading/reports/generate/", map[string]any{"class": aw.class, "term": term}); code != http.StatusOK {
		t.Fatalf("generate = %d %v", code, body)
	}
	report := aw.scalar(`SELECT id FROM grading_reportcard WHERE student_id = $1 AND term_id = $2`, aw.learner, term)
	reportPath := fmt.Sprintf("/api/v1/grading/reports/%d/", report)
	// The class is signed off for the term before the card goes to the family (D-18).
	for _, step := range []string{"moderation", "class_teacher", "head_teacher"} {
		aw.scalar(`INSERT INTO school_report_signoffs (class_id, term_id, step, by_id) VALUES ($1, $2, $3, $4) RETURNING id`, aw.class, term, step, head)
	}
	if code, body := aw.w.Call(head, http.MethodPatch, reportPath, map[string]any{"is_published": true}); code != http.StatusOK {
		t.Fatalf("publish = %d %v", code, body)
	}
	code, card := aw.w.Call(parent, http.MethodGet, reportPath, nil)
	subjects := list(card["subjects"])
	if code != http.StatusOK || len(subjects) != 1 {
		t.Fatalf("report card = %d %v", code, card)
	}
	if mine, levels := recordOf(subjects[0]["constructs"]); mine["grade"] != "C" || len(levels) != 2 {
		t.Fatalf("the report card's subject should carry its construct record: %v", subjects[0])
	}
}

func TestASubjectNotAssessedByConstructsHasNoRecord(t *testing.T) {
	aw := newActivityWorld(t)
	code, page := aw.subjectProgressPage()
	if code != http.StatusOK || page["constructs"] != nil {
		t.Fatalf("a subject without constructs = %d %v", code, page["constructs"])
	}
}
