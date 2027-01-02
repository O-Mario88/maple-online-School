package studyrecs

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	teacherURL = "/api/v1/teacher/study-recommendations/"
	learnerURL = "/api/v1/learner/study-recommendations/"
)

type world struct {
	w                            *testkit.World
	school                       int64
	teacher, other, outsider     int64
	learner, classmate, stranger int64
	parent, otherParent          int64
	item                         string
}

func newWorld(t *testing.T) world {
	w := testkit.New(t)
	r := chi.NewRouter()
	// No analytics service in the tests: the plan falls back to the stable, rule-ordered list.
	NewHandler(w.Pool, w.Auth.RequireUser, NewRanker("")).Mount(r)
	w.Router = r
	s := world{w: w, school: w.School("Study School")}
	s.teacher = w.Person("teacher", "subject_teacher", s.school)
	s.other = w.Person("teacher", "subject_teacher", s.school)
	s.outsider = w.Person("teacher", "subject_teacher", s.school)
	s.learner = w.Person("student", "student", s.school)
	s.classmate = w.Person("student", "student", s.school)
	s.stranger = w.Person("student", "student", s.school)
	s.parent = w.Person("parent", "", 0)
	s.otherParent = w.Person("parent", "", 0)
	w.LinkParent(s.parent, s.learner, "approved")
	w.LinkParent(s.otherParent, s.stranger, "approved")
	class := w.Class(s.school, s.teacher)
	w.Enrol(class, s.learner)
	w.Enrol(class, s.classmate)
	w.Enrol(w.Class(s.school, s.other), s.learner)
	ctx := context.Background()
	if err := w.Pool.QueryRow(ctx, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level,
		visibility_scope, publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id,
		vimeo_upload_status, language, version, is_featured, created_at, updated_at, uploaded_by_id, published_at)
		VALUES (gen_random_uuid(), 'Algebra in Context', '', 'book', 'platform', 'secondary', 'global', 'published', 'approved',
		'', '', '', '', 'none', 'en', 1, false, now(), now(), $1, now()) RETURNING id::text`, s.teacher).Scan(&s.item); err != nil {
		t.Fatalf("library item: %v", err)
	}
	t.Cleanup(func() {
		users := []int64{s.teacher, s.other, s.outsider}
		_, _ = w.Pool.Exec(ctx, `DELETE FROM study_recommendations WHERE author_id = ANY($1)`, users)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM resources_contentassignment WHERE content_item_id = $1::uuid`, s.item)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM resources_contentitem WHERE id = $1::uuid`, s.item)
	})
	return s
}

func (s world) rec(learners []int64, extra map[string]any) map[string]any {
	body := map[string]any{
		"learners": learners, "exam": "UCE", "subject": "Mathematics", "skill": "Equations with brackets",
		"misconception": "Sign error when expanding a minus", "goal": "Solve equations with brackets",
		"criterion": "4 of 6 fresh questions correct", "purpose": "support", "required": true,
		"resource":       map[string]any{"kind": "library_item", "content_item": s.item, "pages": "18-19"},
		"steps":          []string{"Read the two worked examples on page 18", "Cover the answers and solve three new questions"},
		"effort_minutes": 15, "due_on": "2026-12-23", "review_on": "2026-12-30",
		"fallback":      "Printable sheet from the teacher",
		"parent_prompt": "Help set aside 15 quiet minutes and ask why a minus sign changes both terms.",
		"teacher_note":  "Watch the sign of the second term.",
	}
	for k, v := range extra {
		body[k] = v
	}
	return body
}

func (s world) publish(t *testing.T, who int64, key string, body map[string]any) (int, map[string]any) {
	t.Helper()
	return s.w.CallWithHeaders(who, http.MethodPost, teacherURL, body, map[string]string{"Idempotency-Key": key})
}

func num(v any) int64 { f, _ := v.(float64); return int64(f) }

func TestATeacherPreviewsThenPublishesOnlyToLearnersTheyTeach(t *testing.T) {
	s := newWorld(t)
	code, prev := s.w.Call(s.teacher, http.MethodPost, teacherURL+"preview/", s.rec([]int64{s.learner, s.stranger}, nil))
	if code != http.StatusOK {
		t.Fatalf("preview: %d %v", code, prev)
	}
	eligible, excluded := prev["eligible"].([]any), prev["excluded"].([]any)
	if len(eligible) != 1 || num(eligible[0].(map[string]any)["learner"]) != s.learner || len(excluded) != 1 ||
		excluded[0].(map[string]any)["reason"] != notInYourClasses {
		t.Fatalf("only the taught learner is eligible, and the other is explained: %v", prev)
	}
	if code, _ := s.w.Call(s.teacher, http.MethodPost, teacherURL, s.rec([]int64{s.learner}, nil)); code != http.StatusBadRequest {
		t.Errorf("publishing needs an Idempotency-Key: %d", code)
	}
	code, pub := s.publish(t, s.teacher, "pub-1", s.rec([]int64{s.learner, s.stranger}, nil))
	if code != http.StatusCreated || num(pub["recipients"]) != 1 || num(pub["version"]) != 1 {
		t.Fatalf("published to the one taught learner: %d %v", code, pub)
	}
	code, again := s.publish(t, s.teacher, "pub-1", s.rec([]int64{s.learner}, nil))
	if code != http.StatusCreated || num(again["id"]) != num(pub["id"]) {
		t.Errorf("a retried publish is the same recommendation: %d %v", code, again)
	}
	if n := s.w.Notes(s.learner, "study"); n != 1 {
		t.Errorf("the learner is told once: %d", n)
	}
	if n := s.w.Notes(s.stranger, "study"); n != 0 {
		t.Errorf("an excluded learner hears nothing: %d", n)
	}
	var assigned int
	if err := s.w.Pool.QueryRow(context.Background(), `SELECT count(*) FROM resources_contentassignment
		WHERE student_id = $1 AND content_item_id = $2::uuid AND is_active`, s.learner, s.item).Scan(&assigned); err != nil || assigned != 1 {
		t.Errorf("the book is in the learner's library: %d %v", assigned, err)
	}
	if code, _ := s.w.Call(s.learner, http.MethodPost, teacherURL+"preview/", s.rec([]int64{s.learner}, nil)); code != http.StatusForbidden {
		t.Errorf("a learner can't recommend: %d", code)
	}
	bad := s.rec([]int64{s.learner}, map[string]any{"effort_minutes": 0})
	if code, _ := s.publish(t, s.teacher, "pub-bad", bad); code != http.StatusBadRequest {
		t.Errorf("effort must be given: %d", code)
	}
}

func TestTwoTeachersChoosingTheSameBookGiveTheLearnerOneItemAndBothKeepTheirHistory(t *testing.T) {
	s := newWorld(t)
	if code, res := s.publish(t, s.teacher, "a", s.rec([]int64{s.learner}, nil)); code != http.StatusCreated {
		t.Fatalf("first teacher: %d %v", code, res)
	}
	if code, res := s.publish(t, s.other, "b", s.rec([]int64{s.learner}, map[string]any{"teacher_note": "Second teacher's note"})); code != http.StatusCreated {
		t.Fatalf("second teacher: %d %v", code, res)
	}
	code, plan := s.w.Call(s.learner, http.MethodGet, learnerURL, nil)
	if code != http.StatusOK {
		t.Fatalf("plan: %d %v", code, plan)
	}
	next := plan["next_action"].(map[string]any)
	if len(next["teachers"].([]any)) != 2 || len(plan["alternatives"].([]any)) != 0 || next["required"] != true {
		t.Errorf("one coordinated item naming both teachers: %v", plan)
	}
	if res := next["resource"].(map[string]any); res["link"] != "/learn/library/"+s.item+"?page=18" {
		t.Errorf("the learner opens the book at the page set: %v", res["link"])
	}
	if next["resource"].(map[string]any)["pages"] != "18-19" || next["why"] == "" || num(next["effort_minutes"]) != 15 {
		t.Errorf("the exact pages, why it is there and the time: %v", next)
	}
	if plan["ranking"] != "rules-fallback" {
		t.Errorf("without analytics the plan says it is using the fallback order: %v", plan["ranking"])
	}
	for _, teacher := range []int64{s.teacher, s.other} {
		code, mine := s.w.Call(teacher, http.MethodGet, teacherURL, nil)
		if code != http.StatusOK || len(mine["results"].([]any)) != 1 {
			t.Errorf("teacher %d keeps their own recommendation: %d %v", teacher, code, mine)
		}
	}
	if code, other := s.w.Call(s.classmate, http.MethodGet, learnerURL, nil); code != http.StatusOK || other["next_action"] != nil {
		t.Errorf("a classmate sees nothing of it: %d %v", code, other)
	}
}

func TestLearnerFeedbackIsStoredOnceAndBarriersReachTheTeacherPrivately(t *testing.T) {
	s := newWorld(t)
	_, pub := s.publish(t, s.teacher, "fb", s.rec([]int64{s.learner}, nil))
	id := num(pub["id"])
	events := fmt.Sprintf("%s%d/events/", learnerURL, id)
	if code, _ := s.w.Call(s.learner, http.MethodPost, events, map[string]any{"event_id": "e1", "kind": "graded"}); code != http.StatusBadRequest {
		t.Errorf("only the listed feedback is accepted, never a grade: %d", code)
	}
	for i := 0; i < 2; i++ {
		if code, res := s.w.Call(s.learner, http.MethodPost, events, map[string]any{"event_id": "e2", "kind": "ask_teacher", "note": "I don't get page 18"}); code != http.StatusOK && code != http.StatusCreated {
			t.Fatalf("ask the teacher: %d %v", code, res)
		}
	}
	var n int
	if err := s.w.Pool.QueryRow(context.Background(), `SELECT count(*) FROM study_recommendation_events WHERE learner_id = $1`, s.learner).Scan(&n); err != nil || n != 1 {
		t.Errorf("a repeated event is stored once: %d %v", n, err)
	}
	if got := s.w.Notes(s.teacher, "study"); got != 1 {
		t.Errorf("the teacher is told privately, once: %d", got)
	}
	if code, _ := s.w.Call(s.classmate, http.MethodPost, events, map[string]any{"event_id": "x", "kind": "opened"}); code != http.StatusNotFound {
		t.Errorf("another learner can't post on it: %d", code)
	}
	code, out := s.w.Call(s.teacher, http.MethodGet, fmt.Sprintf("%s%d/outcomes/", teacherURL, id), nil)
	if code != http.StatusOK || num(out["counts"].(map[string]any)["blocked"]) != 1 || len(out["barriers"].([]any)) != 1 {
		t.Errorf("the teacher sees the blocked learner and the barrier: %d %v", code, out)
	}
	if code, _ := s.w.Call(s.outsider, http.MethodGet, fmt.Sprintf("%s%d/outcomes/", teacherURL, id), nil); code != http.StatusNotFound {
		t.Errorf("another teacher can't read its outcomes: %d", code)
	}
}

// A barrier holds the study until its teacher answers. The answer reaches only the learners who were waiting for it, and
// what stood in the way stays on record.
func TestTheTeachersAnswerToABarrierLetsTheLearnerGoOn(t *testing.T) {
	s := newWorld(t)
	_, pub := s.publish(t, s.teacher, "answer", s.rec([]int64{s.learner, s.classmate}, nil))
	id := num(pub["id"])
	url := fmt.Sprintf("%s%d/", teacherURL, id)
	if code, out := s.w.Call(s.learner, http.MethodPost, fmt.Sprintf("%s%d/events/", learnerURL, id), map[string]any{"event_id": "b1", "kind": "no_data_or_device"}); code != http.StatusCreated {
		t.Fatalf("the barrier: %d %v", code, out)
	}
	state := func(learner int64) (state, reason string) {
		t.Helper()
		if err := s.w.Pool.QueryRow(context.Background(), `SELECT state, blocked_reason FROM study_recommendation_recipients WHERE recommendation_id = $1 AND learner_id = $2`, id, learner).Scan(&state, &reason); err != nil {
			t.Fatal(err)
		}
		return state, reason
	}
	waiting, mate := s.w.Notes(s.learner, "study"), s.w.Notes(s.classmate, "study")

	if code, out := s.w.Call(s.teacher, http.MethodPatch, url, map[string]any{"version": 1, "due_on": s.rec(nil, nil)["due_on"]}); code != http.StatusOK {
		t.Fatalf("move the day: %d %v", code, out)
	}
	if got, _ := state(s.learner); got != "blocked" {
		t.Errorf("another day is no answer to having no data, yet the study is %q", got)
	}
	if code, out := s.w.Call(s.teacher, http.MethodPatch, url, map[string]any{"version": 2, "fallback": "I have left a printed copy for you in the staff room."}); code != http.StatusOK {
		t.Fatalf("answer: %d %v", code, out)
	}
	if got, reason := state(s.learner); got != "assigned" || reason != "" {
		t.Errorf("the answered study stands %q (%q)", got, reason)
	}
	if got := s.w.Notes(s.learner, "study") - waiting; got != 1 {
		t.Errorf("the learner is told of the answer %d times", got)
	}
	if got := s.w.Notes(s.classmate, "study") - mate; got != 0 {
		t.Errorf("a classmate with no barrier is told %d times", got)
	}
	if _, out := s.w.Call(s.teacher, http.MethodGet, url+"outcomes/", nil); len(out["barriers"].([]any)) != 1 {
		t.Errorf("the barrier stays on record: %v", out["barriers"])
	}
}

func TestAnEditKeepsHistoryAndAWithdrawalLeavesThePlan(t *testing.T) {
	s := newWorld(t)
	_, pub := s.publish(t, s.teacher, "ed", s.rec([]int64{s.learner}, nil))
	url := fmt.Sprintf("%s%d/", teacherURL, num(pub["id"]))
	if code, _ := s.w.Call(s.teacher, http.MethodPatch, url, map[string]any{"version": 5, "effort_minutes": 20}); code != http.StatusConflict {
		t.Errorf("an edit of an old version is refused: %d", code)
	}
	code, ed := s.w.Call(s.teacher, http.MethodPatch, url, map[string]any{"version": 1, "effort_minutes": 20})
	if code != http.StatusOK || num(ed["version"]) != 2 {
		t.Fatalf("edit: %d %v", code, ed)
	}
	if code, _ := s.w.Call(s.other, http.MethodPatch, url, map[string]any{"version": 2, "status": "withdrawn"}); code != http.StatusNotFound {
		t.Errorf("only its author edits it: %d", code)
	}
	if code, res := s.w.Call(s.teacher, http.MethodPatch, url, map[string]any{"version": 2, "status": "withdrawn"}); code != http.StatusOK {
		t.Fatalf("withdraw: %d %v", code, res)
	}
	var versions int
	if err := s.w.Pool.QueryRow(context.Background(), `SELECT count(*) FROM study_recommendation_versions WHERE recommendation_id = $1`, num(pub["id"])).Scan(&versions); err != nil || versions != 3 {
		t.Errorf("every version is kept: %d %v", versions, err)
	}
	if _, plan := s.w.Call(s.learner, http.MethodGet, learnerURL, nil); plan["next_action"] != nil {
		t.Errorf("a withdrawn recommendation leaves the plan: %v", plan)
	}
}

func TestAnApprovedParentGetsAPracticalWayToHelpAndCannotFinishTheWork(t *testing.T) {
	s := newWorld(t)
	_, pub := s.publish(t, s.teacher, "pa", s.rec([]int64{s.learner, s.classmate}, nil))
	support := fmt.Sprintf("/api/v1/parent/children/%d/study-support/", s.learner)
	code, got := s.w.Call(s.parent, http.MethodGet, support, nil)
	if code != http.StatusOK {
		t.Fatalf("support: %d %v", code, got)
	}
	items := got["results"].([]any)
	if len(items) != 1 {
		t.Fatalf("one action for their child: %v", got)
	}
	item := items[0].(map[string]any)
	if item["home_action"] != "Help set aside 15 quiet minutes and ask why a minus sign changes both terms." || item["objective"] == "" {
		t.Errorf("the objective and the home action: %v", item)
	}
	if _, leaked := item["recipients"]; leaked {
		t.Errorf("no classmates are shown to a parent: %v", item)
	}
	if code, _ := s.w.Call(s.otherParent, http.MethodGet, support, nil); code != http.StatusNotFound {
		t.Errorf("another parent: %d", code)
	}
	act := fmt.Sprintf("%s%d/tried/", support, num(pub["id"]))
	if code, res := s.w.Call(s.parent, http.MethodPost, act, map[string]any{"note": "We did it after supper"}); code != http.StatusCreated {
		t.Fatalf("we tried it: %d %v", code, res)
	}
	var state string
	if err := s.w.Pool.QueryRow(context.Background(), `SELECT state FROM study_recommendation_recipients WHERE recommendation_id = $1 AND learner_id = $2`,
		num(pub["id"]), s.learner).Scan(&state); err != nil || state != "assigned" {
		t.Errorf("a parent's word never marks the work done: %s %v", state, err)
	}
	help := fmt.Sprintf("%s%d/request_help/", support, num(pub["id"]))
	if code, _ := s.w.Call(s.parent, http.MethodPost, help, map[string]any{"note": "The book isn't at home"}); code != http.StatusCreated {
		t.Errorf("request help: %d", code)
	}
	if n := s.w.Notes(s.teacher, "study"); n != 2 {
		t.Errorf("the teacher hears that the parent helped, and the parent's request: %d", n)
	}
	if code, _ := s.w.Call(s.parent, http.MethodPost, fmt.Sprintf("%s%d/finished/", support, num(pub["id"])), nil); code != http.StatusBadRequest {
		t.Errorf("there is no parent action that finishes the work: %d", code)
	}
}

// The audit of 24 December 2026 (F-16) posted account ids from other schools and other roles to the preview and was
// told each one's full name. A teacher learns nothing about an account they do not teach: not its name, not its
// workload, and not whether it exists, is active or is a learner at all.
func TestAPreviewNamesOnlyLearnersTheTeacherTeaches(t *testing.T) {
	s := newWorld(t)
	elsewhere := s.w.School("Another School")
	theirTeacher := s.w.Person("teacher", "subject_teacher", elsewhere)
	theirLearner := s.w.Person("student", "student", elsewhere)
	s.w.Enrol(s.w.Class(elsewhere, theirTeacher), theirLearner)
	const nobody = int64(987654321)
	notTaught := []int64{s.stranger, theirLearner, theirTeacher, s.parent, nobody}
	code, prev := s.w.Call(s.teacher, http.MethodPost, teacherURL+"preview/", s.rec(append([]int64{s.learner}, notTaught...), nil))
	if code != http.StatusOK {
		t.Fatalf("preview: %d %v", code, prev)
	}
	eligible, excluded := prev["eligible"].([]any), prev["excluded"].([]any)
	if len(eligible) != 1 || eligible[0].(map[string]any)["name"] == "" {
		t.Fatalf("the taught learner is eligible and named: %v", eligible)
	}
	if len(excluded) != len(notTaught) {
		t.Fatalf("excluded = %v, want one line for each of %v", excluded, notTaught)
	}
	for _, e := range excluded {
		line := e.(map[string]any)
		if line["name"] != "" || num(line["workload_minutes"]) != 0 || line["reason"] != notInYourClasses {
			t.Errorf("an account the teacher does not teach is described: %v", line)
		}
	}
}

// A teacher who sets study nobody can receive is told why, learner by learner, as they are when some can.
func TestStudyNobodyCanReceiveSaysWhyForEach(t *testing.T) {
	s := newWorld(t)
	if code, out := s.publish(t, s.teacher, "why-1", s.rec([]int64{s.learner}, nil)); code != http.StatusCreated {
		t.Fatalf("first set: %d %v", code, out)
	}
	code, out := s.publish(t, s.teacher, "why-2", s.rec([]int64{s.learner, s.stranger}, nil))
	excluded, _ := out["excluded"].([]any)
	if code != http.StatusBadRequest || out["code"] != "no_learners" || len(excluded) != 2 {
		t.Fatalf("both are explained: %d %v", code, out)
	}
	for _, e := range excluded {
		x := e.(map[string]any)
		if num(x["learner"]) == s.stranger && x["name"] != "" {
			t.Errorf("a learner they don't teach is not named: %v", x)
		}
		if x["reason"] == "" || x["reason"] == nil {
			t.Errorf("no reason given: %v", x)
		}
	}
}
