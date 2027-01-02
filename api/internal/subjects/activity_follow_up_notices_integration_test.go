package subjects

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
	"github.com/O-Mario88/maple-online-School/api/internal/worknotes"
)

// noticeWorld is assessed work with a book on its gap, the learner's own class teacher to plan its follow-up, and a
// confirmed parent (acceptance audit of 25 December 2026, A41).
type noticeWorld struct {
	followUpWorld
	planner, parent, attempt int64
	bookRef, taskRef         string
}

func newNoticeWorld(t *testing.T) noticeWorld {
	t.Helper()
	nw := noticeWorld{followUpWorld: newFollowUpWorld(t)}
	r := chi.NewRouter()
	NewHandler(nw.w.Pool, library.NewPostgresStore(nw.w.Pool), nw.w.Auth.RequireUser).Mount(r)
	studyrecs.NewHandler(nw.w.Pool, nw.w.Auth.RequireUser, nil).Mount(r)
	nw.w.Router = r
	nw.attempt = nw.does(t, nw.learner, nw.source)
	nw.planner = nw.w.Person("teacher", "class_teacher", nw.school)
	nw.w.Enrol(nw.w.Class(nw.school, nw.planner), nw.learner)
	nw.parent = nw.w.Person("parent", "", 0)
	nw.w.LinkParent(nw.parent, nw.learner, "approved")
	book := nw.item("Sharing by ratio", "textbook", "global", "published", nw.maths, nw.level, nw.topics[0], nil)
	nw.bookRef, nw.taskRef = "item:"+book, fmt.Sprintf("task:%d", nw.task)
	t.Cleanup(func() {
		nw.exec(`DELETE FROM resources_contentassignment WHERE content_item_id = $1::uuid`, book)
		nw.exec(`DELETE FROM study_recommendations WHERE author_id = $1`, nw.planner)
	})
	nw.assess(t, nw.attempt, nw.criteria, "developing")
	return nw
}

// secondTask is another unseen task on the same outcome, for the day the skill is checked again.
func (nw noticeWorld) secondTask(t *testing.T) int64 {
	t.Helper()
	body := nw.harvest()
	body["title"] = "Sharing the school's firewood"
	code, out := nw.staff(nw.teacher2, http.MethodPost, "", body)
	if code != http.StatusCreated {
		t.Fatalf("write a second task = %d %v", code, out)
	}
	return num(out["id"])
}

func (nw noticeWorld) scheduled(t *testing.T, notices []string, refs ...string) map[string]any {
	t.Helper()
	body := planBody(refs...)
	body["notices"] = notices
	if !strings.Contains(strings.Join(refs, " "), "task:") {
		body["reassess_on"] = nil
	}
	code, work := nw.plan(nw.planner, http.MethodPost, nw.attempt, "schedule/", body)
	if code != http.StatusCreated {
		t.Fatalf("schedule = %d %v", code, work)
	}
	return work["follow_up_plan"].(map[string]any)
}

func itemOf(plan map[string]any, ref string) map[string]any {
	for _, it := range list(plan["items"]) {
		if it["ref"] == ref {
			return it
		}
	}
	return nil
}

func (nw noticeWorld) pass(t *testing.T, at time.Time) {
	t.Helper()
	for range 2 {
		if _, err := worknotes.TellOpened(context.Background(), nw.w.Pool, at); err != nil {
			t.Fatal(err)
		}
	}
}

func (nw noticeWorld) days(t *testing.T, on string) []map[string]any {
	t.Helper()
	code, out := nw.w.Call(nw.learner, http.MethodGet, "/api/v1/learner/follow-up-days/?week="+on, nil)
	if code != http.StatusOK {
		t.Fatalf("the learner's follow-up days = %d %v", code, out)
	}
	return list(out["days"])
}

func (nw noticeWorld) standing(t *testing.T) string {
	t.Helper()
	code, out := nw.staff(nw.teacher2, http.MethodGet, fmt.Sprintf("%d/submissions/", nw.source), nil)
	if code != http.StatusOK {
		t.Fatalf("the queue = %d %v", code, out)
	}
	for _, r := range list(out["results"]) {
		if num(r["learner"]) == nw.learner {
			return r["status"].(string)
		}
	}
	return ""
}

// The parent is told of the follow-up, with the guidance written for them, only where the teacher asks for it.
func TestAPlanTellsTheParentWhenTheTeacherAsks(t *testing.T) {
	nw := newNoticeWorld(t)
	before := nw.w.Notes(nw.parent, "assignment")
	nw.scheduled(t, []string{"notify_parent"}, nw.bookRef)
	if n := nw.w.Notes(nw.parent, "assignment"); n != before+1 {
		t.Fatalf("the parent was told %d times, want once", n-before)
	}
	title, words, link := nw.lastNote(t, nw.parent)
	if !strings.HasPrefix(title, "Follow-up work for ") || !strings.Contains(words, "Ask how the shares were worked out.") ||
		link != fmt.Sprintf("/family/academics?tab=assignments&learner=%d", nw.learner) {
		t.Errorf("the parent reads %q, %q at %s", title, words, link)
	}

	other := newNoticeWorld(t)
	before = other.w.Notes(other.parent, "assignment")
	other.scheduled(t, []string{"notify_learner"}, other.bookRef)
	if n := other.w.Notes(other.parent, "assignment"); n != before {
		t.Errorf("with the tick off the parent was told %d times", n-before)
	}
	if got := other.scalarText(`SELECT parent_prompt FROM study_recommendations WHERE author_id = $1`, other.planner); got != "" {
		t.Errorf("with the tick off the guidance still reaches the parent: %q", got)
	}
}

// Study stays off My Plan where the teacher leaves that tick off, and is still on the activity's own page.
func TestStudyIsInTheLearnersPlanOnlyWhenTicked(t *testing.T) {
	inPlan := func(nw noticeWorld) bool {
		_, out := nw.w.Call(nw.learner, http.MethodGet, "/api/v1/learner/study-recommendations/", nil)
		return strings.Contains(fmt.Sprint(out), "Sharing by ratio")
	}
	on := newNoticeWorld(t)
	on.scheduled(t, []string{"notify_learner", "learning_plan"}, on.bookRef)
	if !inPlan(on) {
		t.Error("with the tick on, the book is not in My Plan")
	}
	off := newNoticeWorld(t)
	off.scheduled(t, []string{"notify_learner"}, off.bookRef)
	if inPlan(off) {
		t.Error("with the tick off, the book is still in My Plan")
	}
	_, words, link := off.lastNote(t, off.learner)
	if strings.Contains(words, "in your plan") || link != fmt.Sprintf("/learn/assignments/activity/class-%d/%d", off.class, off.source) {
		t.Errorf("the learner is told %q at %s, want the activity's page", words, link)
	}
	_, page := off.as(off.learner, http.MethodGet, fmt.Sprintf("activities/%d/", off.source), nil)
	if plan, _ := page["follow_up_plan"].(map[string]any); plan == nil || list(plan["items"])[0]["title"] != "Sharing by ratio" {
		t.Errorf("the book on the activity's page: %v", page["follow_up_plan"])
	}
}

// A plan's days are on the learner's Study Schedule where the teacher ticks it. The task is not named before its day.
func TestAPlansDaysAreOnTheLearnersSchedule(t *testing.T) {
	nw := newNoticeWorld(t)
	nw.scheduled(t, []string{"learner_calendar"}, nw.bookRef, nw.taskRef)
	found := map[string]map[string]any{}
	for _, on := range []string{day(3), day(4), day(18)} {
		for _, d := range nw.days(t, on) {
			found[d["date"].(string)+" "+d["kind"].(string)] = d
		}
	}
	if len(found) != 3 {
		t.Fatalf("the plan's three days: %v", found)
	}
	if d := found[day(3)+" book"]; d == nil || d["title"] != "Sharing by ratio" || d["link"] == "" || d["subject"] == "" {
		t.Errorf("the book by its day: %v", d)
	}
	if d := found[day(4)+" task"]; d == nil || d["title"] != "" {
		t.Errorf("the check's day, unnamed: %v", d)
	}
	if found[day(18)+" retention"] == nil {
		t.Errorf("the second check's day: %v", found)
	}
	if code, _ := nw.w.Call(nw.learner, http.MethodGet, "/api/v1/learner/follow-up-days/?week=soon", nil); code != http.StatusBadRequest {
		t.Errorf("a week that is no date = %d, want 400", code)
	}

	off := newNoticeWorld(t)
	off.scheduled(t, []string{"notify_learner"}, off.bookRef)
	if got := off.days(t, day(3)); len(got) != 0 {
		t.Errorf("with the tick off the schedule still shows %v", got)
	}
}

// On the retention day the skill is checked again with a task the learner has not met. It moves and is cancelled as the
// plan's own item.
func TestASecondCheckOpensOnTheRetentionDay(t *testing.T) {
	nw := newNoticeWorld(t)
	second := nw.secondTask(t)
	plan := nw.scheduled(t, []string{"notify_learner"}, nw.bookRef, nw.taskRef)
	if it := itemOf(plan, "retention"); it == nil || it["on"] != day(18) || it["status"] != "scheduled" || it["title"] != "Sharing the school's firewood" || len(list(plan["items"])) != 3 {
		t.Fatalf("the second check, with its task and day: %v", plan["items"])
	}
	_, page := nw.as(nw.learner, http.MethodGet, fmt.Sprintf("activities/%d/", nw.source), nil)
	if waiting := list(page["follow_up_plan"].(map[string]any)["items"]); len(waiting) != 3 || waiting[2]["on"] != day(18) || waiting[2]["title"] != "" || waiting[2]["target"] != "" {
		t.Errorf("the learner reads its day and not its name: %v", waiting)
	}
	path := fmt.Sprintf("follow-up-plans/%d/", num(plan["id"]))
	if code, out := nw.staff(nw.planner, http.MethodPost, path+"reschedule/", map[string]any{"ref": "retention", "on": day(20)}); code != http.StatusOK ||
		itemOf(out["follow_up_plan"].(map[string]any), "retention")["on"] != day(20) {
		t.Fatalf("move the second check = %d %v", code, out)
	}
	before := nw.w.Notes(nw.learner, "assignment")
	nw.pass(t, testkit.UgandaNow().AddDate(0, 0, 19))
	was := nw.w.Notes(nw.learner, "assignment") // the first check has opened by then
	nw.pass(t, testkit.UgandaNow().AddDate(0, 0, 21))
	if n := nw.w.Notes(nw.learner, "assignment"); n != was+1 {
		t.Errorf("on the day the learner was told %d times, want once (before %d, then %d)", n-was, before, was)
	}
	if title, _, link := nw.lastNote(t, nw.learner); title != "Open now: Sharing the school's firewood" || !strings.HasSuffix(link, fmt.Sprintf("/%d", second)) {
		t.Errorf("the learner is told %q at %s", title, link)
	}
	if n := nw.w.Notes(nw.planner, "assignment"); n != 0 {
		t.Errorf("the teacher has nothing to choose and was told %d times", n)
	}
	if code, out := nw.staff(nw.planner, http.MethodPost, path+"cancel/", map[string]any{"ref": "retention", "reason": "Already shown"}); code != http.StatusOK ||
		itemOf(out["follow_up_plan"].(map[string]any), "retention")["status"] != "cancelled" {
		t.Errorf("cancel the second check = %d %v", code, out)
	}
}

// Where Maple has no unseen task left, the teacher is told on the day and the learner stands in their follow-up queue
// until a check is set.
func TestTheTeacherIsToldWhenTheRetentionDayHasNoTask(t *testing.T) {
	nw := newNoticeWorld(t)
	plan := nw.scheduled(t, []string{"teacher_queue"}, nw.bookRef, nw.taskRef)
	if it := itemOf(plan, "retention"); it == nil || it["status"] != "upcoming" {
		t.Fatalf("the day stands without a task: %v", plan["items"])
	}
	nw.pass(t, testkit.UgandaNow().AddDate(0, 0, 17))
	if n := nw.w.Notes(nw.planner, "assignment"); n != 0 {
		t.Errorf("before the day the teacher was told %d times", n)
	}
	nw.pass(t, testkit.UgandaNow().AddDate(0, 0, 18))
	if n := nw.w.Notes(nw.planner, "assignment"); n != 1 {
		t.Fatalf("on the day the teacher was told %d times, want once", n)
	}
	if title, _, link := nw.lastNote(t, nw.planner); !strings.HasPrefix(title, "Second check due: ") || link != fmt.Sprintf("/teach/grading/activity/%d?learner=%d", nw.source, nw.learner) {
		t.Errorf("the teacher reads %q at %s", title, link)
	}

	if got := nw.standing(t); got != "assessed" {
		t.Errorf("before the day the work stands %q", got)
	}
	nw.exec(`UPDATE activity_follow_up_plans SET retention_on = (now() AT TIME ZONE 'Africa/Kampala')::date WHERE id = $1`, num(plan["id"]))
	if got := nw.standing(t); got != "follow_up" {
		t.Errorf("on the day the work stands %q, want follow_up", got)
	}
	second := nw.secondTask(t)
	opens := time.Now().AddDate(0, 0, 8)
	if code, out := nw.schedule(nw.attempt, map[string]any{"activity_id": second, "purpose": "retention", "opens_at": opens}); code != http.StatusCreated {
		t.Fatalf("set the second check = %d %v", code, out)
	}
	if got := nw.standing(t); got != "assessed" {
		t.Errorf("once a check is set the work stands %q", got)
	}
}

// Work leaves the teacher's follow-up queue alone where the tick is off.
func TestAPlansCheckIsQueuedOnlyWhenTicked(t *testing.T) {
	for ticked, want := range map[bool]string{true: "follow_up", false: "assessed"} {
		nw := newNoticeWorld(t)
		notices := []string{"notify_learner"}
		if ticked {
			notices = append(notices, "teacher_queue")
		}
		nw.scheduled(t, notices, nw.taskRef)
		nw.window(num(nw.followUps(t, nw.attempt)[0]["id"]), "-1 hour", "2 days")
		if got := nw.standing(t); got != want {
			t.Errorf("ticked %v: the work stands %q, want %q", ticked, got, want)
		}
	}
}

// A squad session can be asked for only where the learner has a squad to hold it.
func TestASquadSessionNeedsASquad(t *testing.T) {
	nw := newNoticeWorld(t)
	body := planBody(nw.bookRef, nw.taskRef)
	body["notices"] = []string{"squad_session"}
	if code, out := nw.plan(nw.planner, http.MethodPost, nw.attempt, "schedule/", body); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(out), "squad") {
		t.Errorf("no squad = %d %v, want 400", code, out)
	}
}
