package learnerwork

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type workWorld struct {
	w                              *testkit.World
	learner, other, teacher, class int64
	topic                          int64
	subject                        string
}

func (c workWorld) scalar(q string, args ...any) int64 {
	c.w.T.Helper()
	var id int64
	if err := c.w.Pool.QueryRow(context.Background(), q, args...).Scan(&id); err != nil {
		c.w.T.Fatalf("fixture: %v", err)
	}
	return id
}

func (c workWorld) exec(q string, args ...any) {
	c.w.T.Helper()
	if _, err := c.w.Pool.Exec(context.Background(), q, args...); err != nil {
		c.w.T.Fatalf("fixture: %v", err)
	}
}

func newWorkWorld(t *testing.T) workWorld {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	school := w.School("Work School")
	c := workWorld{w: w, teacher: w.Person("teacher", "teacher", school), learner: w.Person("student", "student", school), other: w.Person("student", "student", school)}
	c.subject = fmt.Sprintf("Work Test %d", c.learner)
	subject := c.scalar(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, c.subject)
	offered := c.scalar(`INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2) RETURNING id`, school, subject)
	level := w.ClassLevel()
	c.topic = c.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Quadratic Equations', 1, $1, $2) RETURNING id`, level, subject)
	c.class = w.Class(school, c.teacher)
	c.exec(`UPDATE classes_class SET class_level_id = $1, institution_subject_id = $2 WHERE id = $3`, level, offered, c.class)
	w.Enrol(c.class, c.learner)
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `UPDATE assessments_assessment SET topic_id = NULL WHERE topic_id = $1`, c.topic)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE id = $1`, c.topic)
		_, _ = w.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = NULL WHERE institution_subject_id = $1`, offered)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM institutions_institutionsubject WHERE id = $1`, offered)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = $1`, subject)
	})
	return c
}

// work sets a piece of work for the class, created days ago (newer work is listed first).
func (c workWorld) work(title string, published bool, createdDaysAgo int, topic bool) int64 {
	var t any
	if topic {
		t = c.topic
	}
	id := c.scalar(`INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, due_at, topic_id)
		VALUES ('assignment', 'manual_school_test', 20, now() - make_interval(days => $1), $2, 'Do it.', $3, $4, now() + interval '2 days', $5) RETURNING id`,
		createdDaysAgo, c.teacher, published, title, t)
	c.exec(`INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, id, c.class)
	return id
}

func TestALearnerSeesTheirClassWorkWithWhereTheyStand(t *testing.T) {
	c := newWorkWorld(t)
	// Listed work still open first, due or a draft, then handed-in and marked work, whatever order it was set in.
	drafted := c.work("Practical Evidence Report", true, 0, false)
	due := c.work("Activity of Integration", true, 1, true)
	handed := c.work("Formal Letter", true, 2, false)
	marked := c.work("Foundation Exercise", true, 3, true)
	c.work("Not published yet", false, 0, false)
	sub := c.scalar(`INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id) VALUES ('submitted', now() - interval '2 days', '{}', $1, $2) RETURNING id`, handed, c.learner)
	graded := c.scalar(`INSERT INTO assessments_submission (status, submitted_at, answers_data, total_score, assessment_id, student_id) VALUES ('graded', now() - interval '9 days', '{}', 17, $1, $2) RETURNING id`, marked, c.learner)
	c.exec(`INSERT INTO grading_graderecord (score, teacher_feedback, graded_at, submission_id) VALUES (17, 'Good.', now() - interval '8 days', $1)`, graded)
	c.exec(`UPDATE assessments_assessment SET due_at = now() + interval '3 days' WHERE id = $1`, drafted)
	_ = sub

	if code, body := c.w.Call(c.learner, http.MethodPut, fmt.Sprintf("/api/v1/learner/work/%d/draft/", drafted), map[string]any{"answers_data": map[string]any{"text": "My notes"}}); code != http.StatusOK || body["saved_at"] == nil {
		t.Fatalf("saving a draft: %d %v", code, body)
	}
	code, body := c.w.Call(c.learner, http.MethodGet, "/api/v1/learner/work/", nil)
	if code != http.StatusOK {
		t.Fatalf("list: %d %v", code, body)
	}
	rows, _ := body["results"].([]any)
	if len(rows) != 4 {
		t.Fatalf("the learner's published work, newest first: %v", rows)
	}
	want := []struct {
		id    int64
		state string
	}{{due, "due"}, {drafted, "draft"}, {handed, "submitted"}, {marked, "graded"}}
	for i, w := range want {
		row := rows[i].(map[string]any)
		if fmt.Sprint(row["id"]) != fmt.Sprint(w.id) || row["state"] != w.state {
			t.Errorf("row %d: %v, want %d %s", i, row, w.id, w.state)
		}
	}
	first := rows[0].(map[string]any)
	if first["subject"] != c.subject || first["topic"] != "Quadratic Equations" || first["level"] == "" || first["due_at"] == nil || fmt.Sprint(first["max_score"]) != "20" {
		t.Errorf("the work's class, subject and topic: %v", first)
	}
	c.exec(`UPDATE assessments_assessment SET builder_config = '{"curriculum": {"class_level_name": "S3", "subject_name": "Biology", "topic_name": "Respiration"}}' WHERE id = $1`, handed)
	if _, body := c.w.Call(c.learner, http.MethodGet, "/api/v1/learner/work/", nil); fmt.Sprint(body["results"].([]any)[2].(map[string]any)["topic"]) != "Respiration" {
		t.Errorf("the curriculum the teacher aligned the work to wins: %v", body["results"].([]any)[2])
	}
	if rows[1].(map[string]any)["topic"] != nil || rows[1].(map[string]any)["draft_saved_at"] == nil {
		t.Errorf("a draft without a topic: %v", rows[1])
	}
	if rows[2].(map[string]any)["submitted_at"] == nil {
		t.Errorf("handed in: %v", rows[2])
	}
	last := rows[3].(map[string]any)
	if fmt.Sprint(last["score"]) != "17" || last["marked_at"] == nil {
		t.Errorf("marked: %v", last)
	}

	if code, body := c.w.Call(c.learner, http.MethodGet, fmt.Sprintf("/api/v1/learner/work/%d/draft/", drafted), nil); code != http.StatusOK || fmt.Sprint(body["answers_data"]) != "map[text:My notes]" {
		t.Errorf("reading the draft back: %d %v", code, body)
	}
	if code, _ := c.w.Call(c.learner, http.MethodPut, fmt.Sprintf("/api/v1/learner/work/%d/draft/", handed), map[string]any{"answers_data": map[string]any{}}); code != http.StatusConflict {
		t.Errorf("a draft of handed-in work: %d", code)
	}
	if code, _ := c.w.Call(c.other, http.MethodPut, fmt.Sprintf("/api/v1/learner/work/%d/draft/", due), map[string]any{"answers_data": map[string]any{}}); code != http.StatusNotFound {
		t.Errorf("a learner outside the class: %d", code)
	}
	if code, body := c.w.Call(c.other, http.MethodGet, "/api/v1/learner/work/", nil); code != http.StatusOK || len(body["results"].([]any)) != 0 {
		t.Errorf("a learner outside the class sees none of it: %d %v", code, body)
	}
	if code, _ := c.w.Call(c.teacher, http.MethodGet, "/api/v1/learner/work/", nil); code != http.StatusForbidden {
		t.Errorf("a teacher: %d", code)
	}
}

// The Assignments page's "Up next" banner counts the steps the learner ticked in the work's own checklist; work
// whose checklist isn't started has none, and another learner's checklist is never read.
func TestWorkCarriesHowManyOfItsStepsTheLearnerHasDone(t *testing.T) {
	c := newWorkWorld(t)
	started, untouched := c.work("Designing a school garden", true, 0, true), c.work("Cell division", true, 1, false)
	const steps = `[{"key": "a", "done": true}, {"key": "b", "done": true}, {"key": "c", "done": true}, {"key": "d", "done": false}]`
	c.exec(`INSERT INTO learner_assignment_briefs (learner_user_id, ref_key, title, assessment_id, checklist_json) VALUES ($1, 'steps', 'Garden', $2, $3::jsonb)`, c.learner, started, steps)
	c.exec(`INSERT INTO learner_assignment_briefs (learner_user_id, ref_key, title, assessment_id, checklist_json) VALUES ($1, 'steps', 'Garden', $2, $3::jsonb)`, c.other, untouched, steps)

	_, body := c.w.Call(c.learner, http.MethodGet, "/api/v1/learner/work/", nil)

	rows := body["results"].([]any)
	first, second := rows[0].(map[string]any), rows[1].(map[string]any)
	if fmt.Sprint(first["steps_done"], first["steps_total"]) != "3 4" {
		t.Errorf("the learner's ticked steps: %v of %v", first["steps_done"], first["steps_total"])
	}
	if fmt.Sprint(second["steps_done"], second["steps_total"]) != "0 0" {
		t.Errorf("work the learner hasn't opened: %v of %v", second["steps_done"], second["steps_total"])
	}
}

// The list opens with what to do next: work still open by when it is due, a draft among the rest and work with no
// due date last, then handed-in work and marked work, each with the latest first.
func TestTheListOpensWithWhatIsDueNext(t *testing.T) {
	now := time.Date(2026, 12, 16, 10, 0, 0, 0, time.UTC)
	at := func(days int) *time.Time { d := now.AddDate(0, 0, days); return &d }
	work := []Work{
		{ID: 1, State: "graded", MarkedAt: at(-9)},
		{ID: 2, State: "due"},
		{ID: 3, State: "submitted", SubmittedAt: at(-4)},
		{ID: 4, State: "due", DueAt: at(2)},
		{ID: 5, State: "graded", MarkedAt: at(-1)},
		{ID: 6, State: "submitted", SubmittedAt: at(-2)},
		{ID: 7, State: "draft", DueAt: at(0)},
		{ID: 8, State: "due", DueAt: at(1)},
	}

	got := ""
	for _, w := range inListOrder(work) {
		got += fmt.Sprint(w.ID)
	}

	if got != "78426351" {
		t.Errorf("the list's order: %s", got)
	}
	if work[0].ID != 1 {
		t.Error("the work handed in is left as it was")
	}
}

// Work past its time that takes nothing late can't be handed in any more. On 1 January 2027 a learner's page still opened
// with it as what to do next.
func TestWorkThatTakesNothingLateIsClosedOnceItsTimeIsPast(t *testing.T) {
	c := newWorkWorld(t)
	closed := c.work("Closed yesterday", true, 0, false)
	late := c.work("Still taken late", true, 1, false)
	open := c.work("Due in two days", true, 2, false)
	c.exec(`UPDATE assessments_assessment SET due_at = now() - interval '1 day', builder_config = '{"allow_late": false}' WHERE id = $1`, closed)
	c.exec(`UPDATE assessments_assessment SET due_at = now() - interval '2 hours', builder_config = '{"allow_late": true}' WHERE id = $1`, late)
	c.exec(`UPDATE assessments_assessment SET builder_config = '{"allow_late": false}' WHERE id = $1`, open)

	_, body := c.w.Call(c.learner, http.MethodGet, "/api/v1/learner/work/", nil)

	got := ""
	for _, row := range body["results"].([]any) {
		work := row.(map[string]any)
		got += fmt.Sprintf("%s %v; ", work["title"], work["closed"])
	}
	if want := "Still taken late false; Due in two days false; Closed yesterday true; "; got != want {
		t.Errorf("the work a learner can still hand in comes first: %q, want %q", got, want)
	}
}

// A draft becomes the hand-in, so it too keeps nothing the server alone may say about the work (audit of 24 December
// 2026, F-07).
func TestADraftKeepsNoFieldTheServerOwns(t *testing.T) {
	c := newWorkWorld(t)
	id := c.work("Profit and loss", true, 0, false)
	code, body := c.w.Call(c.learner, http.MethodPut, fmt.Sprintf("/api/v1/learner/work/%d/draft/", id),
		map[string]any{"answers_data": map[string]any{"text": "Profit is 50%", "ai_suggested_score": 20, "avatar_key": "x.png"}})
	if code != http.StatusOK {
		t.Fatalf("saving a draft: %d %v", code, body)
	}
	answers, _ := body["answers_data"].(map[string]any)
	if answers["text"] != "Profit is 50%" || answers["ai_suggested_score"] != nil || answers["avatar_key"] != nil {
		t.Errorf("draft = %v, want the learner's text and no field the server owns", answers)
	}
	var stored int
	if err := c.w.Pool.QueryRow(context.Background(), `SELECT count(*) FROM learner_work_drafts WHERE assessment_id = $1 AND (answers_data ? 'ai_suggested_score' OR answers_data ? 'avatar_key')`, id).Scan(&stored); err != nil || stored != 0 {
		t.Errorf("stored drafts carrying a server field = %d, %v", stored, err)
	}
}
