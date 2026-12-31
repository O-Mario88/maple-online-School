package curriculum

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// contentFixture is the coverage fixture (S1 Biology's Cells and Membranes) with a teacher Maple approved to teach
// Biology, one approved for Chemistry only and one still waiting (docs/curriculum-cbc.md, 7b).
type contentFixture struct {
	*coverageFixture
	teacher, chemist, waiting int64
	queuePath                 string
}

const tasksPath = "/api/v1/curriculum/content-tasks/"

func newContentFixture(t *testing.T) *contentFixture {
	t.Helper()
	f := &contentFixture{coverageFixture: newCoverageFixture(t)}
	f.teacher, f.chemist, f.waiting = f.w.Person("teacher", "", 0), f.w.Person("teacher", "", 0), f.w.Person("teacher", "", 0)
	f.apply(f.teacher, "approved", `{"subjects": [" biology", "Physics"], "levels": ["lower_secondary"]}`)
	f.apply(f.chemist, "approved", `{"subjects": ["Chemistry"], "levels": ["lower_secondary"]}`)
	f.apply(f.waiting, "submitted", `{"subjects": ["Biology"], "levels": ["lower_secondary"]}`)
	f.queuePath = fmt.Sprintf("/api/v1/curriculum/content-queue/classes/%d/", f.s1)
	// Registered after the coverage fixture's clean-up, so it runs first: tasks go before their topics.
	t.Cleanup(func() {
		topics := []int64{f.cells, f.membrane, f.otherTopic}
		if _, err := f.w.Pool.Exec(context.Background(), `DELETE FROM content_tasks WHERE topic_id = ANY($1)`, topics); err != nil {
			t.Errorf("cleanup content tasks: %v", err)
		}
	})
	return f
}

// apply records a teacher's application to teach on Maple with the given status and answers.
func (f *contentFixture) apply(user int64, status, answers string) {
	f.w.T.Helper()
	decided := "NULL"
	if status == "approved" {
		decided = "now()"
	}
	f.exec(`INSERT INTO teacher_applications (user_id, status, answers, submitted_at, decided_at)
		VALUES ($1, $2, $3::jsonb, now(), `+decided+`)`, user, status, answers)
}

// task assigns notes on Cells to the Biology teacher, with any field of body changed.
func (f *contentFixture) task(body map[string]any) (int, map[string]any) {
	full := map[string]any{"class_level_id": f.s1, "subject_id": f.biology, "topic_id": f.cells, "kind": "notes",
		"outcome_ids": []int64{f.a1, f.a2}, "brief": "Notes on the parts of a cell with labelled diagrams.", "assignee_id": f.teacher}
	for k, v := range body {
		full[k] = v
	}
	return f.w.Call(f.admin, http.MethodPost, tasksPath, full)
}

// gaps reads the class's queue and returns Biology's gaps by topic and kind.
func (f *contentFixture) gaps() map[string]map[string]any {
	f.w.T.Helper()
	code, b := f.w.Call(f.admin, http.MethodGet, f.queuePath, nil)
	if code != http.StatusOK {
		f.w.T.Fatalf("the queue: %d %v", code, b)
	}
	out := map[string]map[string]any{}
	for _, s := range b["subjects"].([]any) {
		subject := s.(map[string]any)
		if subject["id"] != float64(f.biology) {
			continue
		}
		for _, g := range subject["gaps"].([]any) {
			gap := g.(map[string]any)
			out[fmt.Sprintf("%v/%v", gap["topic_id"], gap["kind"])] = gap
		}
	}
	return out
}

func gapKey(topic int64, kind string) string { return fmt.Sprintf("%v/%s", float64(topic), kind) }

// ids are the ids in a JSON list of numbers or of objects with an id.
func ids(list any) []int64 {
	out := []int64{}
	items, _ := list.([]any)
	for _, v := range items {
		switch x := v.(type) {
		case float64:
			out = append(out, int64(x))
		case map[string]any:
			out = append(out, int64(x["id"].(float64)))
		}
	}
	return out
}

func TestOnlyPlatformAdminsSeeTheQueueAndAssign(t *testing.T) {
	f := newContentFixture(t)
	if code, _ := f.w.Call(f.teacher, http.MethodGet, f.queuePath, nil); code != http.StatusForbidden {
		t.Errorf("a teacher doesn't read Maple's gaps: %d", code)
	}
	teachers := fmt.Sprintf("%steachers/?class_level_id=%d&subject_id=%d", tasksPath, f.s1, f.biology)
	if code, _ := f.w.Call(f.teacher, http.MethodGet, teachers, nil); code != http.StatusForbidden {
		t.Errorf("nor who may be asked: %d", code)
	}
	code, _ := f.w.Call(f.teacher, http.MethodPost, tasksPath, map[string]any{"class_level_id": f.s1, "subject_id": f.biology,
		"topic_id": f.cells, "kind": "notes", "brief": "Write some notes please.", "assignee_id": f.teacher})
	if code != http.StatusForbidden {
		t.Errorf("nor assigns work: %d", code)
	}
	learner := f.w.Person("student", "", 0)
	if code, b := f.w.Call(learner, http.MethodGet, tasksPath, nil); code != http.StatusOK || len(b["results"].([]any)) != 0 {
		t.Errorf("anyone else reads only the tasks asked of them: %d %v", code, b)
	}
}

func TestGapsComeFromTheCoverageMatrix(t *testing.T) {
	f := newContentFixture(t)
	gaps := f.gaps()
	books := gaps[gapKey(f.cells, "books")]
	if books == nil || books["status"] != "missing" || books["assignable"] != true || fmt.Sprint(ids(books["outcomes"])) != fmt.Sprint([]int64{f.a1, f.a2}) {
		t.Fatalf("Cells has no book, for either outcome: %v", books)
	}
	if ex := gaps[gapKey(f.cells, "exercises")]; ex == nil || ex["assignable"] != false {
		t.Errorf("an exercise gap is listed, but Maple's admins write exercises: %v", ex)
	}

	// A book aligned to one outcome leaves the other; a video waiting in review and a draft worksheet are being worked
	// on; practicals don't apply to Cells.
	book := f.item("Cell textbook", "textbook", "global", "published", f.cells)
	f.align(book, "aligned", f.cells, f.a1)
	f.place(f.item("Cell video", "video", "global", "under_review", f.cells), false, f.a1)
	f.item("Cell worksheet", "worksheet", "global", "draft", f.cells)
	f.exec(`INSERT INTO coverage_exemptions (class_level_id, subject_id, topic_id, kind, reason, created_by)
		VALUES ($1, $2, $3, 'practicals', 'No practical in the syllabus', $4)`, f.s1, f.biology, f.cells, f.admin)

	gaps = f.gaps()
	books = gaps[gapKey(f.cells, "books")]
	if books == nil || books["status"] != "partial" || fmt.Sprint(ids(books["outcomes"])) != fmt.Sprint([]int64{f.a2}) {
		t.Errorf("the book covers one outcome; the other is still a gap: %v", books)
	}
	for _, kind := range []string{"videos", "assignments", "practicals"} {
		if g := gaps[gapKey(f.cells, kind)]; g != nil {
			t.Errorf("%s is no gap: %v", kind, g)
		}
	}
	if g := gaps[gapKey(f.membrane, "notes")]; g == nil || fmt.Sprint(ids(g["outcomes"])) != fmt.Sprint([]int64{f.b1}) {
		t.Errorf("Membranes needs notes for its outcome: %v", g)
	}
}

func TestAQualifiedTeacherIsAskedAndTold(t *testing.T) {
	f := newContentFixture(t)
	code, b := f.w.Call(f.admin, http.MethodGet, fmt.Sprintf("%steachers/?class_level_id=%d&subject_id=%d", tasksPath, f.s1, f.biology), nil)
	if code != http.StatusOK {
		t.Fatalf("the teachers: %d %v", code, b)
	}
	if found := ids(b["results"]); fmt.Sprint(found) != fmt.Sprint([]int64{f.teacher}) {
		t.Errorf("only the teacher Maple approved for Biology: %v", b["results"])
	}

	bad := map[string]map[string]any{
		"a teacher not approved for the subject": {"assignee_id": f.chemist},
		"a teacher still waiting for approval":   {"assignee_id": f.waiting},
		"a kind teachers don't write":            {"kind": "exercises"},
		"an unknown kind":                        {"kind": "posters"},
		"another topic's outcome":                {"outcome_ids": []int64{f.a1, f.b1}},
		"no outcomes":                            {"outcome_ids": []int64{}},
		"a brief of a word":                      {"brief": "Notes"},
		"a due date gone by":                     {"due_on": "2020-01-01"},
		"a topic of another subject":             {"topic_id": f.otherTopic},
		"a subject the class doesn't take":       {"subject_id": f.biology + 1_000_000},
	}
	for name, body := range bad {
		if code, b := f.task(body); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", name, code, b)
		}
	}

	tomorrow := time.Now().AddDate(0, 0, 1).Format("2006-01-02")
	code, b = f.task(map[string]any{"due_on": tomorrow})
	if code != http.StatusCreated {
		t.Fatalf("a task is assigned: %d %v", code, b)
	}
	if b["stage"] != "assigned" || b["due_on"] != tomorrow || b["assignee"].(map[string]any)["id"] != float64(f.teacher) ||
		fmt.Sprint(ids(b["outcomes"])) != fmt.Sprint([]int64{f.a1, f.a2}) || b["item"] != nil {
		t.Errorf("the task as assigned: %v", b)
	}
	if f.w.Notes(f.teacher, "content_task") != 1 {
		t.Errorf("the teacher is told")
	}
	if code, _ := f.task(map[string]any{"outcome_ids": []int64{f.a2}}); code != http.StatusConflict {
		t.Errorf("one open task on a topic's kind: %d", code)
	}
	if g := f.gaps()[gapKey(f.cells, "notes")]; g == nil || g["task"] == nil || g["task"].(map[string]any)["stage"] != "assigned" {
		t.Errorf("the gap shows its task: %v", g)
	}

	code, mine := f.w.Call(f.teacher, http.MethodGet, tasksPath, nil)
	if code != http.StatusOK || len(mine["results"].([]any)) != 1 {
		t.Fatalf("the teacher reads their task: %d %v", code, mine)
	}
	if code, b := f.w.Call(f.chemist, http.MethodGet, tasksPath, nil); code != http.StatusOK || len(b["results"].([]any)) != 0 {
		t.Errorf("and nobody else's: %v", b)
	}
	f.exec(`INSERT INTO coverage_exemptions (class_level_id, subject_id, topic_id, kind, reason, created_by)
		VALUES ($1, $2, NULL, 'books', 'Biology has no set book', $3)`, f.s1, f.biology, f.admin)
	if code, b := f.task(map[string]any{"kind": "books"}); code != http.StatusBadRequest {
		t.Errorf("a kind marked not applicable is never assigned: %d %v", code, b)
	}
}

func TestATaskFollowsItsItemToPublication(t *testing.T) {
	f := newContentFixture(t)
	code, task := f.task(nil)
	if code != http.StatusCreated {
		t.Fatalf("assign: %d %v", code, task)
	}
	submit := fmt.Sprintf("%s%d/submit/", tasksPath, int64(task["id"].(float64)))
	authored := func(title, kind, scope, status string, topic, by int64) string {
		id := f.item(title, kind, scope, status, topic)
		f.exec(`UPDATE resources_contentitem SET uploaded_by_id = $2 WHERE id = $1::uuid`, id, by)
		return id
	}
	refused := map[string]string{
		"someone else's item":      authored("Their notes", "notes", "global", "under_review", f.cells, f.chemist),
		"an item only they see":    authored("Draft notes", "notes", "private", "published", f.cells, f.teacher),
		"an item on another topic": authored("Membrane notes", "notes", "global", "under_review", f.membrane, f.teacher),
		"an item of another kind":  authored("Cell video", "video", "global", "under_review", f.cells, f.teacher),
	}
	for name, item := range refused {
		if code, b := f.w.Call(f.teacher, http.MethodPost, submit, map[string]any{"item_id": item}); code != http.StatusBadRequest {
			t.Errorf("%s doesn't answer the task: %d %v", name, code, b)
		}
	}

	notes := authored("Cell notes", "notes", "global", "under_review", f.cells, f.teacher)
	f.place(notes, false, f.a1, f.a2)
	if code, _ := f.w.Call(f.chemist, http.MethodPost, submit, map[string]any{"item_id": notes}); code != http.StatusNotFound {
		t.Errorf("only the teacher answers their task: %d", code)
	}
	_, mine := f.w.Call(f.teacher, http.MethodGet, tasksPath, nil)
	first := mine["results"].([]any)[0].(map[string]any)
	if c := first["candidates"].([]any); len(c) != 1 || c[0].(map[string]any)["id"] != notes {
		t.Errorf("the teacher's items that fit are offered: %v", first["candidates"])
	}

	code, b := f.w.Call(f.teacher, http.MethodPost, submit, map[string]any{"item_id": notes})
	if code != http.StatusOK || b["stage"] != "in_review" || b["item"].(map[string]any)["id"] != notes {
		t.Fatalf("the item answers the task, and waits for review: %d %v", code, b)
	}

	// Maple's reviewer asks for changes, then approves and publishes it (6c).
	f.exec(`INSERT INTO library_item_reviews (item_id, reviewer_id, reviewed_as, decision, note)
		VALUES ($1::uuid, $2, 'maple', 'changes_requested', 'Label the diagram.')`, notes, f.admin)
	f.exec(`UPDATE resources_contentitem SET publication_status = 'rejected' WHERE id = $1::uuid`, notes)
	read := func() map[string]any {
		t.Helper()
		code, b := f.w.Call(f.admin, http.MethodGet, fmt.Sprintf("%s?class_level_id=%d", tasksPath, f.s1), nil)
		if code != http.StatusOK || len(b["results"].([]any)) != 1 {
			t.Fatalf("the class's tasks: %d %v", code, b)
		}
		return b["results"].([]any)[0].(map[string]any)
	}
	if got := read(); got["stage"] != "changes_requested" || got["review"].(map[string]any)["note"] != "Label the diagram." {
		t.Errorf("changes requested, with the note: %v", got)
	}
	review := f.scalar(`INSERT INTO library_item_reviews (item_id, reviewer_id, reviewed_as, decision)
		VALUES ($1::uuid, $2, 'maple', 'approved') RETURNING id`, notes, f.admin)
	f.exec(`UPDATE resources_contentitem SET publication_status = 'published' WHERE id = $1::uuid`, notes)
	f.exec(`UPDATE library_item_placements SET approved_review_id = $2 WHERE item_id = $1::uuid`, notes, review)
	got := read()
	if got["stage"] != "published" || got["review"].(map[string]any)["decision"] != "approved" {
		t.Errorf("approved and published: %v", got)
	}
	if g := f.gaps()[gapKey(f.cells, "notes")]; g != nil {
		t.Errorf("the notes cover both outcomes, so the gap is closed: %v", g)
	}
	cancel := fmt.Sprintf("%s%d/cancel/", tasksPath, int64(got["id"].(float64)))
	if code, _ := f.w.Call(f.admin, http.MethodPost, cancel, map[string]any{"reason": "No longer needed."}); code != http.StatusConflict {
		t.Errorf("a published task isn't cancelled: %d", code)
	}

	// Archiving the item takes the task back to assigned.
	f.exec(`UPDATE resources_contentitem SET archived_at = now() WHERE id = $1::uuid`, notes)
	if got := read(); got["stage"] != "assigned" || got["item"] != nil {
		t.Errorf("an archived item no longer answers the task: %v", got)
	}
}

func TestATaskIsDeclinedOrCancelledAndKept(t *testing.T) {
	f := newContentFixture(t)
	_, task := f.task(nil)
	decline := fmt.Sprintf("%s%d/decline/", tasksPath, int64(task["id"].(float64)))
	if code, _ := f.w.Call(f.teacher, http.MethodPost, decline, map[string]any{"reason": " "}); code != http.StatusBadRequest {
		t.Errorf("declining needs a reason: %d", code)
	}
	if code, _ := f.w.Call(f.chemist, http.MethodPost, decline, map[string]any{"reason": "Not mine"}); code != http.StatusNotFound {
		t.Errorf("only the teacher declines their task: %d", code)
	}
	code, b := f.w.Call(f.teacher, http.MethodPost, decline, map[string]any{"reason": "I teach S4 only this term."})
	if code != http.StatusOK || b["stage"] != "declined" || b["closing_reason"] != "I teach S4 only this term." {
		t.Fatalf("declined with the reason: %d %v", code, b)
	}
	if f.w.Notes(f.admin, "content_task") != 1 {
		t.Errorf("who assigned it is told")
	}
	if code, _ := f.w.Call(f.teacher, http.MethodPost, decline, map[string]any{"reason": "Again"}); code != http.StatusConflict {
		t.Errorf("a closed task stays closed: %d", code)
	}

	code, again := f.task(nil)
	if code != http.StatusCreated {
		t.Fatalf("once declined, the gap is assigned again: %d %v", code, again)
	}
	cancel := fmt.Sprintf("%s%d/cancel/", tasksPath, int64(again["id"].(float64)))
	if code, _ := f.w.Call(f.teacher, http.MethodPost, cancel, map[string]any{"reason": "Not needed."}); code != http.StatusForbidden {
		t.Errorf("only an admin cancels: %d", code)
	}
	if code, b := f.w.Call(f.admin, http.MethodPost, cancel, map[string]any{"reason": " "}); code != http.StatusBadRequest {
		t.Errorf("cancelling needs a reason: %d %v", code, b)
	}
	if code, b := f.w.Call(f.admin, http.MethodPost, cancel, map[string]any{"reason": "Written in-house instead."}); code != http.StatusOK || b["stage"] != "cancelled" {
		t.Errorf("cancelled: %d %v", code, b)
	}
	if n := f.w.Notes(f.teacher, "content_task"); n != 3 {
		t.Errorf("the teacher is told of both tasks and the cancelling: %d notes", n)
	}
	code, all := f.w.Call(f.admin, http.MethodGet, fmt.Sprintf("%s?class_level_id=%d", tasksPath, f.s1), nil)
	if code != http.StatusOK || len(all["results"].([]any)) != 2 {
		t.Errorf("both are kept: %d %v", code, all)
	}
}

// A tutor who chose a subject by its examination's name is offered for the subject (acceptance audit A95).
func TestATutorOfCoreMathematicsIsOfferedForMathematics(t *testing.T) {
	f := newContentFixture(t)
	f.apply(f.w.Person("teacher", "", 0), "approved", `{"subjects": ["Art and Design"], "levels": ["lower_secondary"]}`)
	tutor := f.w.Person("teacher", "", 0)
	f.apply(tutor, "approved", `{"subjects": ["Core Mathematics"], "levels": ["lower_secondary"]}`)
	for _, name := range []string{"Mathematics", "Principal Mathematics", " core mathematics "} {
		found, err := dbgen.New(f.w.Pool).QualifiedContentTeachers(t.Context(), dbgen.QualifiedContentTeachersParams{SubjectName: name})
		if err != nil {
			t.Fatal(err)
		}
		if !slices.ContainsFunc(found, func(r dbgen.QualifiedContentTeachersRow) bool { return r.ID == tutor }) {
			t.Errorf("not offered for %q", name)
		}
	}
	found, err := dbgen.New(f.w.Pool).QualifiedContentTeachers(t.Context(), dbgen.QualifiedContentTeachersParams{SubjectName: "Physics"})
	if err != nil || slices.ContainsFunc(found, func(r dbgen.QualifiedContentTeachersRow) bool { return r.ID == tutor }) {
		t.Errorf("offered for a subject they don't teach: %v", err)
	}
}
