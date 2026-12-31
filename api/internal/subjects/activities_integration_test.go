package subjects

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/activities"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherscope"
)

// activityWorld is the library world with a curriculum to write an Activity of Integration against: an active
// version for the class's level (the newest active one, so it is the class's curriculum even beside the framework
// migration 00051 seeds), an outcome on each topic, a generic skill, a value and a subject teacher.
type activityWorld struct {
	libraryWorld
	version  int64
	outcomes [2]int64
	skill    int64
	value    int64
	teacher2 int64 // a subject teacher of the learner's school
	outsider int64 // a subject teacher of another school
}

func newActivityWorld(t *testing.T) activityWorld {
	t.Helper()
	aw := activityWorld{libraryWorld: newLibraryWorld(t)}
	l := aw.libraryWorld
	education := l.scalar(`SELECT level_id FROM curriculum_classlevel WHERE id = $1`, l.level)
	aw.version = l.scalar(`INSERT INTO curriculum_curriculumversion (version_label, is_active, track_id, education_level_id, status)
		VALUES ($1, false, $2, $3, 'active') RETURNING id`, fmt.Sprintf("aoi-%d", l.learner), l.track, education)
	aw.outcomes[0] = l.scalar(`INSERT INTO curriculum_topiccompetency (description, code, curriculum_version_id, topic_id)
		VALUES ('Compares fractions in a real situation', 'F2', $1, $2) RETURNING id`, aw.version, l.topics[0])
	aw.outcomes[1] = l.scalar(`INSERT INTO curriculum_topiccompetency (description, code, curriculum_version_id, topic_id)
		VALUES ('Rounds decimals sensibly', 'D2', $1, $2) RETURNING id`, aw.version, l.topics[1])
	element := func(kind, code, name string) int64 {
		return l.scalar(`INSERT INTO curriculum_framework_elements (version_id, kind, code, name, assessed, position, pages)
			VALUES ($1, $2, $3, $4, $5, 1, '12') RETURNING id`, aw.version, kind, code, name, kind != "value")
	}
	aw.skill = element("generic_skill", "critical-thinking", "Critical thinking and problem solving")
	aw.value = element("value", "respect", "Respect")
	l.exec(`INSERT INTO curriculum_subjectcombination (is_core, class_level_id, subject_id) VALUES (true, $1, $2)`, l.level, l.maths)
	aw.teacher2 = l.w.Person("teacher", "subject_teacher", l.school)
	aw.outsider = l.w.Person("teacher", "subject_teacher", l.w.School("A school the learner isn't in"))

	// Registered after the library world's, so it runs first: everything on this curriculum version goes before it,
	// by the version rather than the subject, so the version never outlives the test (an active version left behind
	// is picked up by other packages' tests on the same level).
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = l.w.Pool.Exec(ctx, `DELETE FROM exercises WHERE subject_id = $1 OR curriculum_version_id = $2`, l.maths, aw.version)
		_, _ = l.w.Pool.Exec(ctx, `WITH gone AS (DELETE FROM learning_activities WHERE subject_id = $1 OR curriculum_version_id = $2 RETURNING rubric_id)
			DELETE FROM assessment_rubrics WHERE id IN (SELECT rubric_id FROM gone)`, l.maths, aw.version)
		_, _ = l.w.Pool.Exec(ctx, `DELETE FROM resource_alignments WHERE curriculum_version_id = $1`, aw.version)
		_, _ = l.w.Pool.Exec(ctx, `DELETE FROM resource_curriculum_mappings WHERE curriculum_version_id = $1`, aw.version)
		_, _ = l.w.Pool.Exec(ctx, `DELETE FROM curriculum_topiccompetency WHERE curriculum_version_id = $1`, aw.version)
		if _, err := l.w.Pool.Exec(ctx, `DELETE FROM curriculum_curriculumversion WHERE id = $1`, aw.version); err != nil {
			t.Errorf("the test's curriculum version outlives it: %v", err)
		}
	})
	return aw
}

// water is a complete Activity of Integration on Fractions with two criteria: one assessing an outcome, one not.
func (aw activityWorld) water(publish bool) map[string]any {
	criterion := func(name string, outcome any, max int) map[string]any {
		return map[string]any{"name": name, "competency_id": outcome, "evidence": "Their table and working",
			"descriptors": map[string]string{"further_practice": "Compares with help", "developing": "Compares most fractions",
				"demonstrating": "Compares and explains every fraction"}, "max_marks": max}
	}
	return map[string]any{
		"title": "Sharing water fairly", "framing": "Use fractions to share a village's water.",
		"class_level_id": aw.level, "subject_id": aw.maths,
		"scenario":        "A village borehole gives 600 litres a day to 8 families of different sizes.",
		"tasks":           []string{"Work out each family's share", "Compare the shares as fractions", "Recommend a fair plan"},
		"expected_output": "A short report with your table", "materials": "Paper and a pencil", "minutes": 80,
		"evidence_kinds": []string{"data_calculations", "recommended_solution"}, "teacher_notes": "Watch for unlike denominators.",
		"topic_ids": []int64{aw.topics[0]}, "competency_ids": []int64{aw.outcomes[0]}, "element_ids": []int64{aw.skill},
		"rubric": map[string]any{"objective": "Uses fractions to make a fair decision",
			"criteria": []any{criterion("Compares fractions", aw.outcomes[0], 10), criterion("Communicates the plan", nil, 5)}},
		"publish": publish,
	}
}

func (aw activityWorld) staff(user int64, method, path string, body any) (int, map[string]any) {
	return aw.w.Call(user, method, "/api/v1/activities/"+path, body)
}

func (aw activityWorld) learnerCall(method, path string, body any) (int, map[string]any) {
	return aw.w.Call(aw.learner, method, fmt.Sprintf("/api/v1/learner/subjects/class-%d/%s", aw.class, path), body)
}

func (aw activityWorld) subjectActivities() []map[string]any {
	_, page := aw.get(aw.learner, fmt.Sprintf("class-%d/", aw.class))
	return list(page["activities"])
}

func num(v any) int64 {
	f, _ := v.(float64)
	return int64(f)
}

func TestATeacherWritesAnActivityOfIntegrationAgainstTheCurriculum(t *testing.T) {
	aw := newActivityWorld(t)

	code, body := aw.staff(aw.teacher2, http.MethodPost, "", aw.water(false))
	if code != http.StatusCreated {
		t.Fatalf("create = %d %v", code, body)
	}
	if body["status"] != "draft" || body["origin"] != "school" || body["outcomes_verified"] != false {
		t.Fatalf("a new activity = %v", body)
	}
	rubric, _ := body["rubric"].(map[string]any)
	if criteria := list(rubric["criteria"]); len(criteria) != 2 || rubric["title"] != "Sharing water fairly" {
		t.Fatalf("rubric = %v", rubric)
	}
	id := num(body["id"])

	if got := aw.subjectActivities(); len(got) != 0 {
		t.Fatalf("a draft reached the learner: %v", got)
	}

	refusals := []struct {
		name   string
		change func(map[string]any)
	}{
		{"a subject the class doesn't offer", func(b map[string]any) { b["subject_id"] = aw.science; b["topic_ids"] = []int64{} }},
		{"an outcome of another topic", func(b map[string]any) { b["competency_ids"] = []int64{aw.outcomes[1]} }},
		{"a value, which is never assessed", func(b map[string]any) { b["element_ids"] = []int64{aw.value} }},
		{"publishing with no evidence", func(b map[string]any) { b["evidence_kinds"] = []string{} }},
	}
	for _, r := range refusals {
		b := aw.water(true)
		r.change(b)
		if code, body := aw.staff(aw.teacher2, http.MethodPost, "", b); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v", r.name, code, body)
		}
	}
	if code, _ := aw.staff(aw.learner, http.MethodPost, "", aw.water(false)); code != http.StatusForbidden {
		t.Errorf("a learner writing an activity = %d", code)
	}
	if code, _ := aw.staff(aw.outsider, http.MethodGet, fmt.Sprintf("%d/", id), nil); code != http.StatusNotFound {
		t.Errorf("another school's teacher opening it = %d", code)
	}

	code, body = aw.staff(aw.teacher2, http.MethodPut, fmt.Sprintf("%d/", id), aw.water(true))
	if code != http.StatusOK || body["status"] != "published" {
		t.Fatalf("publish = %d %v", code, body)
	}
	_, mine := aw.staff(aw.teacher2, http.MethodGet, "", nil)
	if rows := list(mine["results"]); len(rows) != 1 || num(rows[0]["id"]) != id {
		t.Fatalf("the teacher's activities = %v", mine)
	}
	if _, theirs := aw.staff(aw.outsider, http.MethodGet, "", nil); len(list(theirs["results"])) != 0 {
		t.Fatalf("another school's teacher sees it: %v", theirs)
	}

	// Once a learner starts, the activity can no longer be rewritten, only archived.
	if code, body := aw.learnerCall(http.MethodPost, fmt.Sprintf("activities/%d/attempt/", id), nil); code != http.StatusOK {
		t.Fatalf("start = %d %v", code, body)
	}
	if code, _ := aw.staff(aw.teacher2, http.MethodPut, fmt.Sprintf("%d/", id), aw.water(true)); code != http.StatusBadRequest {
		t.Errorf("rewriting a started activity = %d", code)
	}
	if code, body := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("%d/archive/", id), nil); code != http.StatusOK || body["status"] != "archived" {
		t.Fatalf("archive = %d %v", code, body)
	}
	// The learner who started keeps their work to read, but can no longer change it.
	if got := aw.subjectActivities(); len(got) != 1 || got[0]["status"] != "archived" || got[0]["attempt_status"] != "in_progress" {
		t.Fatalf("an archived activity the learner started = %v", got)
	}
	if code, _ := aw.learnerCall(http.MethodPut, fmt.Sprintf("activities/%d/attempt/", id), map[string]any{"plan": "More"}); code != http.StatusBadRequest {
		t.Errorf("saving work on an archived activity = %d", code)
	}
}

func TestALearnerDoesAnActivityAndATeacherAssessesItAgainstTheRubric(t *testing.T) {
	aw := newActivityWorld(t)
	_, created := aw.staff(aw.teacher2, http.MethodPost, "", aw.water(true))
	id := num(created["id"])
	rubric, _ := created["rubric"].(map[string]any)
	criteria := list(rubric["criteria"])
	if id == 0 || len(criteria) != 2 {
		t.Fatalf("create = %v", created)
	}
	withOutcome, without := num(criteria[0]["id"]), num(criteria[1]["id"])

	listed := aw.subjectActivities()
	if len(listed) != 1 || num(listed[0]["id"]) != id || listed[0]["attempt_status"] != "" || num(listed[0]["steps"]) != 3 {
		t.Fatalf("the subject's activities = %v", listed)
	}
	path := fmt.Sprintf("activities/%d/", id)
	code, view := aw.learnerCall(http.MethodGet, path, nil)
	activity, _ := view["activity"].(map[string]any)
	if code != http.StatusOK || activity["teacher_notes"] != "" || view["attempt"] != nil {
		t.Fatalf("open = %d %v", code, view)
	}
	if code, _ := aw.w.Call(aw.learner, http.MethodGet, fmt.Sprintf("/api/v1/learner/subjects/class-%d/activities/%d/", aw.class+1000000, id), nil); code != http.StatusNotFound {
		t.Errorf("opening it under a subject that isn't theirs = %d", code)
	}

	calculations := map[string]string{"text": "600 ÷ 40 people = 15 litres each"}
	draft := map[string]any{"plan": "Count people per family first.", "response": "Shares by family size.",
		"evidence":        map[string]any{"data_calculations": calculations},
		"self_assessment": map[string]string{fmt.Sprint(withOutcome): "developing"}}
	if code, body := aw.learnerCall(http.MethodPut, path+"attempt/", draft); code != http.StatusOK {
		t.Fatalf("save = %d %v", code, body)
	}
	if code, body := aw.learnerCall(http.MethodPost, path+"attempt/submit/", nil); code != http.StatusBadRequest {
		t.Fatalf("submitting without every kind of evidence = %d %v", code, body)
	}
	if code, _ := aw.learnerCall(http.MethodPut, path+"attempt/reflection/", map[string]string{"reflection": "Too soon"}); code != http.StatusBadRequest {
		t.Errorf("reflecting before feedback = %d", code)
	}
	draft["evidence"] = map[string]any{"data_calculations": calculations,
		"recommended_solution": map[string]string{"text": "Share by the number of people."}}
	aw.learnerCall(http.MethodPut, path+"attempt/", draft)
	code, view = aw.learnerCall(http.MethodPost, path+"attempt/submit/", nil)
	if work, _ := view["attempt"].(map[string]any); code != http.StatusOK || work["status"] != "submitted" {
		t.Fatalf("submit = %d %v", code, view)
	}
	if code, _ := aw.learnerCall(http.MethodPut, path+"attempt/", draft); code != http.StatusBadRequest {
		t.Errorf("changing handed-in work = %d", code)
	}
	// §75: handing the same work in again, as a retried request would, makes no second record.
	if code, _ := aw.learnerCall(http.MethodPost, path+"attempt/submit/", nil); code != http.StatusBadRequest {
		t.Errorf("handing the same work in again = %d", code)
	}
	if n := aw.scalar(`SELECT count(*) FROM activity_attempts WHERE learner_id = $1`, aw.learner); n != 1 {
		t.Errorf("the learner has %d attempts, want 1", n)
	}
	// The teacher who set it is told once, and it counts among their work to mark (audit A24).
	if n := aw.w.Notes(aw.teacher2, "submission"); n != 1 {
		t.Errorf("the teacher was told %d times, want 1", n)
	}
	if n, _, err := activities.ToMark(t.Context(), dbgen.New(aw.w.Pool), aw.teacher2, 0); err != nil || n != 1 {
		t.Errorf("work to mark = %d %v, want 1", n, err)
	}
	if n, _, err := activities.ToMark(t.Context(), dbgen.New(aw.w.Pool), aw.teacher2, teacherscope.Personal); err != nil || n != 0 {
		t.Errorf("work to mark outside school = %d %v, want 0", n, err)
	}

	_, waiting := aw.staff(aw.teacher2, http.MethodGet, "attempts/", nil)
	rows := list(waiting["results"])
	if len(rows) != 1 || num(rows[0]["learner"]) != aw.learner {
		t.Fatalf("waiting = %v", waiting)
	}
	attempt := num(rows[0]["id"])
	if _, theirs := aw.staff(aw.outsider, http.MethodGet, "attempts/", nil); len(list(theirs["results"])) != 0 {
		t.Fatalf("another school's teacher sees the work: %v", theirs)
	}
	if code, _ := aw.staff(aw.outsider, http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil); code != http.StatusNotFound {
		t.Errorf("another school's teacher opening the work = %d", code)
	}

	levels := func(a, b string) []map[string]any {
		return []map[string]any{{"criterion_id": withOutcome, "level": a, "marks": 6}, {"criterion_id": without, "level": b}}
	}
	assess := func(outcome, feedback string, results []map[string]any) (int, map[string]any) {
		return aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt),
			map[string]any{"outcome": outcome, "feedback": feedback, "criteria": results})
	}
	if code, _ := assess("assessed", "", levels("developing", "")); code != http.StatusBadRequest {
		t.Errorf("assessing without a level for every criterion = %d", code)
	}
	if code, body := assess("returned", "Show how you split the 600 litres.", levels("developing", "developing")); code != http.StatusCreated {
		t.Fatalf("return = %d %v", code, body)
	}
	evidence := func() int64 {
		return aw.scalar(`SELECT count(*) FROM competency_evidence WHERE learner_id = $1`, aw.learner)
	}
	if n := evidence(); n != 0 {
		t.Fatalf("returned work recorded %d competency evidence", n)
	}

	code, view = aw.learnerCall(http.MethodGet, path, nil)
	work, _ := view["attempt"].(map[string]any)
	feedback, _ := work["assessment"].(map[string]any)
	if work["status"] != "returned" || feedback["feedback"] != "Show how you split the 600 litres." {
		t.Fatalf("returned work = %d %v", code, view)
	}
	if code, _ := aw.learnerCall(http.MethodPut, path+"attempt/reflection/", map[string]string{"reflection": "I forgot the working."}); code != http.StatusOK {
		t.Errorf("reflecting after feedback = %d", code)
	}
	aw.learnerCall(http.MethodPut, path+"attempt/", draft)
	if code, body := aw.learnerCall(http.MethodPost, path+"attempt/submit/", nil); code != http.StatusOK {
		t.Fatalf("resubmit = %d %v", code, body)
	}

	code, assessed := assess("assessed", "A fair plan, well explained.", levels("demonstrating", "developing"))
	if code != http.StatusCreated || assessed["status"] != "assessed" || num(assessed["submissions"]) != 2 {
		t.Fatalf("assess = %d %v", code, assessed)
	}
	// Only the criterion that assesses an outcome becomes evidence, at the teacher's level, never the learner's own view.
	if n := evidence(); n != 1 {
		t.Fatalf("competency evidence = %d, want 1", n)
	}
	recorded := aw.scalar(`SELECT competency_id FROM competency_evidence WHERE learner_id = $1 AND level = 'demonstrating' AND verified_by = $2`,
		aw.learner, aw.teacher2)
	if recorded != aw.outcomes[0] {
		t.Fatalf("evidence was for outcome %d", recorded)
	}
	if code, _ := assess("assessed", "Again", levels("demonstrating", "developing")); code != http.StatusBadRequest {
		t.Errorf("assessing work twice = %d", code)
	}
}

// An independent learner's work is assessed by the teachers who teach them the subject and set them its work
// (Edwin, 23 Dec 2026): a teacher who set them a test or assignment in that subject and class. A school's teacher
// who doesn't, and a teacher who set them work in another subject, never see it.
func TestAnIndependentLearnersMapleActivityIsAssessedByTheirSubjectTeacher(t *testing.T) {
	aw := newActivityWorld(t)
	admin := aw.w.Person("admin", "", 0)
	_, created := aw.staff(admin, http.MethodPost, "", aw.water(true))
	if created["origin"] != "maple" {
		t.Fatalf("a platform admin's activity = %v", created)
	}
	id := num(created["id"])
	_, school := aw.staff(aw.teacher2, http.MethodPost, "", aw.water(true))

	// The library world's learner is in the school, so they see both.
	if n := len(aw.subjectActivities()); n != 2 {
		t.Fatalf("the school's learner sees %d activities, want 2", n)
	}
	if code, _ := aw.staff(aw.outsider, http.MethodGet, fmt.Sprintf("%d/", num(school["id"])), nil); code != http.StatusNotFound {
		t.Errorf("another school's teacher opening the school's activity = %d", code)
	}

	// Without a school, Maple's activity stays and the school's goes.
	aw.exec(`UPDATE institutions_institutionmembership SET status = 'inactive' WHERE user_id = $1`, aw.learner)
	listed := aw.subjectActivities()
	if len(listed) != 1 || num(listed[0]["id"]) != id {
		t.Fatalf("an independent learner's activities = %v", listed)
	}
	path := fmt.Sprintf("activities/%d/attempt/", id)
	aw.learnerCall(http.MethodPut, path, map[string]any{"evidence": map[string]any{
		"data_calculations": map[string]string{"text": "15 litres each"}, "recommended_solution": map[string]string{"text": "By people"}}})
	if code, body := aw.learnerCall(http.MethodPost, path+"submit/", nil); code != http.StatusOK {
		t.Fatalf("an independent learner submitting = %d %v", code, body)
	}

	setWork := func(teacher, topic int64) {
		work := aw.scalar(`INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions,
			is_published, title, topic_id) VALUES ('assignment', 'teacher', 20, now(), $1, '', true, 'Set work', $2) RETURNING id`, teacher, topic)
		aw.exec(`INSERT INTO assessments_submission (status, submitted_at, answers_data, total_score, assessment_id, student_id)
			VALUES ('submitted', now(), '{}', 0, $1, $2)`, work, aw.learner)
	}
	tutor := aw.w.Person("teacher", "", 0)
	setWork(tutor, aw.topics[0])
	otherSubject := aw.w.Person("teacher", "", 0)
	setWork(otherSubject, aw.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Cells', 1, $1, $2) RETURNING id`,
		aw.level, aw.science))

	for name, teacher := range map[string]int64{"the school's teacher": aw.teacher2, "a teacher of another subject": otherSubject} {
		if _, waiting := aw.staff(teacher, http.MethodGet, "attempts/", nil); len(list(waiting["results"])) != 0 {
			t.Errorf("%s sees the independent learner's work: %v", name, waiting)
		}
	}
	_, waiting := aw.staff(tutor, http.MethodGet, "attempts/", nil)
	rows := list(waiting["results"])
	if len(rows) != 1 || num(rows[0]["learner"]) != aw.learner {
		t.Fatalf("their subject teacher's waiting work = %v", waiting)
	}
	attempt := num(rows[0]["id"])
	if code, _ := aw.staff(otherSubject, http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil); code != http.StatusNotFound {
		t.Errorf("a teacher of another subject opening the work = %d", code)
	}
	rubric, _ := created["rubric"].(map[string]any)
	var results []map[string]any
	for _, c := range list(rubric["criteria"]) {
		results = append(results, map[string]any{"criterion_id": num(c["id"]), "level": "demonstrating", "marks": 5})
	}
	code, assessed := aw.staff(tutor, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt),
		map[string]any{"outcome": "assessed", "feedback": "A fair plan.", "criteria": results})
	if code != http.StatusCreated || assessed["status"] != "assessed" {
		t.Fatalf("their subject teacher assessing = %d %v", code, assessed)
	}
}

// An Activity of Integration may also be scored on NCDC's grid (docs/curriculum-ncdc.md section 10, N4a): learners
// read the grid before they start, the teacher gives the four scores with the levels, and the learner sees them back.
func TestAnActivityOfIntegrationIsScoredOnNCDCsGrid(t *testing.T) {
	aw := newActivityWorld(t)
	band := func(part string) map[string]string {
		return map[string]string{"three": "All of the " + part, "two": "Most of the " + part, "one": "Some of the " + part}
	}
	body := aw.water(true)
	rubric, _ := body["rubric"].(map[string]any)
	rubric["score_grid"] = map[string]any{"relevance": band("plan answers the task"), "accuracy": band("shares are right"),
		"coherence": band("report follows on"), "excellence": " Checks the plan against next month's water. "}
	code, created := aw.staff(aw.teacher2, http.MethodPost, "", body)
	if code != http.StatusCreated {
		t.Fatalf("create = %d %v", code, created)
	}
	id := num(created["id"])
	stored, _ := created["rubric"].(map[string]any)
	grid, _ := stored["score_grid"].(map[string]any)
	if grid["excellence"] != "Checks the plan against next month's water." {
		t.Fatalf("the grid = %v", stored)
	}
	criteria := list(stored["criteria"])

	path := fmt.Sprintf("activities/%d/", id)
	_, view := aw.learnerCall(http.MethodGet, path, nil)
	seen, _ := view["activity"].(map[string]any)
	if r, _ := seen["rubric"].(map[string]any); r["score_grid"] == nil {
		t.Fatalf("learners should read the grid before they start: %v", seen["rubric"])
	}
	aw.learnerCall(http.MethodPut, path+"attempt/", map[string]any{"response": "Shares by family size.", "evidence": map[string]any{
		"data_calculations": map[string]string{"text": "600 ÷ 40 = 15 litres each"}, "recommended_solution": map[string]string{"text": "Share by people."}}})
	if code, body := aw.learnerCall(http.MethodPost, path+"attempt/submit/", nil); code != http.StatusOK {
		t.Fatalf("submit = %d %v", code, body)
	}
	attempt := aw.scalar(`SELECT id FROM activity_attempts WHERE activity_id = $1`, id)
	assess := func(scores any) (int, map[string]any) {
		return aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt), map[string]any{
			"outcome": "assessed", "scores": scores, "criteria": []map[string]any{
				{"criterion_id": num(criteria[0]["id"]), "level": "developing"}, {"criterion_id": num(criteria[1]["id"]), "level": "developing"}}})
	}
	if code, _ := assess(nil); code != http.StatusBadRequest {
		t.Errorf("assessing work on a grid without its scores = %d", code)
	}
	if code, _ := assess(map[string]int{"relevance": 3, "accuracy": 4, "coherence": 2, "excellence": 1}); code != http.StatusBadRequest {
		t.Errorf("accuracy 4 of 3 = %d", code)
	}
	if code, body := assess(map[string]int{"relevance": 3, "accuracy": 2, "coherence": 2, "excellence": 1}); code != http.StatusCreated {
		t.Fatalf("assess = %d %v", code, body)
	}
	_, view = aw.learnerCall(http.MethodGet, path, nil)
	work, _ := view["attempt"].(map[string]any)
	feedback, _ := work["assessment"].(map[string]any)
	scores, _ := feedback["scores"].(map[string]any)
	if num(scores["relevance"]) != 3 || num(scores["accuracy"]) != 2 || num(scores["excellence"]) != 1 {
		t.Fatalf("the learner's scores = %v", feedback)
	}
	// The levels stay the competency evidence: the score adds none.
	if n := aw.scalar(`SELECT count(*) FROM competency_evidence WHERE learner_id = $1`, aw.learner); n != 1 {
		t.Errorf("competency evidence = %d, want 1", n)
	}
}

// byConstructs makes the world's subject one its curriculum assesses by constructs, as an Advanced Secondary subject
// is, with construct 1 on the first topic and construct 2 on the second; it returns the two constructs.
func (aw activityWorld) byConstructs() [2]int64 {
	aw.exec(`INSERT INTO curriculum_subject_assessments (version_id, subject_id, constructs, papers, pages)
		VALUES ($1, $2, 2, 1, '1')`, aw.version, aw.maths)
	var ids [2]int64
	for i, name := range []string{"Number in context", "Measurement and data"} {
		ids[i] = aw.scalar(`INSERT INTO curriculum_assessment_constructs (version_id, subject_id, number, name, description,
			objective, pages) VALUES ($1, $2, $3, $4, 'Uses it in real situations', 'AO: use it', '1') RETURNING id`,
			aw.version, aw.maths, i+1, name)
		aw.exec(`INSERT INTO curriculum_topic_constructs (topic_id, construct_id) VALUES ($1, $2)`, aw.topics[i], ids[i])
	}
	return ids
}

func fiveBases() []map[string]string {
	basis := func(name string) map[string]string {
		return map[string]string{"name": " " + name + " ", "four": "Fully", "three": "Mostly", "two": "Partly", "one": "Barely"}
	}
	return []map[string]string{basis("Interpreting the task"), basis("Generating ideas"), basis("Connecting ideas"),
		basis("Presenting ideas"), basis("Making a judgement")}
}

func TestAnAdvancedSecondaryActivityOfIntegrationIsScoredOnBasesOfAssessment(t *testing.T) {
	aw := newActivityWorld(t)
	constructs := aw.byConstructs()
	write := func(change func(rubric, body map[string]any)) (int, map[string]any) {
		body := aw.water(true)
		rubric, _ := body["rubric"].(map[string]any)
		change(rubric, body)
		return aw.staff(aw.teacher2, http.MethodPost, "", body)
	}
	refused := map[string]func(rubric, body map[string]any){
		"without bases": func(map[string]any, map[string]any) {},
		"on the grid": func(rubric, _ map[string]any) {
			band := map[string]string{"three": "All", "two": "Most", "one": "Some"}
			rubric["score_grid"] = map[string]any{"relevance": band, "accuracy": band, "coherence": band, "excellence": "More"}
		},
		"without a construct": func(rubric, _ map[string]any) { rubric["bases"] = fiveBases() },
		"with another topic's construct": func(rubric, body map[string]any) {
			rubric["bases"], body["construct_id"] = fiveBases(), constructs[1]
		},
	}
	for name, change := range refused {
		if code, body := write(change); code != http.StatusBadRequest {
			t.Errorf("publishing %s = %d %v", name, code, body)
		}
	}
	code, created := write(func(rubric, body map[string]any) { rubric["bases"], body["construct_id"] = fiveBases(), constructs[0] })
	if code != http.StatusCreated {
		t.Fatalf("create = %d %v", code, created)
	}
	stored, _ := created["rubric"].(map[string]any)
	bases := list(stored["bases"])
	construct, _ := created["construct"].(map[string]any)
	if len(bases) != 5 || bases[0]["name"] != "Interpreting the task" || num(construct["number"]) != 1 ||
		construct["name"] != "Number in context" {
		t.Fatalf("the bases and construct = %v %v", stored["bases"], created["construct"])
	}
	criteria := list(stored["criteria"])

	path := fmt.Sprintf("activities/%d/", num(created["id"]))
	_, view := aw.learnerCall(http.MethodGet, path, nil)
	seen, _ := view["activity"].(map[string]any)
	if r, _ := seen["rubric"].(map[string]any); len(list(r["bases"])) != 5 {
		t.Fatalf("learners should read the bases before they start: %v", seen["rubric"])
	}
	aw.learnerCall(http.MethodPut, path+"attempt/", map[string]any{"response": "Shares by family size.", "evidence": map[string]any{
		"data_calculations": map[string]string{"text": "600 ÷ 40 = 15 litres each"}, "recommended_solution": map[string]string{"text": "Share by people."}}})
	if code, body := aw.learnerCall(http.MethodPost, path+"attempt/submit/", nil); code != http.StatusOK {
		t.Fatalf("submit = %d %v", code, body)
	}
	attempt := aw.scalar(`SELECT id FROM activity_attempts WHERE activity_id = $1`, num(created["id"]))
	assess := func(scores any) (int, map[string]any) {
		return aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt), map[string]any{
			"outcome": "assessed", "basis_scores": scores, "criteria": []map[string]any{
				{"criterion_id": num(criteria[0]["id"]), "level": "developing"}, {"criterion_id": num(criteria[1]["id"]), "level": "developing"}}})
	}
	for name, scores := range map[string]any{"no scores": nil, "four scores": []int{4, 3, 3, 2}, "a 5": []int{5, 3, 3, 2, 3}} {
		if code, _ := assess(scores); code != http.StatusBadRequest {
			t.Errorf("assessing with %s = %d", name, code)
		}
	}
	if code, body := assess([]int{4, 3, 3, 2, 3}); code != http.StatusCreated {
		t.Fatalf("assess = %d %v", code, body)
	}
	_, view = aw.learnerCall(http.MethodGet, path, nil)
	work, _ := view["attempt"].(map[string]any)
	feedback, _ := work["assessment"].(map[string]any)
	result, _ := feedback["bases"].(map[string]any)
	// 15 of 5 to 20 on five bases: intervals of 3 from 5, so Outstanding (NR11).
	if len(feedback["basis_scores"].([]any)) != 5 || num(result["total"]) != 15 || num(result["min"]) != 5 ||
		num(result["max"]) != 20 || result["level"] != "outstanding" {
		t.Fatalf("the learner's scores = %v", feedback)
	}
}

func TestBasesAndConstructsBelongToSubjectsAssessedByConstructs(t *testing.T) {
	aw := newActivityWorld(t)
	body := aw.water(false)
	rubric, _ := body["rubric"].(map[string]any)
	rubric["bases"] = fiveBases()
	if code, got := aw.staff(aw.teacher2, http.MethodPost, "", body); code != http.StatusBadRequest {
		t.Errorf("bases on a Lower Secondary activity = %d %v", code, got)
	}
}

// A learner has the activity open on a laptop and a phone. Each save carries the revision that device last read
// (If-Match, as the saved menus do). The phone saves first, so the laptop's save is refused and the phone's work
// stays; once the laptop has read the newer draft it may save. A client that sends no revision saves as it always did.
func TestASecondDeviceCannotOverwriteALearnersNewerDraft(t *testing.T) {
	aw := newActivityWorld(t)
	_, created := aw.staff(aw.teacher2, http.MethodPost, "", aw.water(true))
	path := fmt.Sprintf("/api/v1/learner/subjects/class-%d/activities/%d/", aw.class, num(created["id"]))
	save := func(plan, ifMatch string) (int, map[string]any) {
		var headers map[string]string
		if ifMatch != "" {
			headers = map[string]string{"If-Match": ifMatch}
		}
		return aw.w.CallWithHeaders(aw.learner, http.MethodPut, path+"attempt/", map[string]any{"plan": plan}, headers)
	}
	revisionOf := func(view map[string]any) (int64, bool) {
		work, _ := view["attempt"].(map[string]any)
		v, ok := work["revision"].(float64)
		return int64(v), ok
	}
	storedPlan := func() string {
		var plan string
		if err := aw.w.Pool.QueryRow(context.Background(), `SELECT plan FROM activity_attempts WHERE learner_id = $1`, aw.learner).Scan(&plan); err != nil {
			t.Fatalf("read the stored plan: %v", err)
		}
		return plan
	}

	_, started := aw.w.Call(aw.learner, http.MethodPost, path+"attempt/", nil)
	read, ok := revisionOf(started)
	if !ok || read != 0 {
		t.Fatalf("a started attempt's revision = %d (present %v), want 0: %v", read, ok, started)
	}

	code, phone := save("From the phone: count people per family.", fmt.Sprint(read))
	if next, _ := revisionOf(phone); code != http.StatusOK || next != read+1 {
		t.Fatalf("the phone's save = %d, revision %d, want 200 and %d: %v", code, next, read+1, phone)
	}
	code, refused := save("From the laptop: share by family.", fmt.Sprint(read))
	if code != http.StatusPreconditionFailed || refused["code"] != "stale_revision" {
		t.Fatalf("the laptop's stale save = %d %v, want 412 stale_revision", code, refused)
	}
	if plan := storedPlan(); plan != "From the phone: count people per family." {
		t.Fatalf("the stale save changed the stored plan to %q", plan)
	}

	_, reread := aw.w.Call(aw.learner, http.MethodGet, path, nil)
	latest, _ := revisionOf(reread)
	if code, saved := save("From the laptop, after reading the phone's plan.", fmt.Sprintf(`"%d"`, latest)); code != http.StatusOK {
		t.Fatalf("the laptop's save with the revision it reread = %d %v", code, saved)
	}
	code, old := save("From a client that sends no revision.", "")
	if next, _ := revisionOf(old); code != http.StatusOK || next != latest+2 {
		t.Errorf("a save with no revision = %d, revision %d, want 200 and %d", code, next, latest+2)
	}
	if code, body := save("Unreadable revision.", "latest"); code != http.StatusBadRequest || body["code"] != "revision_required" {
		t.Errorf("a save with an unreadable revision = %d %v, want 400 revision_required", code, body)
	}
	if plan := storedPlan(); plan != "From a client that sends no revision." {
		t.Errorf("the stored plan = %q", plan)
	}
}
