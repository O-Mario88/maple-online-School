package subjects

import (
	"fmt"
	"net/http"
	"testing"
	"time"
)

// followUpWorld is an activity world with Sharing water fairly, and a follow-up task on the same outcome that
// learners never see in their lists.
type followUpWorld struct {
	activityWorld
	source   int64    // Sharing water fairly
	criteria [2]int64 // its criteria: the one on the outcome, and the other
	task     int64    // the follow-up task
	taskCrit [2]int64
}

func newFollowUpWorld(t *testing.T) followUpWorld {
	t.Helper()
	fw := followUpWorld{activityWorld: newActivityWorld(t)}
	created := func(body map[string]any) (int64, [2]int64) {
		code, out := fw.staff(fw.teacher2, http.MethodPost, "", body)
		if code != http.StatusCreated {
			t.Fatalf("write %v = %d %v", body["title"], code, out)
		}
		c := list(out["rubric"].(map[string]any)["criteria"])
		return num(out["id"]), [2]int64{num(c[0]["id"]), num(c[1]["id"])}
	}
	fw.source, fw.criteria = created(fw.water(true))
	fw.task, fw.taskCrit = created(fw.harvest())
	return fw
}

// harvest is a follow-up task on the outcome Sharing water fairly assesses, in a new setting.
func (fw followUpWorld) harvest() map[string]any {
	body := fw.water(true)
	body["title"] = "Sharing the bean harvest"
	body["scenario"] = "A group of 6 farmers of unequal plots harvests 90 bags of beans."
	body["teacher_notes"] = "By plot size, not by head."
	body["follow_up_only"] = true
	return body
}

func (fw followUpWorld) as(learner int64, method, rest string, body any) (int, map[string]any) {
	return fw.w.Call(learner, method, fmt.Sprintf("/api/v1/learner/subjects/class-%d/%s", fw.class, rest), body)
}

// does has learner save and hand in the activity, and answers with their attempt.
func (fw followUpWorld) does(t *testing.T, learner, activity int64) int64 {
	t.Helper()
	draft := map[string]any{"plan": "Count first.", "response": "Shares by size.", "evidence": map[string]any{
		"data_calculations":    map[string]string{"text": "600 ÷ 40 = 15"},
		"recommended_solution": map[string]string{"text": "Share by size."}}}
	path := fmt.Sprintf("activities/%d/attempt/", activity)
	if code, body := fw.as(learner, http.MethodPut, path, draft); code != http.StatusOK {
		t.Fatalf("save = %d %v", code, body)
	}
	code, view := fw.as(learner, http.MethodPost, path+"submit/", nil)
	if code != http.StatusOK {
		t.Fatalf("hand in = %d %v", code, view)
	}
	return num(view["attempt"].(map[string]any)["id"])
}

func (fw followUpWorld) assess(t *testing.T, attempt int64, criteria [2]int64, level string) {
	t.Helper()
	results := []map[string]any{{"criterion_id": criteria[0], "level": level}, {"criterion_id": criteria[1], "level": "developing"}}
	if code, body := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt),
		map[string]any{"outcome": "assessed", "feedback": "Read.", "criteria": results}); code != http.StatusCreated {
		t.Fatalf("assess = %d %v", code, body)
	}
}

func (fw followUpWorld) schedule(attempt int64, body map[string]any) (int, map[string]any) {
	return fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/follow-ups/", attempt), body)
}

// window moves a follow-up's window, as time passing would.
func (fw followUpWorld) window(id int64, opens, due string) {
	fw.exec(`UPDATE activity_follow_ups SET opens_at = now() + $2::interval, due_at = now() + $3::interval WHERE id = $1`, id, opens, due)
}

func (fw followUpWorld) listed(t *testing.T, learner int64) []map[string]any {
	t.Helper()
	code, out := fw.as(learner, http.MethodGet, "follow-ups/", nil)
	if code != http.StatusOK {
		t.Fatalf("the learner's follow-ups = %d %v", code, out)
	}
	return list(out["results"])
}

func (fw followUpWorld) followUps(t *testing.T, attempt int64) []map[string]any {
	t.Helper()
	code, out := fw.staff(fw.teacher2, http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil)
	if code != http.StatusOK {
		t.Fatalf("the teacher's read of the work = %d %v", code, out)
	}
	return list(out["follow_ups"])
}

// A teacher schedules an independent follow-up for assessed work: a different task on an outcome the work was
// assessed on, which the learner meets only when it opens, does without prompts, and is reported apart from the first
// work (docs/learning-framework.md, section 4, step 6). The task is in no learner's list; Go checks the work is
// assessed, the task is new to the learner, and the window; one follow-up of a purpose stands for a piece of work.
func TestATeacherSchedulesAnIndependentFollowUpTheLearnerMeetsWhenItOpens(t *testing.T) {
	fw := newFollowUpWorld(t)
	task := fmt.Sprintf("activities/%d/", fw.task)

	// A follow-up task is in no learner's list and cannot be opened, and it stays a follow-up task.
	if got := fw.subjectActivities(); len(got) != 1 || num(got[0]["id"]) != fw.source {
		t.Fatalf("the subject's activities = %v, want only Sharing water fairly", got)
	}
	if code, body := fw.as(fw.learner, http.MethodGet, task, nil); code != http.StatusNotFound {
		t.Errorf("opening a follow-up task nobody scheduled = %d %v", code, body)
	}
	if code, body := fw.as(fw.learner, http.MethodPut, task+"attempt/", map[string]any{"plan": "Early."}); code != http.StatusNotFound {
		t.Errorf("starting a follow-up task nobody scheduled = %d %v", code, body)
	}
	ordinary := fw.harvest()
	ordinary["follow_up_only"] = false
	if code, body := fw.staff(fw.teacher2, http.MethodPut, fmt.Sprintf("%d/", fw.task), ordinary); code != http.StatusBadRequest {
		t.Errorf("turning a follow-up task into a class activity = %d %v", code, body)
	}
	if code, body := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("%d/guidance/", fw.task),
		map[string]any{"mode": "guided", "prompts": map[string]string{"plan": "List what you know."}}); code != http.StatusBadRequest {
		t.Errorf("guided support on a follow-up task = %d %v", code, body)
	}
	if code, body := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("%d/guidance/", fw.task), map[string]any{"mode": "exam"}); code != http.StatusCreated {
		t.Errorf("exam conditions on a follow-up task = %d %v", code, body)
	}

	attempt := fw.does(t, fw.learner, fw.source)
	if code, body := fw.schedule(attempt, map[string]any{"activity_id": fw.task}); code != http.StatusBadRequest {
		t.Errorf("a follow-up for work not yet assessed = %d %v", code, body)
	}
	fw.assess(t, attempt, fw.criteria, "developing")

	// What Go refuses.
	_, classTask := fw.staff(fw.teacher2, http.MethodPost, "", func() map[string]any {
		b := fw.harvest()
		b["title"], b["follow_up_only"] = "Sharing seedlings", false
		return b
	}())
	soon := time.Now().Add(24 * time.Hour).UTC().Format(time.RFC3339)
	for name, body := range map[string]map[string]any{
		"the same activity":         {"activity_id": fw.source},
		"a class activity":          {"activity_id": num(classTask["id"])},
		"no activity":               {},
		"an unknown purpose":        {"activity_id": fw.task, "purpose": "retest"},
		"a window that opens early": {"activity_id": fw.task, "opens_at": soon},
		"a window that closes before it opens": {"activity_id": fw.task, "opens_at": time.Now().Add(15 * 24 * time.Hour).UTC().Format(time.RFC3339),
			"due_at": time.Now().Add(14 * 24 * time.Hour).UTC().Format(time.RFC3339)},
	} {
		if code, out := fw.schedule(attempt, body); code != http.StatusBadRequest {
			t.Errorf("a follow-up with %s = %d %v", name, code, out)
		}
	}
	if code, body := fw.staff(fw.outsider, http.MethodPost, fmt.Sprintf("attempts/%d/follow-ups/", attempt), map[string]any{"activity_id": fw.task}); code != http.StatusNotFound {
		t.Errorf("another school's teacher scheduling a follow-up = %d %v", code, body)
	}

	// The teacher is offered the tasks that fit: the follow-up task, never a class activity or the work itself.
	if code, tasks := fw.staff(fw.teacher2, http.MethodGet, fmt.Sprintf("attempts/%d/follow-ups/tasks/", attempt), nil); code != http.StatusOK ||
		len(list(tasks["results"])) != 1 || num(list(tasks["results"])[0]["id"]) != fw.task {
		t.Errorf("the tasks offered = %d %v", code, tasks)
	}
	if code, body := fw.staff(fw.outsider, http.MethodGet, fmt.Sprintf("attempts/%d/follow-ups/tasks/", attempt), nil); code != http.StatusNotFound {
		t.Errorf("another school's teacher reading the tasks = %d %v", code, body)
	}

	// Scheduled with Maple's window: it opens 14 days after the hand-in and is due 7 days later.
	code, read := fw.schedule(attempt, map[string]any{"activity_id": fw.task})
	if code != http.StatusCreated {
		t.Fatalf("schedule = %d %v", code, read)
	}
	ups := list(read["follow_ups"])
	if len(ups) != 1 {
		t.Fatalf("the work's follow-ups = %v", ups)
	}
	up := ups[0]
	id := num(up["id"])
	opens, _ := time.Parse(time.RFC3339, fmt.Sprint(up["opens_at"]))
	due, _ := time.Parse(time.RFC3339, fmt.Sprint(up["due_at"]))
	if up["status"] != "scheduled" || up["purpose"] != "transfer" || num(up["activity"].(map[string]any)["id"]) != fw.task ||
		up["activity"].(map[string]any)["title"] != "Sharing the bean harvest" || up["result"] != nil || up["completed_at"] != nil {
		t.Errorf("the scheduled follow-up = %v", up)
	}
	if d := time.Until(opens); d < 13*24*time.Hour || d > 14*24*time.Hour+time.Minute || due.Sub(opens) != 7*24*time.Hour {
		t.Errorf("the window = %v to %v, want 14 days after the hand-in for 7 days", opens, due)
	}
	if code, body := fw.schedule(attempt, map[string]any{"activity_id": fw.task}); code != http.StatusBadRequest {
		t.Errorf("a second follow-up of the same purpose = %d %v", code, body)
	}

	// Until it opens the learner is told nothing.
	if got := fw.listed(t, fw.learner); len(got) != 0 {
		t.Errorf("before it opens the learner's follow-ups = %v", got)
	}
	if code, body := fw.as(fw.learner, http.MethodGet, task, nil); code != http.StatusNotFound {
		t.Errorf("opening the task before its window = %d %v", code, body)
	}

	// It opens: the learner finds it, with no prompts and none of the teacher's notes; the class's list is as it was.
	fw.window(id, "-1 hour", "6 days")
	got := fw.listed(t, fw.learner)
	if len(got) != 1 || got[0]["status"] != "open" || num(got[0]["activity"].(map[string]any)["id"]) != fw.task ||
		num(got[0]["source"].(map[string]any)["id"]) != fw.source || got[0]["source"].(map[string]any)["title"] != "Sharing water fairly" {
		t.Fatalf("the open follow-up as the learner reads it = %v", got)
	}
	if _, has := got[0]["cancel_reason"]; has {
		t.Errorf("the learner's follow-up carries staff fields: %v", got[0])
	}
	code, view := fw.as(fw.learner, http.MethodGet, task, nil)
	if code != http.StatusOK || view["activity"].(map[string]any)["teacher_notes"] != "" {
		t.Fatalf("opening the task in its window = %d %v", code, view)
	}
	if g, _ := view["guidance"].(map[string]any); g == nil || g["mode"] != "exam" {
		t.Errorf("the task's support = %v, want exam conditions", view["guidance"])
	}
	if got := fw.subjectActivities(); len(got) != 2 {
		t.Errorf("the subject's activities once a follow-up is open = %d, want the two class activities", len(got))
	}
	if other := fw.classmate(t); true {
		if code, body := fw.as(other, http.MethodGet, task, nil); code != http.StatusNotFound {
			t.Errorf("a classmate opening another learner's follow-up task = %d %v", code, body)
		}
	}

	// While the learner is doing it their first work is put away; it comes back when they hand the task in.
	source := fmt.Sprintf("activities/%d/", fw.source)
	if code, body := fw.as(fw.learner, http.MethodPut, task+"attempt/", map[string]any{"plan": "Count the plots."}); code != http.StatusOK {
		t.Fatalf("starting the task = %d %v", code, body)
	}
	if code, body := fw.as(fw.learner, http.MethodGet, source, nil); code != http.StatusConflict || body["code"] != "follow_up_in_progress" {
		t.Errorf("reading the first work during the follow-up = %d %v", code, body)
	}
	work := fw.does(t, fw.learner, fw.task)
	if code, body := fw.as(fw.learner, http.MethodGet, source, nil); code != http.StatusOK {
		t.Errorf("reading the first work after the follow-up = %d %v", code, body)
	}
	if got := fw.listed(t, fw.learner); len(got) != 1 || got[0]["status"] != "completed" || got[0]["completed_at"] == nil {
		t.Errorf("the follow-up once handed in = %v", got)
	}

	// The teacher reads it from both sides, and its result apart from the first work's assessment.
	if ups := fw.followUps(t, attempt); len(ups) != 1 || ups[0]["status"] != "completed" || num(ups[0]["attempt_id"]) != work || ups[0]["result"] != nil {
		t.Errorf("the teacher's read of the follow-up = %v", ups)
	}
	_, theirs := fw.staff(fw.teacher2, http.MethodGet, fmt.Sprintf("attempts/%d/", work), nil)
	if of, _ := theirs["follow_up_of"].(map[string]any); of == nil || num(of["id"]) != id || num(of["source_attempt_id"]) != attempt || of["purpose"] != "transfer" {
		t.Errorf("the follow-up work says what it follows: %v", theirs["follow_up_of"])
	}
	_, first := fw.staff(fw.teacher2, http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil)
	if first["follow_up_of"] != nil {
		t.Errorf("the first work follows nothing: %v", first["follow_up_of"])
	}
	fw.assess(t, work, fw.taskCrit, "demonstrating")
	ups = fw.followUps(t, attempt)
	result, _ := ups[0]["result"].(map[string]any)
	levels := list(result["outcomes"])
	if len(levels) != 1 || num(levels[0]["competency_id"]) != fw.outcomes[0] || levels[0]["level"] != "demonstrating" || levels[0]["first_level"] != "developing" {
		t.Errorf("the follow-up's result = %v, want the outcome demonstrating beside developing the first time", ups[0]["result"])
	}
	if got := fw.listed(t, fw.learner); len(got) != 1 || got[0]["result"] == nil {
		t.Errorf("the learner reads their follow-up's result: %v", got)
	}
	if n := fw.scalar(`SELECT count(*) FROM competency_evidence WHERE learner_id = $1 AND competency_id = $2 AND superseded_at IS NULL`, fw.learner, fw.outcomes[0]); n != 2 {
		t.Errorf("evidence on the outcome = %d, want the first work's and the follow-up's", n)
	}
	// The class's activities in the learner's progress are the two class activities; the task is not one of them.
	_, page := fw.progress(fw.learner)
	if a := measure(subjectNamed(page, fmt.Sprintf("class-%d", fw.class)), "activities"); num(a["of"]) != 2 || num(a["done"]) != 1 {
		t.Errorf("activities in the learner's progress = %v, want 1 of 2", a)
	}
	// The tasks the teacher is offered for other work of the learner's no longer include one they have met.
	code, tasks := fw.staff(fw.teacher2, http.MethodGet, fmt.Sprintf("attempts/%d/follow-ups/tasks/", attempt), nil)
	if code != http.StatusOK || len(list(tasks["results"])) != 0 {
		t.Errorf("tasks offered once the learner has met the only one = %d %v", code, tasks)
	}
}

// A follow-up a teacher cancels is gone from the learner and another may be scheduled; one whose window passes
// unanswered is missed, and handing it in afterwards is a late completion. Each is recorded as what it was.
func TestACancelledMissedOrLateFollowUpIsRecordedAsWhatItWas(t *testing.T) {
	fw := newFollowUpWorld(t)
	task := fmt.Sprintf("activities/%d/", fw.task)
	attempt := fw.does(t, fw.learner, fw.source)
	fw.assess(t, attempt, fw.criteria, "developing")

	_, read := fw.schedule(attempt, map[string]any{"activity_id": fw.task})
	first := num(list(read["follow_ups"])[0]["id"])
	fw.window(first, "-1 hour", "6 days")
	cancel := func(user, id int64, body any) (int, map[string]any) {
		return fw.staff(user, http.MethodPost, fmt.Sprintf("follow-ups/%d/cancel/", id), body)
	}
	// A task a learner is waiting to do cannot be archived from under them.
	if code, body := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("%d/archive/", fw.task), nil); code != http.StatusBadRequest {
		t.Errorf("archiving a task with a follow-up scheduled = %d %v", code, body)
	}
	if code, body := cancel(fw.teacher2, first, map[string]any{"reason": "  "}); code != http.StatusBadRequest {
		t.Errorf("cancelling without a reason = %d %v", code, body)
	}
	if code, body := cancel(fw.outsider, first, map[string]any{"reason": "Not mine."}); code != http.StatusNotFound {
		t.Errorf("another school's teacher cancelling = %d %v", code, body)
	}
	code, read := cancel(fw.teacher2, first, map[string]any{"reason": "  The class is on a trip that week.  "})
	if ups := list(read["follow_ups"]); code != http.StatusOK || len(ups) != 1 || ups[0]["status"] != "cancelled" || ups[0]["cancel_reason"] != "The class is on a trip that week." {
		t.Fatalf("cancel = %d %v", code, read)
	}
	if got := fw.listed(t, fw.learner); len(got) != 0 {
		t.Errorf("a cancelled follow-up as the learner reads it = %v", got)
	}
	if code, body := fw.as(fw.learner, http.MethodGet, task, nil); code != http.StatusNotFound {
		t.Errorf("opening a cancelled follow-up's task = %d %v", code, body)
	}
	if code, body := cancel(fw.teacher2, first, map[string]any{"reason": "Again."}); code != http.StatusBadRequest {
		t.Errorf("cancelling twice = %d %v", code, body)
	}

	// Another may be scheduled in its place; its window passes and it is missed, then handed in late.
	code, read = fw.schedule(attempt, map[string]any{"activity_id": fw.task})
	if code != http.StatusCreated || len(list(read["follow_ups"])) != 2 {
		t.Fatalf("scheduling after a cancellation = %d %v", code, read)
	}
	second := num(list(read["follow_ups"])[1]["id"])
	fw.window(second, "-10 days", "-3 days")
	if got := fw.listed(t, fw.learner); len(got) != 1 || got[0]["status"] != "missed" {
		t.Errorf("a follow-up past its window = %v", got)
	}
	if ups := fw.followUps(t, attempt); ups[1]["status"] != "missed" || ups[0]["status"] != "cancelled" {
		t.Errorf("the teacher's read past the window = %v", ups)
	}
	// A missed follow-up does not put the first work away.
	if code, body := fw.as(fw.learner, http.MethodPut, task+"attempt/", map[string]any{"plan": "Late."}); code != http.StatusOK {
		t.Fatalf("starting late = %d %v", code, body)
	}
	if code, body := fw.as(fw.learner, http.MethodGet, fmt.Sprintf("activities/%d/", fw.source), nil); code != http.StatusOK {
		t.Errorf("reading the first work with a missed follow-up = %d %v", code, body)
	}
	fw.does(t, fw.learner, fw.task)
	if got := fw.listed(t, fw.learner); len(got) != 1 || got[0]["status"] != "completed_late" || got[0]["completed_at"] == nil {
		t.Errorf("a follow-up handed in after its window = %v", got)
	}
	if code, body := cancel(fw.teacher2, second, map[string]any{"reason": "Too late."}); code != http.StatusBadRequest {
		t.Errorf("cancelling a completed follow-up = %d %v", code, body)
	}
	// Once nobody is waiting to do it the task may be archived.
	if code, body := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("%d/archive/", fw.task), nil); code != http.StatusOK {
		t.Errorf("archiving a task with no follow-up still to be done = %d %v", code, body)
	}
	if n := fw.scalar(`SELECT count(*) FROM activity_follow_ups WHERE learner_id = $1`, fw.learner); n != 2 {
		t.Errorf("follow-ups on record = %d, want the cancelled one and the late one", n)
	}
}
