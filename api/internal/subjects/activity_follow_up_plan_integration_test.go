package subjects

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func day(offset int) string { return testkit.UgandaNow().AddDate(0, 0, offset).Format(time.DateOnly) }

// planBody is a follow-up plan as the marking workspace sends it: the gap in the teacher's words, what to study,
// the days, how the teacher will know it worked, and the words for the learner and the parent.
func planBody(resources ...string) map[string]any {
	return map[string]any{
		"subtopic": "Sharing by size", "difficulty": "Shares by head, not by size", "intervention": "Targeted revision and independent practice",
		"kinds": []string{"book", "independent_reassessment"}, "priority": "normal", "compulsory": true, "resources": resources,
		"starts_on": day(1), "due_on": day(3), "reassess_on": day(4), "retention_on": day(18),
		"success_criteria": []string{"Shares by size without help."},
		"learner_message":  "Read the pages, then solve a new problem on your own.", "parent_guidance": "Ask how the shares were worked out.",
		"notices": []string{"notify_learner", "learning_plan"},
	}
}

func (fw followUpWorld) plan(user int64, method string, attempt int64, rest string, body any) (int, map[string]any) {
	return fw.staff(user, method, fmt.Sprintf("attempts/%d/follow-up-plan/%s", attempt, rest), body)
}

// From assessed work a teacher plans a follow-up (Edwin's marking workspace of 24 December 2026, section 10): the
// server names the learning gap from the assessment and offers what fits it, the plan is kept as a draft, and
// scheduling it sets each resource in the learner's study plan and the unseen task as the independent follow-up.
// Nothing is stored twice: the study is a study recommendation and the task an activity follow-up, grouped by the
// plan. A plan cancelled keeps what was done and is never counted against the learner.
func TestATeacherPlansAFollowUpFromTheLearningGap(t *testing.T) {
	fw := newFollowUpWorld(t)
	attempt := fw.does(t, fw.learner, fw.source)
	// The learner's own class teacher, who may assess work in the school and sets study for their class.
	planner := fw.w.Person("teacher", "class_teacher", fw.school)
	fw.w.Enrol(fw.w.Class(fw.school, planner), fw.learner)
	book := fw.item("Sharing by ratio", "textbook", "global", "published", fw.maths, fw.level, fw.topics[0], nil)
	fw.item("Fractions: teacher's guide", "teacher_guide", "global", "published", fw.maths, fw.level, fw.topics[0], nil)
	fw.item("A draft on fractions", "textbook", "global", "draft", fw.maths, fw.level, fw.topics[0], nil)
	t.Cleanup(func() {
		fw.exec(`DELETE FROM resources_contentassignment WHERE content_item_id = $1::uuid`, book)
		fw.exec(`DELETE FROM study_recommendations WHERE author_id = $1`, planner)
	})

	if code, _ := fw.plan(planner, http.MethodGet, attempt, "", nil); code != http.StatusBadRequest {
		t.Errorf("a plan for work not yet assessed = %d, want 400", code)
	}
	fw.assess(t, attempt, fw.criteria, "developing")

	code, view := fw.plan(planner, http.MethodGet, attempt, "", nil)
	if code != http.StatusOK {
		t.Fatalf("read the plan = %d %v", code, view)
	}
	gap := view["gap"].(map[string]any)
	if outcome, _ := gap["outcome"].(map[string]any); outcome == nil || outcome["level"] != "developing" || num(outcome["competency_id"]) != fw.outcomes[0] {
		t.Errorf("the gap names the outcome assessed lowest with its level: %v", gap)
	}
	if view["plan"] != nil {
		t.Errorf("no plan before one is saved: %v", view["plan"])
	}
	offered := map[string]map[string]any{}
	for _, c := range list(view["candidates"]) {
		offered[c["ref"].(string)] = c
	}
	bookRef, taskRef := "item:"+book, fmt.Sprintf("task:%d", fw.task)
	if len(offered) != 2 || offered[bookRef]["kind"] != "book" || offered[taskRef]["kind"] != "task" {
		t.Fatalf("offered: the book on the topic and the unseen task, no guide and no draft: %v", view["candidates"])
	}
	// A resource says the minutes it will be set for: its own length, or Maple's usual quarter of an hour.
	if num(offered[bookRef]["minutes"]) != 15 {
		t.Errorf("the book's minutes = %v, want 15", offered[bookRef]["minutes"])
	}
	if code, _ := fw.plan(fw.outsider, http.MethodGet, attempt, "", nil); code != http.StatusNotFound {
		t.Errorf("another school's teacher reads the plan = %d, want 404", code)
	}
	if code, _ := fw.plan(fw.learner, http.MethodGet, attempt, "", nil); code != http.StatusNotFound {
		t.Errorf("the learner reads the teacher's plan = %d, want 404", code)
	}

	// A draft keeps what the teacher chose and gives the learner nothing.
	code, view = fw.plan(planner, http.MethodPut, attempt, "", planBody(bookRef, taskRef))
	if code != http.StatusOK {
		t.Fatalf("save a draft = %d %v", code, view)
	}
	draft := view["plan"].(map[string]any)
	if draft["status"] != "draft" || len(list(draft["items"])) != 0 || draft["difficulty"] != "Shares by head, not by size" {
		t.Errorf("a draft with the teacher's words and nothing set: %v", draft)
	}
	if n := fw.scalar(`SELECT count(*) FROM study_recommendations WHERE author_id = $1`, planner); n != 0 {
		t.Errorf("a draft sets %d recommendations, want none", n)
	}
	if code, _ := fw.staff(planner, http.MethodPost, fmt.Sprintf("follow-up-plans/%d/cancel/", num(draft["id"])), map[string]any{"reason": "Not needed"}); code != http.StatusBadRequest {
		t.Errorf("cancel a draft, which set nothing = %d, want 400", code)
	}

	// What cannot be scheduled says why.
	for name, change := range map[string]func(map[string]any){
		"a resource nobody offered":          func(b map[string]any) { b["resources"] = []string{"item:00000000-0000-0000-0000-000000000000"} },
		"no resource":                        func(b map[string]any) { b["resources"] = []string{} },
		"a deadline before the start":        func(b map[string]any) { b["due_on"] = day(0) },
		"a reassessment before the deadline": func(b map[string]any) { b["reassess_on"] = day(2) },
		"a task with no day for it":          func(b map[string]any) { b["reassess_on"] = nil },
		"no success criteria":                func(b map[string]any) { b["success_criteria"] = []string{} },
		"a priority nobody offers":           func(b map[string]any) { b["priority"] = "urgent" },
	} {
		body := planBody(bookRef, taskRef)
		change(body)
		if code, out := fw.plan(planner, http.MethodPost, attempt, "schedule/", body); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v, want 400", name, code, out)
		}
	}
	// The class's own teacher sets study; a colleague who may assess the work is told so.
	if code, out := fw.plan(fw.teacher2, http.MethodPost, attempt, "schedule/", planBody(bookRef, taskRef)); code != http.StatusBadRequest {
		t.Errorf("a colleague who does not teach the class schedules study = %d %v, want 400", code, out)
	}

	code, work := fw.plan(planner, http.MethodPost, attempt, "schedule/", planBody(bookRef, taskRef))
	if code != http.StatusCreated {
		t.Fatalf("schedule = %d %v", code, work)
	}
	if _, text := work["plan"].(string); !text {
		t.Errorf("the learner's own plan for the work is still sent as words: %v", work["plan"])
	}
	plan := work["follow_up_plan"].(map[string]any)
	items := map[string]map[string]any{}
	for _, it := range list(plan["items"]) {
		items[it["ref"].(string)] = it
	}
	if plan["status"] != "scheduled" || len(items) != 3 {
		t.Fatalf("a scheduled plan with the book, the task and the retention review: %v", plan)
	}
	if it := items[bookRef]; it["status"] != "scheduled" || it["on"] != day(3) || it["title"] != "Sharing by ratio" {
		t.Errorf("the book, due on the deadline: %v", it)
	}
	if it := items[taskRef]; it["status"] != "scheduled" || it["on"] != day(4) || it["kind"] != "task" {
		t.Errorf("the task, on the reassessment day: %v", it)
	}
	if it := items["retention"]; it["status"] != "upcoming" || it["on"] != day(18) {
		t.Errorf("the retention review, upcoming: %v", it)
	}
	if ups := list(work["follow_ups"]); len(ups) != 1 || num(ups[0]["activity"].(map[string]any)["id"]) != fw.task || ups[0]["planned"] != true {
		t.Errorf("the task is the work's independent follow-up, set by the plan: %v", work["follow_ups"])
	}
	// The study is in the learner's plan, required, with the teacher's words; the task stays unseen until it opens.
	var skill, note string
	var required bool
	if err := fw.w.Pool.QueryRow(t.Context(), `SELECT r.skill, r.teacher_note, r.required FROM study_recommendations r
		JOIN study_recommendation_recipients rr ON rr.recommendation_id = r.id
		WHERE rr.learner_id = $1 AND r.content_item_id = $2::uuid AND r.status = 'active' AND r.follow_up_plan_id = $3`,
		fw.learner, book, num(plan["id"])).Scan(&skill, &note, &required); err != nil || skill != "Sharing by size" || !required || note == "" {
		t.Errorf("the book in the learner's study plan: %q %q %v %v", skill, note, required, err)
	}
	if got := fw.listed(t, fw.learner); len(got) != 0 {
		t.Errorf("the learner is shown the task before it opens: %v", got)
	}
	if code, out := fw.plan(planner, http.MethodPost, attempt, "schedule/", planBody(bookRef)); code != http.StatusBadRequest {
		t.Errorf("a second plan while one stands = %d %v, want 400", code, out)
	}

	// The book moves to another day; the plan is then cancelled with a reason, and nothing of it is left to do.
	planPath := fmt.Sprintf("follow-up-plans/%d/", num(plan["id"]))
	if code, out := fw.staff(planner, http.MethodPost, planPath+"reschedule/", map[string]any{"ref": bookRef, "on": day(5)}); code != http.StatusOK ||
		list(out["follow_up_plan"].(map[string]any)["items"])[0]["on"] != day(5) {
		t.Errorf("move the book to another day = %d %v", code, out)
	}
	if code, _ := fw.staff(planner, http.MethodPost, planPath+"cancel/", map[string]any{"reason": " "}); code != http.StatusBadRequest {
		t.Errorf("cancel with no reason = %d, want 400", code)
	}
	if code, _ := fw.staff(fw.outsider, http.MethodPost, planPath+"cancel/", map[string]any{"reason": "Not mine"}); code != http.StatusNotFound {
		t.Errorf("another school's teacher cancels = %d, want 404", code)
	}
	code, work = fw.staff(planner, http.MethodPost, planPath+"cancel/", map[string]any{"reason": "Competency already demonstrated"})
	if code != http.StatusOK {
		t.Fatalf("cancel the plan = %d %v", code, work)
	}
	plan = work["follow_up_plan"].(map[string]any)
	if plan["status"] != "cancelled" || plan["cancel_reason"] != "Competency already demonstrated" {
		t.Errorf("the cancelled plan is kept with its reason: %v", plan)
	}
	for _, it := range list(plan["items"]) {
		if it["status"] != "cancelled" {
			t.Errorf("an item left to do after the plan is cancelled: %v", it)
		}
	}
	if ups := list(work["follow_ups"]); len(ups) != 1 || ups[0]["status"] != "cancelled" {
		t.Errorf("the task's follow-up is cancelled with the plan and kept: %v", work["follow_ups"])
	}
	if n := fw.scalar(`SELECT count(*) FROM study_recommendations WHERE status = 'active' AND author_id = $1`, planner); n != 0 {
		t.Errorf("%d recommendations still stand after the plan is cancelled", n)
	}
	// The work's history tells it all from the records, in order.
	var kinds []string
	for _, e := range list(work["history"]) {
		kinds = append(kinds, e["kind"].(string))
	}
	if want := []string{"submitted", "assessed", "plan_scheduled", "plan_cancelled"}; !slices.Equal(kinds, want) {
		t.Errorf("history = %v, want %v", kinds, want)
	}
	// Another plan may then be made.
	if code, out := fw.plan(planner, http.MethodPost, attempt, "schedule/", planBody(taskRef)); code != http.StatusCreated {
		t.Errorf("a new plan after the first is cancelled = %d %v", code, out)
	}
}

// The whole round (audit F-20): the work shows a gap, the plan sets study for that outcome, the unseen task done alone
// shows whether it helped, and a mark put right afterwards is carried through.
func TestThePlansStudyIsSettledByTheUnseenTask(t *testing.T) {
	fw := newFollowUpWorld(t)
	attempt := fw.does(t, fw.learner, fw.source)
	planner := fw.w.Person("teacher", "class_teacher", fw.school)
	fw.w.Enrol(fw.w.Class(fw.school, planner), fw.learner)
	book := fw.item("Sharing by ratio", "textbook", "global", "published", fw.maths, fw.level, fw.topics[0], nil)
	t.Cleanup(func() {
		fw.exec(`DELETE FROM resources_contentassignment WHERE content_item_id = $1::uuid`, book)
		fw.exec(`DELETE FROM study_recommendations WHERE author_id = $1`, planner)
	})
	fw.assess(t, attempt, fw.criteria, "developing")
	code, work := fw.plan(planner, http.MethodPost, attempt, "schedule/", planBody("item:"+book, fmt.Sprintf("task:%d", fw.task)))
	if code != http.StatusCreated {
		t.Fatalf("schedule = %d %v", code, work)
	}
	plan := num(work["follow_up_plan"].(map[string]any)["id"])
	stands := func() string {
		t.Helper()
		return fw.scalarText(`SELECT concat_ws(' ', rr.state, rr.before_level, NULLIF(rr.result, ''), b.title, '>', c.title)
			FROM study_recommendation_recipients rr JOIN study_recommendations r ON r.id = rr.recommendation_id
			LEFT JOIN competency_evidence_work b ON b.id = rr.evidence_id LEFT JOIN competency_evidence_work c ON c.id = rr.result_id
			WHERE r.follow_up_plan_id = $1`, plan)
	}
	if got := stands(); got != "assigned developing Sharing water fairly >" {
		t.Fatalf("the study answers the work it follows: %q", got)
	}
	fw.window(num(list(work["follow_ups"])[0]["id"]), "-1 hour", "2 days")
	again := fw.does(t, fw.learner, fw.task)
	fw.assess(t, again, fw.taskCrit, "demonstrating")
	if got := stands(); got != "reassessed developing improved Sharing water fairly > Sharing the bean harvest" {
		t.Errorf("after the unseen task: %q", got)
	}
	// The task's result says nothing of a book never opened, so the book is not called completed (acceptance audit A42).
	study := func() any {
		t.Helper()
		_, view := fw.plan(planner, http.MethodGet, attempt, "", nil)
		for _, it := range list(view["plan"].(map[string]any)["items"]) {
			if it["ref"] == "item:"+book {
				return it["status"]
			}
		}
		return nil
	}
	if got := study(); got != "scheduled" {
		t.Errorf("the book nobody opened = %v", got)
	}
	results := []map[string]any{{"criterion_id": fw.taskCrit[0], "level": "developing"}, {"criterion_id": fw.taskCrit[1], "level": "developing"}}
	if code, out := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/correction/", again),
		map[string]any{"feedback": "Read again.", "criteria": results, "reason": "The second share was wrong."}); code != http.StatusCreated {
		t.Fatalf("correct = %d %v", code, out)
	}
	if got := stands(); got != "reassessed developing unchanged Sharing water fairly > Sharing the bean harvest" {
		t.Errorf("after the task's mark was put right: %q", got)
	}
}

// A learner may be in several squads of a class. The plan for a gap offers the squad that studies the work's topic, and
// one whose teacher named no topic; a squad on another topic does not work on the gap.
func TestAPlanOffersTheSquadThatStudiesTheWorksTopic(t *testing.T) {
	fw := newFollowUpWorld(t)
	attempt := fw.does(t, fw.learner, fw.source)
	fw.assess(t, attempt, fw.criteria, "developing")
	for name, topic := range map[string]any{"On the topic": fw.topics[0], "On another topic": fw.topics[1], "On the subject": nil} {
		squad := fw.scalar(`INSERT INTO study_squads (slug, name, class_id, topic_id) VALUES (replace(lower($3), ' ', '-') || $1::bigint, $3, $1, $2) RETURNING id`, fw.class, topic, name)
		t.Cleanup(func() { fw.exec(`DELETE FROM study_squads WHERE id = $1`, squad) })
		fw.exec(`INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name) VALUES ($1, $2, 'u' || $2::bigint, 'Amina N.')`, squad, fw.learner)
	}

	_, view := fw.plan(fw.teacher2, http.MethodGet, attempt, "", nil)
	var offered []string
	for _, c := range list(view["candidates"]) {
		if c["kind"] == "squad" {
			offered = append(offered, c["title"].(string))
		}
	}
	if !slices.Equal(offered, []string{"On the subject", "On the topic"}) {
		t.Errorf("squads offered = %v, want the one on the topic and the one with no topic", offered)
	}
}

// One item of a plan is cancelled on its own, with a reason, and the rest stands; an item still to be done moves to
// another day, and a cancelled one does not.
func TestOneItemOfAPlanIsCancelledAndTheRestStands(t *testing.T) {
	fw := newFollowUpWorld(t)
	attempt := fw.does(t, fw.learner, fw.source)
	planner := fw.w.Person("teacher", "class_teacher", fw.school)
	fw.w.Enrol(fw.w.Class(fw.school, planner), fw.learner)
	book := fw.item("Sharing by ratio", "textbook", "global", "published", fw.maths, fw.level, fw.topics[0], nil)
	t.Cleanup(func() {
		fw.exec(`DELETE FROM resources_contentassignment WHERE content_item_id = $1::uuid`, book)
		fw.exec(`DELETE FROM study_recommendations WHERE author_id = $1`, planner)
	})
	fw.assess(t, attempt, fw.criteria, "developing")
	bookRef, taskRef := "item:"+book, fmt.Sprintf("task:%d", fw.task)
	code, work := fw.plan(planner, http.MethodPost, attempt, "schedule/", planBody(bookRef, taskRef))
	if code != http.StatusCreated {
		t.Fatalf("schedule = %d %v", code, work)
	}
	planPath := fmt.Sprintf("follow-up-plans/%d/", num(work["follow_up_plan"].(map[string]any)["id"]))

	if code, _ := fw.staff(planner, http.MethodPost, planPath+"cancel/", map[string]any{"ref": "item:00000000-0000-4000-8000-000000000000", "reason": "Wrong one"}); code != http.StatusBadRequest {
		t.Errorf("cancel something the plan does not have = %d, want 400", code)
	}
	code, work = fw.staff(planner, http.MethodPost, planPath+"cancel/", map[string]any{"ref": bookRef, "reason": "Incorrect resource assigned"})
	if code != http.StatusOK {
		t.Fatalf("cancel the book = %d %v", code, work)
	}
	plan := work["follow_up_plan"].(map[string]any)
	status := map[string]any{}
	for _, it := range list(plan["items"]) {
		status[it["ref"].(string)] = it["status"]
	}
	if plan["status"] != "scheduled" || status[bookRef] != "cancelled" || status[taskRef] != "scheduled" || status["retention"] != "upcoming" {
		t.Errorf("the book cancelled and the rest standing: %v %v", plan["status"], status)
	}
	if code, _ := fw.staff(planner, http.MethodPost, planPath+"cancel/", map[string]any{"ref": bookRef, "reason": "Again"}); code != http.StatusBadRequest {
		t.Errorf("cancel the book twice = %d, want 400", code)
	}
	if code, _ := fw.staff(planner, http.MethodPost, planPath+"reschedule/", map[string]any{"ref": bookRef, "on": day(6)}); code != http.StatusBadRequest {
		t.Errorf("move a cancelled item = %d, want 400", code)
	}
	// The task moves to another day and keeps its window.
	code, work = fw.staff(planner, http.MethodPost, planPath+"reschedule/", map[string]any{"ref": taskRef, "on": day(6)})
	if code != http.StatusOK {
		t.Fatalf("move the task = %d %v", code, work)
	}
	for _, it := range list(work["follow_up_plan"].(map[string]any)["items"]) {
		if it["ref"] == taskRef && it["on"] != day(6) {
			t.Errorf("the task on its new day: %v", it)
		}
	}
	if code, _ := fw.staff(planner, http.MethodPost, planPath+"reschedule/", map[string]any{"ref": taskRef, "on": day(-1)}); code != http.StatusBadRequest {
		t.Errorf("move the task to a day that has passed = %d, want 400", code)
	}
	var kinds []string
	for _, e := range list(work["history"]) {
		kinds = append(kinds, e["kind"].(string))
	}
	if want := []string{"submitted", "assessed", "plan_scheduled", "study_cancelled"}; !slices.Equal(kinds, want) {
		t.Errorf("history = %v, want %v", kinds, want)
	}
}

// A follow-up scheduled on its own moves to another day too: it keeps its window and the week it waits after the
// hand-in, and one that is cancelled does not move.
func TestAFollowUpScheduledOnItsOwnMovesToAnotherDay(t *testing.T) {
	fw := newFollowUpWorld(t)
	attempt := fw.does(t, fw.learner, fw.source)
	fw.assess(t, attempt, fw.criteria, "developing")
	if code, out := fw.schedule(attempt, map[string]any{"activity_id": fw.task}); code != http.StatusCreated {
		t.Fatalf("schedule = %d %v", code, out)
	}
	id := num(fw.followUps(t, attempt)[0]["id"])
	move := func(user int64, on string) (int, map[string]any) {
		return fw.staff(user, http.MethodPost, fmt.Sprintf("follow-ups/%d/reschedule/", id), map[string]any{"on": on})
	}
	code, work := move(fw.teacher2, day(10))
	if code != http.StatusOK {
		t.Fatalf("move = %d %v", code, work)
	}
	moved := list(work["follow_ups"])[0]
	if moved["planned"] != false {
		t.Errorf("a follow-up scheduled on its own says no plan set it: %v", moved["planned"])
	}
	opens, _ := time.Parse(time.RFC3339, moved["opens_at"].(string))
	due, _ := time.Parse(time.RFC3339, moved["due_at"].(string))
	if got := opens.In(time.FixedZone("EAT", 3*60*60)).Format(time.DateOnly); got != day(10) || due.Sub(opens) != 7*24*time.Hour {
		t.Errorf("opens on %s for %s, want %s for seven days", got, due.Sub(opens), day(10))
	}
	for name, on := range map[string]string{"under a week after the hand-in": day(3), "a day that has passed": day(-1), "no day": "soon", "months away": day(90)} {
		if code, _ := move(fw.teacher2, on); code != http.StatusBadRequest {
			t.Errorf("%s = %d, want 400", name, code)
		}
	}
	if code, _ := move(fw.outsider, day(12)); code != http.StatusNotFound {
		t.Errorf("another school's teacher moves it = %d, want 404", code)
	}
	if code, _ := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("follow-ups/%d/cancel/", id), map[string]any{"reason": "Teacher decision"}); code != http.StatusOK {
		t.Fatalf("cancel = %d", code)
	}
	if code, _ := move(fw.teacher2, day(12)); code != http.StatusBadRequest {
		t.Errorf("move a cancelled follow-up = %d, want 400", code)
	}
}

// A plan with nothing left to be done does not stop the teacher planning again: once every item is done or
// cancelled, the next plan takes its place and the first is kept as finished. While anything is still to be done,
// one plan stands.
func TestAPlanWithNothingLeftToDoGivesWayToTheNext(t *testing.T) {
	fw := newFollowUpWorld(t)
	r := chi.NewRouter()
	NewHandler(fw.w.Pool, library.NewPostgresStore(fw.w.Pool), fw.w.Auth.RequireUser).Mount(r)
	studyrecs.NewHandler(fw.w.Pool, fw.w.Auth.RequireUser, nil).Mount(r)
	fw.w.Router = r
	attempt := fw.does(t, fw.learner, fw.source)
	planner := fw.w.Person("teacher", "class_teacher", fw.school)
	fw.w.Enrol(fw.w.Class(fw.school, planner), fw.learner)
	book := fw.item("Sharing by ratio", "textbook", "global", "published", fw.maths, fw.level, fw.topics[0], nil)
	another := fw.item("Ratio in the kitchen", "textbook", "global", "published", fw.maths, fw.level, fw.topics[0], nil)
	t.Cleanup(func() {
		fw.exec(`DELETE FROM resources_contentassignment WHERE content_item_id IN ($1::uuid, $2::uuid)`, book, another)
		fw.exec(`DELETE FROM study_recommendations WHERE author_id = $1`, planner)
	})
	fw.assess(t, attempt, fw.criteria, "developing")
	bookRef := "item:" + book
	body := planBody(bookRef)
	body["reassess_on"] = nil
	code, work := fw.plan(planner, http.MethodPost, attempt, "schedule/", body)
	if code != http.StatusCreated {
		t.Fatalf("schedule = %d %v", code, work)
	}
	first := num(work["follow_up_plan"].(map[string]any)["id"])
	if code, out := fw.plan(planner, http.MethodPost, attempt, "schedule/", body); code != http.StatusBadRequest {
		t.Fatalf("a second plan while the book is still to be read = %d %v, want 400", code, out)
	}
	if code, out := fw.staff(planner, http.MethodPost, fmt.Sprintf("follow-up-plans/%d/cancel/", first), map[string]any{"ref": bookRef, "reason": "Incorrect resource assigned"}); code != http.StatusOK {
		t.Fatalf("cancel the book = %d %v", code, out)
	}

	code, work = fw.plan(planner, http.MethodPost, attempt, "schedule/", body)
	if code != http.StatusCreated {
		t.Fatalf("plan again once nothing is left to do = %d %v", code, work)
	}
	next := work["follow_up_plan"].(map[string]any)
	items := list(next["items"])
	if num(next["id"]) == first || next["status"] != "scheduled" || len(items) == 0 || items[0]["status"] != "scheduled" {
		t.Errorf("the work's plan is the new one, with its book to read: %v", next)
	}
	if got := fw.scalarText(`SELECT status FROM activity_follow_up_plans WHERE id = $1`, first); got != "finished" {
		t.Errorf("the first plan is kept as %q, want finished", got)
	}
	if code, _ := fw.staff(planner, http.MethodPost, fmt.Sprintf("follow-up-plans/%d/cancel/", first), map[string]any{"reason": "Teacher decision"}); code != http.StatusBadRequest {
		t.Errorf("cancel a finished plan = %d, want 400", code)
	}

	// The learner says they have read the book: it is completed, as nothing of it is handed in for marking, and the
	// plan gives way in its turn.
	rec := fw.scalar(`SELECT id FROM study_recommendations WHERE follow_up_plan_id = $1 AND status = 'active'`, num(next["id"]))
	if code, out := fw.w.Call(fw.learner, http.MethodPost, fmt.Sprintf("/api/v1/learner/study-recommendations/%d/events/", rec),
		map[string]any{"event_id": "read-it", "kind": "finished", "note": ""}); code != http.StatusCreated {
		t.Fatalf("the learner finishes the book = %d %v", code, out)
	}
	_, view := fw.plan(planner, http.MethodGet, attempt, "", nil)
	if read := list(view["plan"].(map[string]any)["items"]); read[0]["status"] != "completed" {
		t.Errorf("the book the learner finished stands %v, want completed", read[0]["status"])
	}
	body["resources"] = []string{"item:" + another}
	if code, out := fw.plan(planner, http.MethodPost, attempt, "schedule/", body); code != http.StatusCreated {
		t.Errorf("plan again once the learner has done everything = %d %v, want 201", code, out)
	}
}
