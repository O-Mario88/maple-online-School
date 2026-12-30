package subjects

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// The learner's own activity page draws the plan their teacher scheduled for the work (Edwin's activity page of 24
// December 2026, sections 6 and 9): what to study, by when and where it opens, with the independent check closed and
// unnamed until its day. A book marked completed in the reader and an exercise handed in tick themselves. What the
// teacher wrote for themselves or for the parent never reaches the learner.
func TestALearnerReadsThePlanTheirTeacherScheduled(t *testing.T) {
	fw := newFollowUpWorld(t)
	attempt := fw.does(t, fw.learner, fw.source)
	planner := fw.w.Person("teacher", "class_teacher", fw.school)
	fw.w.Enrol(fw.w.Class(fw.school, planner), fw.learner)
	book := fw.item("Sharing by ratio", "textbook", "global", "published", fw.maths, fw.level, fw.topics[0], nil)
	exercise := fw.scalar(`INSERT INTO exercises (title, difficulty, origin, status, published_at, curriculum_version_id, subject_id, class_level_id, topic_id)
		VALUES ('Shares by size', 'foundation', 'maple', 'published', now(), (SELECT curriculum_version_id FROM learning_activities WHERE id = $4), $1, $2, $3) RETURNING id`, fw.maths, fw.level, fw.topics[0], fw.source)
	t.Cleanup(func() {
		fw.exec(`DELETE FROM resources_contentassignment WHERE content_item_id = $1::uuid`, book)
		fw.exec(`DELETE FROM resources_contentengagement WHERE content_item_id = $1::uuid`, book)
		fw.exec(`DELETE FROM study_recommendations WHERE author_id = $1`, planner)
		fw.exec(`DELETE FROM exercises WHERE id = $1`, exercise)
	})
	fw.assess(t, attempt, fw.criteria, "developing")
	read := func() (map[string]any, map[string]map[string]any) {
		t.Helper()
		code, view := fw.as(fw.learner, http.MethodGet, fmt.Sprintf("activities/%d/", fw.source), nil)
		if code != http.StatusOK {
			t.Fatalf("the learner opens the work = %d %v", code, view)
		}
		plan, _ := view["follow_up_plan"].(map[string]any)
		items := map[string]map[string]any{}
		if plan != nil {
			for _, it := range list(plan["items"]) {
				items[it["kind"].(string)] = it
			}
		}
		return plan, items
	}

	body := planBody("item:"+book, fmt.Sprintf("exercise:%d", exercise), fmt.Sprintf("task:%d", fw.task))
	if code, out := fw.plan(planner, http.MethodPut, attempt, "", body); code != http.StatusOK {
		t.Fatalf("keep a draft = %d %v", code, out)
	}
	if plan, _ := read(); plan != nil {
		t.Errorf("a draft reached the learner: %v", plan)
	}
	code, work := fw.plan(planner, http.MethodPost, attempt, "schedule/", body)
	if code != http.StatusCreated {
		t.Fatalf("schedule = %d %v", code, work)
	}

	plan, items := read()
	if len(items) != 4 || plan["message"] != "Read the pages, then solve a new problem on your own." {
		t.Fatalf("the learner's plan = %v, want the book, the exercise, the check and the second check's day with the teacher's words", plan)
	}
	if skill, _ := plan["skill"].(map[string]any); skill == nil || skill["name"] != "Sharing by size" || skill["level"] != "developing" {
		t.Errorf("the skill = %v, want the plan's subtopic at the level the work was assessed", plan["skill"])
	}
	if b := items["book"]; b["target"] != book || b["status"] != "scheduled" || b["on"] != day(3) || b["title"] != "Sharing by ratio" || b["study"] == nil {
		t.Errorf("the book = %v", b)
	}
	if e := items["exercise"]; e["target"] != fmt.Sprint(exercise) || e["status"] != "scheduled" {
		t.Errorf("the exercise = %v", e)
	}
	if c := items["task"]; c["title"] != "" || c["target"] != "" || c["on"] != day(4) || c["status"] != "scheduled" {
		t.Errorf("the check before its day = %v, want no title and nowhere to open it", c)
	}
	if c := items["retention"]; c["title"] != "" || c["target"] != "" || c["on"] != day(18) || c["status"] != "scheduled" {
		t.Errorf("the second check's day = %v, want the day alone", c)
	}
	raw, err := json.Marshal(plan)
	if err != nil {
		t.Fatal(err)
	}
	for _, private := range []string{"Shares by head", "Targeted revision", "Ask how the shares"} {
		if strings.Contains(string(raw), private) {
			t.Errorf("the learner's plan carries %q", private)
		}
	}

	// A book finished before the plan was set, and not opened since, is not this plan's reading.
	fw.exec(`INSERT INTO resources_contentengagement (id, content_item_id, student_id, view_count, active_time_seconds,
			completion_percentage, last_position, is_completed, status, first_accessed, last_accessed, completed_at)
		VALUES (gen_random_uuid(), $1::uuid, $2, 1, 0, 100, 1, true, 'completed', now() - interval '9 days', now() - interval '9 days', now() - interval '9 days')`,
		book, fw.learner)
	if _, items = read(); items["book"]["status"] != "scheduled" {
		t.Errorf("a book read nine days before the plan stands %v", items["book"]["status"])
	}
	fw.exec(`UPDATE resources_contentengagement SET last_accessed = now() WHERE content_item_id = $1::uuid`, book)
	fw.exec(`INSERT INTO exercise_attempts (exercise_id, learner_id, answers, results, score, max_score, checked)
		VALUES ($1, $2, '{}', '{}', 1, 2, true)`, exercise, fw.learner)
	if _, items = read(); items["book"]["status"] != "completed" || items["exercise"]["status"] != "completed" {
		t.Errorf("read and handed in, the book stands %v and the exercise %v", items["book"]["status"], items["exercise"]["status"])
	}
	_, view := fw.plan(planner, http.MethodGet, attempt, "", nil)
	if got := list(view["plan"].(map[string]any)["items"]); got[0]["status"] != "completed" || got[1]["status"] != "completed" {
		t.Errorf("the teacher reads the same: %v", got)
	}

	fw.exec(`UPDATE activity_follow_ups SET opens_at = now() - interval '1 hour' WHERE activity_id = $1 AND learner_id = $2`, fw.task, fw.learner)
	if _, items = read(); items["task"]["title"] == "" || items["task"]["target"] != fmt.Sprint(fw.task) {
		t.Errorf("the check on its day = %v, want its name and where it opens", items["task"])
	}
	planID := num(work["follow_up_plan"].(map[string]any)["id"])
	if code, out := fw.staff(planner, http.MethodPost, fmt.Sprintf("follow-up-plans/%d/cancel/", planID),
		map[string]any{"reason": "Teacher decision"}); code != http.StatusOK {
		t.Fatalf("cancel = %d %v", code, out)
	}
	if plan, _ := read(); plan != nil {
		t.Errorf("a cancelled plan still stands for the learner: %v", plan)
	}
}
