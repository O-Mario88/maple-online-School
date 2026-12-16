package curriculum

import (
	"fmt"
	"net/http"
	"testing"
)

// The book plan (docs/curriculum-ncdc.md, N6a): S1 Biology's Cells (6 periods) and Membranes (2) from the content
// fixture, planned as chapters of Maple's learner's book and teacher's guide.

func newBookFixture(t *testing.T) (*contentFixture, string) {
	f := newContentFixture(t)
	f.exec(`UPDATE curriculum_topic SET periods = 6, term = 1, competency = 'Explains how cells make up living things' WHERE id = $1`, f.cells)
	f.exec(`UPDATE curriculum_topic SET periods = 2, term = 2 WHERE id = $1`, f.membrane)
	t.Cleanup(func() { f.exec(`DELETE FROM book_plan_extents WHERE class_level_id = $1`, f.s1) })
	return f, fmt.Sprintf("/api/v1/curriculum/book-plans/classes/%d/subjects/%d/", f.s1, f.biology)
}

// bookPlan reads the subject's plan.
func bookPlan(f *contentFixture, path string) map[string]any {
	f.w.T.Helper()
	code, b := f.w.Call(f.admin, http.MethodGet, path, nil)
	if code != http.StatusOK {
		f.w.T.Fatalf("the book plan: %d %v", code, b)
	}
	return b
}

// chapterIn is a chapter's place in one book: its pages, status and task.
func chapterIn(plan map[string]any, topic int64, book string) map[string]any {
	for _, c := range plan["chapters"].([]any) {
		ch := c.(map[string]any)
		if ch["topic"].(map[string]any)["id"] != float64(topic) {
			continue
		}
		for _, b := range ch["books"].([]any) {
			if m := b.(map[string]any); m["book"] == book {
				return m
			}
		}
	}
	return nil
}

func bookExtent(plan map[string]any, book string) map[string]any {
	for _, b := range plan["books"].([]any) {
		if m := b.(map[string]any); m["book"] == book {
			return m
		}
	}
	return nil
}

func TestOnlyPlatformAdminsReadAndSizeBookPlans(t *testing.T) {
	f, path := newBookFixture(t)
	if code, _ := f.w.Call(f.teacher, http.MethodGet, path, nil); code != http.StatusForbidden {
		t.Errorf("a teacher doesn't read Maple's book plans: %d", code)
	}
	if code, _ := f.w.Call(f.teacher, http.MethodPut, path+"pages/", map[string]any{"book": "learners_book", "pages": 200}); code != http.StatusForbidden {
		t.Errorf("nor sizes a book: %d", code)
	}
}

func TestABookIsPlannedFromTheCatalogue(t *testing.T) {
	f, path := newBookFixture(t)
	plan := bookPlan(f, path)
	if plan["rule"] != ruleSpecification || plan["periods"] != float64(8) {
		t.Errorf("S1 follows the specification, over 8 periods: %v %v", plan["rule"], plan["periods"])
	}
	learner, guide := bookExtent(plan, bookLearners), bookExtent(plan, bookGuide)
	if learner["pages"] != float64(192) || learner["pages_from"] != pagesFromSpecification {
		t.Errorf("S1 Biology's learner's book is Appendix A's 192 pages: %v", learner)
	}
	if guide["pages"] != float64(defaultBookPages) || guide["pages_from"] != pagesFromDefault {
		t.Errorf("Appendix A prints no teacher's guide extent: %v", guide)
	}
	chapters := plan["chapters"].([]any)
	if len(chapters) != 2 {
		t.Fatalf("a chapter per topic: %v", chapters)
	}
	first := chapters[0].(map[string]any)
	if first["number"] != float64(1) || first["topic"].(map[string]any)["id"] != float64(f.cells) || first["term"] != float64(1) ||
		first["competency"] != "Explains how cells make up living things" || fmt.Sprint(ids(first["outcomes"])) != fmt.Sprint([]int64{f.a1, f.a2}) {
		t.Errorf("Cells opens the book with its term, competency and outcomes: %v", first)
	}
	if c := chapterIn(plan, f.cells, bookLearners); c["pages"] != float64(144) || c["status"] != chapterNotStarted {
		t.Errorf("Cells has 6 of 8 periods, so 144 of 192 pages, not started: %v", c)
	}
	if c := chapterIn(plan, f.membrane, bookGuide); c["pages"] != float64(40) {
		t.Errorf("Membranes has 2 of 8 periods of the guide's 160 pages: %v", c)
	}

	summary := fmt.Sprintf("/api/v1/curriculum/book-plans/classes/%d/", f.s1)
	code, b := f.w.Call(f.admin, http.MethodGet, summary, nil)
	if code != http.StatusOK {
		t.Fatalf("the class's plans: %d %v", code, b)
	}
	found := false
	for _, s := range b["subjects"].([]any) {
		if m := s.(map[string]any); m["id"] == float64(f.biology) {
			found = true
			if l := bookExtent(m, bookLearners); l["chapters"] != float64(2) || l["approved"] != float64(0) {
				t.Errorf("the summary counts Biology's chapters: %v", l)
			}
		}
	}
	if !found {
		t.Errorf("Biology is among the class's subjects: %v", b)
	}
}

func TestChaptersStandAsTheLibraryHoldsThem(t *testing.T) {
	f, path := newBookFixture(t)
	f.place(f.item("Cells, Maple S1 Biology", "textbook", "global", "published", f.cells), true, f.a1, f.a2)
	f.place(f.item("Membranes guide", "teacher_guide", "global", "under_review", f.membrane), false, f.b1)
	f.item("Membranes draft", "textbook", "global", "draft", f.membrane)
	f.item("A school's own book", "textbook", "school", "published", f.membrane)

	plan := bookPlan(f, path)
	for _, c := range []struct {
		topic      int64
		book, want string
	}{
		{f.cells, bookLearners, chapterApproved},
		{f.cells, bookGuide, chapterNotStarted},
		{f.membrane, bookGuide, chapterInReview},
		{f.membrane, bookLearners, chapterDraft},
	} {
		if got := chapterIn(plan, c.topic, c.book); got["status"] != c.want {
			t.Errorf("topic %d %s: %v, want %s", c.topic, c.book, got, c.want)
		}
	}
	if items := chapterIn(plan, f.cells, bookLearners)["items"].([]any); len(items) != 1 {
		t.Errorf("the chapter names the item that holds it: %v", items)
	}
}

func TestAnAdminSizesABook(t *testing.T) {
	f, path := newBookFixture(t)
	code, b := f.w.Call(f.admin, http.MethodPut, path+"pages/", map[string]any{"book": "learners_book", "pages": 200})
	if code != http.StatusOK || bookExtent(b, bookLearners)["pages"] != float64(200) || bookExtent(b, bookLearners)["pages_from"] != pagesFromSet {
		t.Fatalf("set to 200 pages: %d %v", code, b)
	}
	if c := chapterIn(b, f.cells, bookLearners); c["pages"] != float64(150) {
		t.Errorf("the chapters follow the new length: %v", c)
	}
	for _, bad := range []map[string]any{{"book": "learners_book", "pages": 5}, {"book": "learners_book", "pages": 2000}, {"book": "atlas", "pages": 100}} {
		if code, _ := f.w.Call(f.admin, http.MethodPut, path+"pages/", bad); code != http.StatusBadRequest {
			t.Errorf("%v is refused: %d", bad, code)
		}
	}
	code, b = f.w.Call(f.admin, http.MethodPut, path+"pages/", map[string]any{"book": "learners_book", "pages": 0})
	if code != http.StatusOK || bookExtent(b, bookLearners)["pages"] != float64(192) || bookExtent(b, bookLearners)["pages_from"] != pagesFromSpecification {
		t.Errorf("0 goes back to the specification's length: %d %v", code, b)
	}
}

func TestATaskAsksForAChapterOfABook(t *testing.T) {
	f, path := newBookFixture(t)
	code, b := f.task(map[string]any{"kind": "books", "book": "teachers_guide", "brief": "The teacher's guide chapter on Cells, with answers."})
	if code != http.StatusCreated || b["book"] != bookGuide {
		t.Fatalf("a guide chapter is asked for: %d %v", code, b)
	}
	if c := chapterIn(bookPlan(f, path), f.cells, bookGuide); c["status"] != chapterAssigned || c["task"] == nil {
		t.Errorf("the chapter reads assigned with its task: %v", c)
	}
	if code, _ := f.task(map[string]any{"kind": "books", "book": "teachers_guide"}); code != http.StatusConflict {
		t.Errorf("one open task per chapter of a book: %d", code)
	}
	// The guide's chapter is no learner's book: the Cells books gap is still free for a teacher.
	if g := f.gaps()[gapKey(f.cells, "books")]; g == nil || g["task"] != nil {
		t.Errorf("a guide task doesn't hold the topic's books gap: %v", g)
	}
	if code, b := f.task(map[string]any{"kind": "notes", "book": "teachers_guide"}); code != http.StatusBadRequest {
		t.Errorf("a book's chapter is a book: %d %v", code, b)
	}

	// Only a teacher's guide on Cells can answer the guide's task.
	task := int64(b["id"].(float64))
	textbook := f.item("Cells, a textbook", "textbook", "global", "under_review", f.cells)
	guide := f.item("Cells, the guide", "teacher_guide", "global", "under_review", f.cells)
	f.exec(`UPDATE resources_contentitem SET uploaded_by_id = $1 WHERE id::text = ANY($2)`, f.teacher, []string{textbook, guide})
	submit := fmt.Sprintf("%s%d/submit/", tasksPath, task)
	if code, _ := f.w.Call(f.teacher, http.MethodPost, submit, map[string]any{"item_id": textbook}); code != http.StatusBadRequest {
		t.Errorf("a learner's book doesn't answer a guide task: %d", code)
	}
	if code, b := f.w.Call(f.teacher, http.MethodPost, submit, map[string]any{"item_id": guide}); code != http.StatusOK || b["stage"] != stageInReview {
		t.Errorf("the guide does: %d %v", code, b)
	}

	// A learner's book chapter already approved isn't asked for again.
	f.place(f.item("Membranes, Maple S1 Biology", "textbook", "global", "published", f.membrane), true, f.b1)
	code, _ = f.task(map[string]any{"topic_id": f.membrane, "kind": "books", "book": "learners_book", "outcome_ids": []int64{f.b1}})
	if code != http.StatusBadRequest {
		t.Errorf("an approved chapter isn't asked for: %d", code)
	}
}
