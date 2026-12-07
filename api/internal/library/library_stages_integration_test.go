package library

import (
	"context"
	"net/http"
	"slices"
	"testing"
)

// What a reviewer confirms at each of a Maple book's first three stages (docs/curriculum-ncdc.md, N6c); final
// approval confirms 6c's checks (allChecks).
var (
	subjectChecks = []string{"outcomes_present", "planner_order", "time_fits", "syllabus_order", "skills_values"}
	qualityChecks = []string{"facts", "language", "instructions", "assessment_levels", "self_marked", "problem_solving", "revision_integration"}
	designChecks  = []string{"pictures", "page_balance", "sensitivity", "readability", "accessibility"}
)

func approveStage(checks []string) map[string]any {
	return map[string]any{"decision": "approve", "checks": checks}
}

func (s curriculumShelf) cellsBook(t *testing.T, user int64, title string) map[string]any {
	t.Helper()
	body := mapleBook(title, "textbook", allChapterParts)
	for k, v := range s.cellsPlacement() {
		body[k] = v
	}
	return s.add(t, user, body)
}

func stageOf(item map[string]any) any { return item["review_stage"] }

func TestAMapleBookPassesFourStagesDecidedByOthers(t *testing.T) {
	s := newCurriculumShelf(t)
	second := s.w.Person("admin", "", 0)
	book := s.cellsBook(t, s.teacher, "Cells: learner's book chapter")
	id := idOf(book)
	if book["review_status"] != "submitted" || stageOf(book) != "subject_review" {
		t.Fatalf("a Maple book starts at subject review: %v", book)
	}

	if code, res := s.decide(s.admin, id, approveStage(allChecks)); code != http.StatusBadRequest {
		t.Errorf("subject review confirms its own checks, not 6c's: %d %v", code, res)
	}
	code, res := s.decide(s.admin, id, approveStage(subjectChecks))
	if code != http.StatusOK || stageOf(res) != "quality_assurance" || res["publication_status"] != "under_review" || res["approved"] != false {
		t.Fatalf("passing subject review sends it to quality assurance: %d %v", code, res)
	}
	if got, _ := res["stage_reviews"].([]any); len(got) != 1 || got[0].(map[string]any)["stage"] != "subject_review" {
		t.Errorf("the book keeps each stage's decision: %v", res["stage_reviews"])
	}

	if code, _ := s.decide(s.admin, id, map[string]any{"decision": "approve", "checks": qualityChecks, "score": map[string]any{"conformity": 30, "content": 50}}); code != http.StatusForbidden {
		t.Errorf("whoever passed subject review doesn't decide quality assurance: %d", code)
	}
	if got := s.queue(t, s.admin); slices.Contains(got, id) {
		t.Errorf("the book waits for another reviewer, not the last one: %v", got)
	}
	if got := s.queue(t, second); !slices.Contains(got, id) {
		t.Errorf("another reviewer finds it waiting: %v", got)
	}
	if code, _ := s.decide(second, id, approveStage(qualityChecks)); code != http.StatusBadRequest {
		t.Errorf("quality assurance scores the chapter before passing it: %d", code)
	}
	if code, _ := s.decide(second, id, map[string]any{"decision": "approve", "checks": qualityChecks, "score": map[string]any{"conformity": 41, "content": 50}}); code != http.StatusBadRequest {
		t.Errorf("conformity is scored out of 40: %d", code)
	}
	code, res = s.decide(second, id, map[string]any{"decision": "approve", "checks": qualityChecks, "score": map[string]any{"conformity": 35, "content": 50}})
	if code != http.StatusOK || stageOf(res) != "design_layout" {
		t.Fatalf("passing quality assurance sends it to design and layout: %d %v", code, res)
	}
	stages, _ := res["stage_reviews"].([]any)
	if score, _ := stages[len(stages)-1].(map[string]any)["score"].(map[string]any); score["total"] != float64(85) {
		t.Errorf("the score is kept with the review: %v", stages)
	}

	if code, _ := s.decide(s.admin, id, approveStage(designChecks)); code != http.StatusOK {
		t.Fatalf("a reviewer of an earlier, not the last, stage may decide design and layout: %d", code)
	}
	if code, _ := s.w.Call(s.student, http.MethodGet, itemsURL+id+"/", nil); code != http.StatusNotFound {
		t.Errorf("learners don't see a book before final approval: %d", code)
	}
	code, res = s.decide(second, id, approveStage(allChecks))
	if code != http.StatusOK || res["review_status"] != "approved" || res["approved"] != true || stageOf(res) != "final_approval" {
		t.Fatalf("final approval publishes it as academically approved: %d %v", code, res)
	}
	if code, _ := s.w.Call(s.student, http.MethodGet, itemsURL+id+"/", nil); code != http.StatusOK {
		t.Errorf("learners see it once approved: %d", code)
	}

	code, res = s.w.Call(s.teacher, http.MethodPatch, itemsURL+id+"/", map[string]any{"title": "Cells: revised"})
	if code != http.StatusOK || res["approved"] != false || stageOf(res) != "subject_review" || res["review_status"] != "submitted" {
		t.Errorf("editing an approved book takes its label away and starts again at subject review: %d %v", code, res)
	}
}

func TestAReturnedBookRestartsAtTheStageThatReturnedIt(t *testing.T) {
	s := newCurriculumShelf(t)
	second := s.w.Person("admin", "", 0)
	id := idOf(s.cellsBook(t, s.teacher, "Cells: returned chapter"))
	if code, _ := s.decide(s.admin, id, approveStage(subjectChecks)); code != http.StatusOK {
		t.Fatalf("subject review: %d", code)
	}
	if code, _ := s.decide(second, id, map[string]any{"decision": "request_changes", "checks": []string{}, "note": ""}); code != http.StatusBadRequest {
		t.Errorf("returning a book says what to change: %d", code)
	}
	code, res := s.decide(second, id, map[string]any{"decision": "request_changes", "checks": []string{"facts"}, "note": "Exercise 3's answer is wrong.",
		"score": map[string]any{"conformity": 30, "content": 28}})
	if code != http.StatusOK || res["review_status"] != "changes_requested" || stageOf(res) != "quality_assurance" {
		t.Fatalf("quality assurance returns it to its author: %d %v", code, res)
	}
	code, res = s.w.Call(s.teacher, http.MethodPatch, itemsURL+id+"/", map[string]any{"description": "Exercise 3 corrected."})
	if code != http.StatusOK || res["review_status"] != "submitted" || stageOf(res) != "quality_assurance" {
		t.Errorf("resubmitted, it restarts at quality assurance: %d %v", code, res)
	}
	if code, _ := s.decide(s.admin, id, map[string]any{"decision": "approve", "checks": qualityChecks, "score": map[string]any{"conformity": 36, "content": 52}}); code != http.StatusForbidden {
		t.Errorf("the subject reviewer still can't decide the stage after theirs: %d", code)
	}
	if code, _ := s.decide(second, id, map[string]any{"decision": "approve", "checks": qualityChecks, "score": map[string]any{"conformity": 36, "content": 52}}); code != http.StatusOK {
		t.Errorf("the reviewer who returned it decides it again: %d", code)
	}
}

func TestAnAdministratorsOwnBookIsReviewedByOthers(t *testing.T) {
	s := newCurriculumShelf(t)
	book := s.cellsBook(t, s.admin, "Cells: Maple's own chapter")
	if book["review_status"] != "submitted" || stageOf(book) != "subject_review" {
		t.Fatalf("an administrator's Maple book waits for review too: %v", book)
	}
	if code, _ := s.decide(s.admin, idOf(book), approveStage(subjectChecks)); code != http.StatusForbidden {
		t.Errorf("nobody reviews their own book: %d", code)
	}
	notes := s.add(t, s.admin, map[string]any{"title": "Cells: Maple's notes", "content_type": "notes", "external_url": "https://example.org/mn",
		"visibility_scope": "global", "class_level": s.s1, "subject": s.biology, "supplementary_topic": "Revision"})
	if notes["review_status"] != "published" || stageOf(notes) != nil {
		t.Errorf("an administrator's other items publish straight away, unstaged: %v", notes)
	}
	school := s.add(t, s.teacher, s.schoolItem("Cells: our school's book", map[string]any{"content_type": "textbook", "class_level": s.s1, "subject": s.biology, "topic": s.cells, "outcomes": []int64{s.outcome}}))
	if stageOf(school) != nil {
		t.Errorf("a school's own book keeps 6c's one review: %v", school)
	}
}

// The reader's Related Resources offers a topic's teacher's guide beside its learner's book chapter to staff only (N6d).
func TestARelatedTeachersGuideIsForStaffOnly(t *testing.T) {
	s := newCurriculumShelf(t)
	chapter := idOf(s.cellsBook(t, s.teacher, "Cells: learner's book chapter"))
	body := mapleBook("Cells: teacher's guide chapter", "teacher_guide", allGuideParts)
	for k, v := range s.cellsPlacement() {
		body[k] = v
	}
	guide := idOf(s.add(t, s.admin, body))
	s.publish(t, chapter)
	s.publish(t, guide)
	for name, user := range map[string]int64{"teacher": s.teacher, "admin": s.admin} {
		if _, related := s.w.Call(user, http.MethodGet, itemsURL+chapter+"/related/", nil); !slices.Contains(ids(related), guide) {
			t.Errorf("a %s finds the chapter's teacher's guide among its related resources: %v", name, related)
		}
	}
	if _, related := s.w.Call(s.student, http.MethodGet, itemsURL+chapter+"/related/", nil); slices.Contains(ids(related), guide) {
		t.Errorf("a learner is never offered the guide: %v", related)
	}
}

// publish publishes an item as if it had passed review, for tests about who sees it.
func (s shelf) publish(t *testing.T, id string) {
	t.Helper()
	if _, err := s.w.Pool.Exec(context.Background(), `UPDATE resources_contentitem SET publication_status = 'published', moderation_status = 'approved' WHERE id = $1::uuid`, id); err != nil {
		t.Fatal(err)
	}
}
