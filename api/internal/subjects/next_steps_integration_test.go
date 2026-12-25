package subjects

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/mastery"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

// One morning, one list (audit of 24 December 2026, F-34): the learner's plan, their Progress and their Skill Tree name
// the same next step for the same outcome. Maple suggests one while no teacher has set anything; a teacher's study then
// stands in its place on all three; and the next marked work that shows the outcome clears it from all three.
func TestThePlanProgressAndSkillTreeShowTheSameNextStep(t *testing.T) {
	fw := newFollowUpWorld(t)
	attempt := fw.does(t, fw.learner, fw.source)
	planner := fw.w.Person("teacher", "class_teacher", fw.school)
	fw.w.Enrol(fw.w.Class(fw.school, planner), fw.learner)
	parent := fw.w.Person("parent", "", 0)
	fw.w.LinkParent(parent, fw.learner, "approved")
	book := fw.item("Sharing by ratio", "textbook", "global", "published", fw.maths, fw.level, fw.topics[0], nil)
	t.Cleanup(func() {
		fw.exec(`DELETE FROM resources_contentassignment WHERE content_item_id = $1::uuid`, book)
		fw.exec(`DELETE FROM study_recommendations WHERE author_id = $1`, planner)
	})

	r := chi.NewRouter()
	pages := NewHandler(fw.w.Pool, library.NewPostgresStore(fw.w.Pool), fw.w.Auth.RequireUser)
	pages.Mount(r)
	studyrecs.NewHandler(fw.w.Pool, fw.w.Auth.RequireUser, nil).WithSuggestions(pages.NextSteps).Mount(r)
	mastery.NewHandler(fw.w.Pool, mastery.NewClient("http://127.0.0.1:1"), fw.w.Auth.RequireUser).WithNextSteps(pages.NextSteps).Mount(r)
	fw.w.Router = r

	get := func(user int64, path string) map[string]any {
		t.Helper()
		code, out := fw.w.Call(user, http.MethodGet, path, nil)
		if code != http.StatusOK {
			t.Fatalf("%s = %d %v", path, code, out)
		}
		return out
	}
	// about is what each says to do for the outcome, "" where it says nothing: the plan, Progress, the Skill Tree, and
	// the Skill Tree as the learner's parent reads it.
	about := func() [4]string {
		t.Helper()
		var out [4]string
		if next, _ := get(fw.learner, "/api/v1/learner/study-recommendations/")["next_action"].(map[string]any); next != nil {
			out[0] = fmt.Sprint(next["source"], " ", next["resource"].(map[string]any)["title"])
		}
		for _, rec := range list(get(fw.learner, "/api/v1/learner/progress/")["recommendations"]) {
			o, _ := rec["outcome"].(map[string]any)
			if o == nil || num(o["id"]) != fw.outcomes[0] {
				continue
			}
			out[1] = fmt.Sprint(rec["reason"])
			if study, _ := rec["study"].(map[string]any); study != nil {
				out[1] = fmt.Sprint(study["title"])
			}
		}
		for i, view := range []struct {
			user int64
			path string
		}{{fw.learner, "/api/v1/learner/mastery/"}, {parent, fmt.Sprintf("/api/v1/learners/%d/mastery/", fw.learner)}} {
			for _, rec := range list(get(view.user, view.path)["recommendations"]) {
				if id, ok := rec["outcome_id"]; ok && num(id) == fw.outcomes[0] {
					out[2+i] = fmt.Sprint(rec["title"])
				}
			}
		}
		return out
	}

	if got := about(); got != [4]string{} {
		t.Errorf("before anything is marked: %q", got)
	}
	fw.assess(t, attempt, fw.criteria, "developing")
	got := about()
	if got[2] == "" || got[0] != "maple "+got[2] || got[1] != "developing" || got[2] != got[3] {
		t.Fatalf("after marked work shows a gap: %q", got)
	}
	code, work := fw.plan(planner, http.MethodPost, attempt, "schedule/", planBody("item:"+book, fmt.Sprintf("task:%d", fw.task)))
	if code != http.StatusCreated {
		t.Fatalf("schedule = %d %v", code, work)
	}
	if got := about(); got != [4]string{"teacher Sharing by ratio", "Sharing by ratio", "Sharing by ratio", "Sharing by ratio"} {
		t.Errorf("once a teacher sets study: %q", got)
	}
	fw.window(num(list(work["follow_ups"])[0]["id"]), "-1 hour", "2 days")
	fw.assess(t, fw.does(t, fw.learner, fw.task), fw.taskCrit, "demonstrating")
	if got := about(); got[1] != "" || got[2] != "" || got[3] != "" || got[0] == "teacher Sharing by ratio" {
		t.Errorf("once the unseen task shows the outcome: %q", got)
	}
}
