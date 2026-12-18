package subjects

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

// The learner's progress and portfolio (docs/curriculum-cbc.md, 7c; specification §36, §50–52).

func (aw activityWorld) progress(user int64) (int, map[string]any) {
	return aw.w.Call(user, http.MethodGet, "/api/v1/learner/progress/", nil)
}

func (aw activityWorld) subjectProgress(user int64) (int, map[string]any) {
	return aw.w.Call(user, http.MethodGet, fmt.Sprintf("/api/v1/learner/progress/subjects/class-%d/", aw.class), nil)
}

func (aw activityWorld) portfolio(user int64) (int, map[string]any) {
	return aw.w.Call(user, http.MethodGet, "/api/v1/learner/portfolio/", nil)
}

// opens records the learner opening a catalogue item, as the reader does; the record goes before the item does.
func (aw activityWorld) opens(t *testing.T, item string) {
	t.Helper()
	t.Cleanup(func() {
		_, _ = aw.w.Pool.Exec(context.Background(), `DELETE FROM resources_contentengagement WHERE student_id = $1`, aw.learner)
	})
	aw.exec(`INSERT INTO resources_contentengagement (id, view_count, active_time_seconds, completion_percentage, last_position,
		is_completed, first_accessed, last_accessed, content_item_id, student_id, status)
		VALUES (gen_random_uuid(), 1, 60, 10, 0, false, now(), now(), $1::uuid, $2, 'in_progress')`, item, aw.learner)
}

// doWater publishes the water activity, has the learner hand it in, the teacher assess it (the criterion on the
// outcome at level, the other demonstrating) and the learner reflect. It returns the activity's id.
func (aw activityWorld) doWater(t *testing.T, level, feedback string) int64 {
	t.Helper()
	_, created := aw.staff(aw.teacher2, http.MethodPost, "", aw.water(true))
	id := num(created["id"])
	criteria := list(created["rubric"].(map[string]any)["criteria"])
	path := fmt.Sprintf("activities/%d/", id)
	work := map[string]any{"plan": "Count people first.", "response": "Shares by family size.", "evidence": map[string]any{
		"data_calculations": map[string]string{"text": "600 ÷ 40 = 15"}, "recommended_solution": map[string]string{"text": "Share by people."}}}
	aw.learnerCall(http.MethodPut, path+"attempt/", work)
	if code, body := aw.learnerCall(http.MethodPost, path+"attempt/submit/", nil); code != http.StatusOK {
		t.Fatalf("hand in = %d %v", code, body)
	}
	_, waiting := aw.staff(aw.teacher2, http.MethodGet, "attempts/", nil)
	attempt := num(list(waiting["results"])[0]["id"])
	results := []map[string]any{{"criterion_id": num(criteria[0]["id"]), "level": level}, {"criterion_id": num(criteria[1]["id"]), "level": "demonstrating"}}
	if code, body := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt),
		map[string]any{"outcome": "assessed", "feedback": feedback, "criteria": results}); code != http.StatusCreated {
		t.Fatalf("assess = %d %v", code, body)
	}
	if code, body := aw.learnerCall(http.MethodPut, path+"attempt/reflection/", map[string]string{"reflection": "Next time I will show every step."}); code != http.StatusOK {
		t.Fatalf("reflect = %d %v", code, body)
	}
	return id
}

// tryFractions answers the fractions exercise with one choice wrong and checks the written answer as Partly: 6 of 8,
// which reads Developing (5d).
func (aw activityWorld) tryFractions(t *testing.T, id int64) string {
	t.Helper()
	path := fmt.Sprintf("exercises/%d/", id)
	_, view := aw.learnerCall(http.MethodGet, path, nil)
	qs := list(view["exercise"].(map[string]any)["questions"])
	qid := func(n int) string { return fmt.Sprint(num(qs[n]["id"])) }
	answers := map[string]any{qid(0): map[string]any{"choice": 0}, qid(1): map[string]any{"text": "1/2"}, qid(2): map[string]any{"number": 450},
		qid(3): map[string]any{"matches": []string{"0.25", "0.5", "0.75"}}, qid(4): map[string]any{"text": "10/15 is more than 9/15."}}
	if code, body := aw.learnerCall(http.MethodPost, path+"attempts/", map[string]any{"answers": answers}); code != http.StatusOK {
		t.Fatalf("try = %d %v", code, body)
	}
	code, body := aw.learnerCall(http.MethodPut, path+"attempts/latest/self-check/", map[string]any{"checks": map[string]string{qid(4): "partly"}})
	if attempt, _ := body["attempt"].(map[string]any); code != http.StatusOK || attempt["status"] != "developing" {
		t.Fatalf("self-check = %d %v", code, body)
	}
	return "developing"
}

func subjectNamed(page map[string]any, key string) map[string]any {
	for _, s := range list(page["subjects"]) {
		if s["subject"].(map[string]any)["key"] == key {
			return s
		}
	}
	return nil
}

func measure(row map[string]any, name string) map[string]any {
	m, _ := row[name].(map[string]any)
	return m
}

func TestProgressKeepsCoverageApartFromCompetency(t *testing.T) {
	aw := newActivityWorld(t)
	book, _, _ := aw.catalogue()
	maths := fmt.Sprintf("class-%d", aw.class)
	teacher := aw.scalarText(`SELECT full_name FROM accounts_user WHERE id = $1`, aw.teacher2)

	if code, _ := aw.progress(aw.teacher); code != http.StatusForbidden {
		t.Errorf("a teacher reading learner progress = %d", code)
	}

	// Opening a book and attending a lesson cover Fractions; nothing is assessed yet.
	aw.opens(t, book)
	code, page := aw.progress(aw.learner)
	row := subjectNamed(page, maths)
	if code != http.StatusOK || row == nil {
		t.Fatalf("progress = %d %v", code, page)
	}
	if c := measure(row, "coverage"); num(c["done"]) != 2 || num(c["of"]) != 4 {
		t.Errorf("coverage = %v, want 2 of 4 (the book and a lesson, of two items and two lessons)", c)
	}
	if o := measure(row, "outcomes"); num(o["of"]) != 2 || num(o["demonstrating"]) != 0 || num(o["developing"]) != 0 {
		t.Errorf("opening and attending demonstrated outcomes: %v", o)
	}
	if page["curriculum"] == "" || page["curriculum"] == nil {
		t.Errorf("the curriculum progress is measured against is missing: %v", page)
	}

	// An exercise on the outcome, not yet tried; then the activity, assessed as developing.
	_, ex := aw.staff(aw.teacher2, http.MethodPost, "exercises/", aw.fractions(true))
	exercise := num(ex["id"])
	activity := aw.doWater(t, "developing", "A fair plan; show how you compared the shares.")

	_, page = aw.progress(aw.learner)
	row = subjectNamed(page, maths)
	if a := measure(row, "activities"); num(a["done"]) != 1 || num(a["of"]) != 1 {
		t.Errorf("activities = %v, want 1 of 1 handed in", a)
	}
	if o := measure(row, "outcomes"); num(o["developing"]) != 1 || num(o["demonstrating"]) != 0 {
		t.Errorf("outcomes = %v, want one developing", o)
	}
	if c := measure(row, "coverage"); num(c["done"]) != 2 {
		t.Errorf("doing an activity moved coverage: %v", c)
	}
	if p := measure(row, "practice"); num(p["of"]) != 1 || num(p["tried"]) != 0 {
		t.Errorf("practice = %v, want 0 of 1 tried", p)
	}
	feedback := list(page["feedback"])
	if len(feedback) != 1 || feedback[0]["feedback"] != "A fair plan; show how you compared the shares." || feedback[0]["by"] != teacher ||
		num(feedback[0]["activity_id"]) != activity || feedback[0]["subject_key"] != maths {
		t.Errorf("feedback = %v", feedback)
	}
	recs := list(page["recommendations"])
	if len(recs) != 1 || recs[0]["reason"] != "developing" || recs[0]["outcome"].(map[string]any)["code"] != "F2" {
		t.Fatalf("recommendations = %v", recs)
	}
	if next, _ := recs[0]["exercise"].(map[string]any); next == nil || num(next["id"]) != exercise {
		t.Errorf("the recommendation's exercise = %v", recs[0])
	}
	skills := list(page["skills"])
	if len(skills) != 1 || num(skills[0]["id"]) != aw.skill {
		t.Fatalf("skills = %v", skills)
	}
	if _, scored := skills[0]["score"]; scored {
		t.Errorf("a generic skill was given a score: %v", skills[0])
	}
	ev := list(skills[0]["evidence"])
	if len(ev) != 1 || num(ev[0]["activity_id"]) != activity || ev[0]["by"] != teacher {
		t.Fatalf("skill evidence = %v", ev)
	}
	if levels, _ := ev[0]["levels"].(map[string]any); num(levels["developing"]) != 1 || num(levels["demonstrating"]) != 1 {
		t.Errorf("the skill's evidence levels = %v", ev[0])
	}

	// The subject opens as its topics and outcomes, each outcome with its evidence and practice.
	code, sub := aw.subjectProgress(aw.learner)
	topics := list(sub["topics"])
	if code != http.StatusOK || len(topics) != 2 || num(topics[0]["id"]) != aw.topics[0] {
		t.Fatalf("subject progress = %d %v", code, sub)
	}
	fractions := list(topics[0]["learning_outcomes"])
	if len(fractions) != 1 || fractions[0]["level"] != "developing" {
		t.Fatalf("Fractions' outcomes = %v", fractions)
	}
	evidence := list(fractions[0]["evidence"])
	if len(evidence) != 1 || evidence[0]["title"] != "Sharing water fairly" || evidence[0]["by"] != teacher || evidence[0]["kind"] != "activity_of_integration" {
		t.Errorf("the outcome's evidence = %v", evidence)
	}
	if c := measure(topics[0], "coverage"); num(c["done"]) != 2 || num(c["of"]) != 2 {
		t.Errorf("Fractions' coverage = %v", c)
	}
	if o := measure(topics[0], "outcomes"); num(o["of"]) != 1 || num(o["developing"]) != 1 {
		t.Errorf("Fractions' competency measure = %v, want 1 of 1 developing", o)
	}
	if decimals := list(topics[1]["learning_outcomes"]); len(decimals) != 1 || decimals[0]["level"] != "" {
		t.Errorf("Decimals' outcome should be not yet assessed: %v", decimals)
	}
	if code, _ := aw.w.Call(aw.learner, http.MethodGet, fmt.Sprintf("/api/v1/learner/progress/subjects/class-%d/", aw.class+1000000), nil); code != http.StatusNotFound {
		t.Errorf("a subject that isn't theirs = %d", code)
	}

	// Practice reads apart: a try shows on the outcome and the measure, never as competency.
	reading := aw.tryFractions(t, exercise)
	_, sub = aw.subjectProgress(aw.learner)
	outcome := list(list(sub["topics"])[0]["learning_outcomes"])[0]
	if practice, _ := outcome["practice"].(map[string]any); practice == nil || num(practice["exercise_id"]) != exercise || practice["reading"] != reading {
		t.Errorf("the outcome's practice = %v, want %s", outcome["practice"], reading)
	}
	if outcome["level"] != "developing" {
		t.Errorf("practising changed the assessed level to %v", outcome["level"])
	}
	_, page = aw.progress(aw.learner)
	if p := measure(subjectNamed(page, maths), "practice"); num(p["tried"]) != 1 || num(p["developing"]) != 1 {
		t.Errorf("practice after a try = %v", p)
	}
}

func TestThePortfolioHoldsOnlyTheLearnersOwnWork(t *testing.T) {
	aw := newActivityWorld(t)
	other := aw.w.Person("student", "student", aw.school)
	_, ex := aw.staff(aw.teacher2, http.MethodPost, "exercises/", aw.fractions(true))
	exercise := num(ex["id"])
	activity := aw.doWater(t, "demonstrating", "Clear and fair.")
	reading := aw.tryFractions(t, exercise)

	code, page := aw.portfolio(aw.learner)
	entries := list(page["entries"])
	if code != http.StatusOK || len(entries) != 2 {
		t.Fatalf("portfolio = %d %v", code, page)
	}
	byKind := map[string]map[string]any{}
	for _, e := range entries {
		byKind[e["kind"].(string)] = e
	}
	work := byKind["integration"]
	if work == nil || num(work["id"]) != activity || work["status"] != "assessed" || work["feedback"] != "Clear and fair." ||
		work["reflection"] != "Next time I will show every step." || work["subject_key"] != fmt.Sprintf("class-%d", aw.class) || work["handed_in_at"] == nil {
		t.Fatalf("the activity's entry = %v", work)
	}
	if outcomes := list(work["outcomes"]); len(outcomes) != 1 || outcomes[0]["code"] != "F2" || outcomes[0]["level"] != "demonstrating" {
		t.Errorf("the activity's outcomes = %v", outcomes)
	}
	practice := byKind["exercise"]
	if practice == nil || num(practice["id"]) != exercise || practice["status"] != reading {
		t.Errorf("the exercise's entry = %v", practice)
	}

	if _, theirs := aw.portfolio(other); len(list(theirs["entries"])) != 0 {
		t.Errorf("another learner reads this learner's portfolio: %v", theirs)
	}
	if code, _ := aw.portfolio(aw.teacher2); code != http.StatusForbidden {
		t.Errorf("a teacher reading a learner's portfolio here = %d", code)
	}
}

func TestProgressReadsAnOutcomeStoredWithoutACode(t *testing.T) {
	aw := newActivityWorld(t)
	aw.exec(`INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id) VALUES ('Orders fractions', $1, $2)`,
		aw.version, aw.topics[0])
	code, page := aw.progress(aw.learner)
	if code != http.StatusOK {
		t.Fatalf("progress with an outcome that has no code = %d %v", code, page)
	}
	if o := measure(subjectNamed(page, fmt.Sprintf("class-%d", aw.class)), "outcomes"); num(o["of"]) != 3 {
		t.Errorf("outcomes = %v, want 3 with the uncoded one", o)
	}
}

func TestTheLearnersTeacherAndParentReadTheirProgressAndNobodyElse(t *testing.T) {
	aw := newActivityWorld(t)
	parent := aw.w.Person("parent", "", 0)
	aw.w.LinkParent(parent, aw.learner, "approved")
	t.Cleanup(func() {
		_, _ = aw.w.Pool.Exec(context.Background(), `DELETE FROM academic_access_audit_logs WHERE target_learner = $1`, aw.learner)
	})
	key := fmt.Sprintf("class-%d", aw.class)
	overview := fmt.Sprintf("/api/v1/learners/%d/progress/", aw.learner)
	subject := fmt.Sprintf("/api/v1/learners/%d/progress/subjects/%s/", aw.learner, key)
	_, own := aw.progress(aw.learner)
	for _, viewer := range []int64{aw.teacher, parent} {
		code, page := aw.w.Call(viewer, http.MethodGet, overview, nil)
		if code != http.StatusOK || subjectNamed(page, key) == nil || page["curriculum"] != own["curriculum"] {
			t.Errorf("viewer %d reading the learner's progress = %d %v", viewer, code, page)
		}
		if code, page := aw.w.Call(viewer, http.MethodGet, subject, nil); code != http.StatusOK || page["topics"] == nil {
			t.Errorf("viewer %d reading the learner's subject = %d %v", viewer, code, page)
		}
	}
	// The teacher reads only the subject they teach the learner; the parent reads every subject, Science included.
	science := fmt.Sprintf("subject-%d", aw.libraryWorld.science)
	keys := func(viewer int64) []string {
		_, page := aw.w.Call(viewer, http.MethodGet, overview, nil)
		out := []string{}
		for _, s := range page["subjects"].([]any) {
			out = append(out, s.(map[string]any)["subject"].(map[string]any)["key"].(string))
		}
		return out
	}
	if got := keys(aw.teacher); fmt.Sprint(got) != fmt.Sprintf("[%s]", key) {
		t.Errorf("the teacher reads subjects %v, want only %s", got, key)
	}
	if got := keys(parent); len(got) != 2 {
		t.Errorf("the parent reads subjects %v, want %s and %s", got, key, science)
	}
	scienceAddress := fmt.Sprintf("/api/v1/learners/%d/progress/subjects/%s/", aw.learner, science)
	if code, _ := aw.w.Call(aw.teacher, http.MethodGet, scienceAddress, nil); code != http.StatusNotFound {
		t.Errorf("the teacher reading a subject they don't teach = %d", code)
	}
	if code, _ := aw.w.Call(parent, http.MethodGet, scienceAddress, nil); code != http.StatusOK {
		t.Errorf("the parent reading Science = %d", code)
	}

	for _, stranger := range []int64{aw.teacher2, aw.outsider, aw.learner} {
		if code, _ := aw.w.Call(stranger, http.MethodGet, overview, nil); code != http.StatusNotFound {
			t.Errorf("user %d reading a learner they don't teach or parent = %d", stranger, code)
		}
		if code, _ := aw.w.Call(stranger, http.MethodGet, subject, nil); code != http.StatusNotFound {
			t.Errorf("user %d reading the learner's subject = %d", stranger, code)
		}
	}
}
