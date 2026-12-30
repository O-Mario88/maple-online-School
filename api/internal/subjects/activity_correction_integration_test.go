package subjects

import (
	"fmt"
	"net/http"
	"sync"
	"testing"
	"time"
)

// handedIn writes Sharing water fairly, has the learner do it and hand it in, and answers with the attempt and the
// two criteria: the one that assesses an outcome and the one that does not.
func (aw activityWorld) handedIn(t *testing.T) (attempt, withOutcome, without int64) {
	t.Helper()
	_, created := aw.staff(aw.teacher2, http.MethodPost, "", aw.water(true))
	criteria := list(created["rubric"].(map[string]any)["criteria"])
	path := fmt.Sprintf("activities/%d/", num(created["id"]))
	draft := map[string]any{"plan": "Count people per family first.", "response": "Shares by family size.", "evidence": map[string]any{
		"data_calculations":    map[string]string{"text": "600 ÷ 40 people = 15 litres each"},
		"recommended_solution": map[string]string{"text": "Share by the number of people."}}}
	if code, body := aw.learnerCall(http.MethodPut, path+"attempt/", draft); code != http.StatusOK {
		t.Fatalf("save = %d %v", code, body)
	}
	code, view := aw.learnerCall(http.MethodPost, path+"attempt/submit/", nil)
	if code != http.StatusOK {
		t.Fatalf("hand in = %d %v", code, view)
	}
	return num(view["attempt"].(map[string]any)["id"]), num(criteria[0]["id"]), num(criteria[1]["id"])
}

// A teacher who assessed work wrongly corrects it, saying why (docs/learning-framework.md, section 4, step 3). The
// correction is a new assessment that replaces the first: the first stays on record, its competency evidence no
// longer counts, and the learner's progress shows the corrected level once, at the time the work was assessed.
func TestATeacherCorrectsAnAssessmentAndItsEarlierEvidenceNoLongerCounts(t *testing.T) {
	aw := newActivityWorld(t)
	attempt, withOutcome, without := aw.handedIn(t)
	results := func(level string, marks int) []map[string]any {
		return []map[string]any{{"criterion_id": withOutcome, "level": level, "marks": marks}, {"criterion_id": without, "level": "developing"}}
	}
	correct := func(user int64, reason, level string, marks int) (int, map[string]any) {
		return aw.staff(user, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/correction/", attempt),
			map[string]any{"reason": reason, "feedback": "A fair plan, well explained.", "criteria": results(level, marks)})
	}
	effective := func() int64 {
		return aw.scalar(`SELECT count(*) FROM competency_evidence WHERE learner_id = $1 AND superseded_at IS NULL`, aw.learner)
	}

	if code, body := correct(aw.teacher2, "Marks were added up wrongly.", "demonstrating", 9); code != http.StatusBadRequest {
		t.Fatalf("correcting work that has not been assessed = %d %v", code, body)
	}
	assessed := map[string]any{"outcome": "assessed", "feedback": "A fair plan.", "criteria": results("developing", 6)}
	if code, body := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt), assessed); code != http.StatusCreated {
		t.Fatalf("assess = %d %v", code, body)
	}
	var first time.Time
	if err := aw.w.Pool.QueryRow(t.Context(), `SELECT recorded_at FROM competency_evidence WHERE learner_id = $1`, aw.learner).Scan(&first); err != nil {
		t.Fatalf("the first evidence: %v", err)
	}

	if code, body := correct(aw.teacher2, "   ", "demonstrating", 9); code != http.StatusBadRequest {
		t.Errorf("a correction with no reason = %d %v", code, body)
	}
	if code, _ := correct(aw.outsider, "Marks were added up wrongly.", "demonstrating", 9); code != http.StatusNotFound {
		t.Errorf("another school's teacher correcting the work = %d", code)
	}
	if code, _ := correct(aw.learner, "I deserve more.", "demonstrating", 10); code != http.StatusForbidden && code != http.StatusNotFound {
		t.Errorf("the learner correcting their own assessment = %d", code)
	}
	if n := effective(); n != 1 {
		t.Fatalf("refused corrections left %d effective evidence, want 1", n)
	}

	code, corrected := correct(aw.teacher2, "Marks were added up wrongly.", "demonstrating", 9)
	latest, _ := corrected["assessment"].(map[string]any)
	if code != http.StatusCreated || corrected["status"] != "assessed" || latest["corrected"] != true || latest["feedback"] != "A fair plan, well explained." {
		t.Fatalf("correct = %d %v", code, corrected)
	}
	history := list(corrected["assessments"])
	if len(history) != 2 || history[0]["superseded"] != true || history[0]["correction_reason"] != "" ||
		history[1]["superseded"] != false || history[1]["correction_reason"] != "Marks were added up wrongly." {
		t.Fatalf("the assessments on record = %v", history)
	}

	// The first evidence is kept and no longer counts; the corrected evidence stands in its place and at its time.
	if all := aw.scalar(`SELECT count(*) FROM competency_evidence WHERE learner_id = $1`, aw.learner); all != 2 {
		t.Errorf("evidence rows kept = %d, want 2", all)
	}
	var level string
	var at time.Time
	if err := aw.w.Pool.QueryRow(t.Context(), `SELECT level, recorded_at FROM competency_evidence WHERE learner_id = $1 AND superseded_at IS NULL`,
		aw.learner).Scan(&level, &at); err != nil {
		t.Fatalf("the effective evidence: %v", err)
	}
	if level != "demonstrating" || !at.Equal(first) {
		t.Errorf("the effective evidence = %s at %v, want demonstrating at %v", level, at, first)
	}

	// The learner reads the corrected assessment, and their progress counts the outcome once, at the corrected level.
	_, view := aw.learnerCall(http.MethodGet, fmt.Sprintf("activities/%d/", num(corrected["activity"].(map[string]any)["id"])), nil)
	theirs, _ := view["attempt"].(map[string]any)["assessment"].(map[string]any)
	if theirs["corrected"] != true || list(theirs["criteria"])[0]["level"] != "demonstrating" {
		t.Errorf("the learner's view of the assessment = %v", theirs)
	}
	if _, shown := view["attempt"].(map[string]any)["assessments"]; shown {
		t.Errorf("the learner is shown the record of corrections: %v", view["attempt"])
	}
	_, sub := aw.w.Call(aw.learner, http.MethodGet, fmt.Sprintf("/api/v1/learner/progress/subjects/class-%d/", aw.class), nil)
	outcomes := list(list(sub["topics"])[0]["learning_outcomes"])
	if len(outcomes) != 1 || outcomes[0]["level"] != "demonstrating" || len(list(outcomes[0]["evidence"])) != 1 {
		t.Errorf("the outcome in the learner's progress = %v", outcomes)
	}

	// A correction can itself be corrected; there is still one effective piece of evidence.
	if code, body := correct(aw.teacher2, "The second criterion was read against the wrong descriptor.", "developing", 7); code != http.StatusCreated {
		t.Fatalf("a second correction = %d %v", code, body)
	}
	if n := effective(); n != 1 {
		t.Errorf("effective evidence after two corrections = %d, want 1", n)
	}
}

// A teacher and the head who press Assess on the same work at the same moment make one assessment and one piece of evidence.
func TestWorkAssessedTwiceAtOnceIsAssessedOnce(t *testing.T) {
	aw := newActivityWorld(t)
	attempt, withOutcome, without := aw.handedIn(t)
	colleague := aw.w.Person("institution", "headteacher", aw.school)
	body := map[string]any{"outcome": "assessed", "feedback": "A fair plan.", "criteria": []map[string]any{
		{"criterion_id": withOutcome, "level": "developing", "marks": 6}, {"criterion_id": without, "level": "developing"}}}

	codes := make([]int, 2)
	var wg sync.WaitGroup
	for i, teacher := range []int64{aw.teacher2, colleague} {
		wg.Add(1)
		go func() {
			defer wg.Done()
			codes[i], _ = aw.staff(teacher, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt), body)
		}()
	}
	wg.Wait()

	if !(codes[0] == http.StatusCreated && codes[1] == http.StatusBadRequest) && !(codes[0] == http.StatusBadRequest && codes[1] == http.StatusCreated) {
		t.Fatalf("two assessments at once answered %v, want one 201 and one 400", codes)
	}
	if n := aw.scalar(`SELECT count(*) FROM activity_assessments WHERE attempt_id = $1`, attempt); n != 1 {
		t.Errorf("assessments made = %d, want 1", n)
	}
	if n := aw.scalar(`SELECT count(*) FROM competency_evidence WHERE learner_id = $1`, aw.learner); n != 1 {
		t.Errorf("evidence recorded = %d, want 1", n)
	}
}
