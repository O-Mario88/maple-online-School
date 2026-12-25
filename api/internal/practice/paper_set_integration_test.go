package practice

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

// setPaper is the mock world's paper with a teacher who can set it for a class the learner is in.
type setPaper struct {
	mockWorld
	teacher, class int64
}

func newSetPaper(t *testing.T) setPaper {
	t.Helper()
	m := newMockWorld(t)
	school := m.w.School("Paper School")
	s := setPaper{mockWorld: m, teacher: m.w.Person("teacher", "teacher", school)}
	s.class = m.w.Class(school, s.teacher)
	m.w.Enrol(s.class, m.learner)
	t.Cleanup(func() { s.exec(`DELETE FROM study_recommendations WHERE author_id = $1`, s.teacher) })
	r := chi.NewRouter()
	NewHandler(m.w.Pool, m.w.Auth.RequireUser).Mount(r)
	studyrecs.NewHandler(m.w.Pool, m.w.Auth.RequireUser, nil).Mount(r)
	m.w.Router = r
	return s
}

func (s setPaper) exec(sql string, args ...any) {
	s.w.T.Helper()
	if _, err := s.w.Pool.Exec(context.Background(), sql, args...); err != nil {
		s.w.T.Fatal(err)
	}
}

// set sets the paper for the class and returns the study's id.
func (s setPaper) set(more map[string]any) int64 {
	s.w.T.Helper()
	code, body := s.send(more)
	if code != http.StatusCreated {
		s.w.T.Fatalf("set the paper = %d %v", code, body)
	}
	return int64(body["id"].(float64))
}

func (s setPaper) send(more map[string]any) (int, map[string]any) {
	s.w.T.Helper()
	in := map[string]any{"subject": "Mathematics", "skill": "Pythagoras", "goal": "Sit the paper as in the exam", "criterion": "The paper is sat",
		"purpose": "exam_practice", "required": true, "class_id": s.class, "effort_minutes": 90,
		"resource": map[string]any{"kind": "past_paper", "ref": fmt.Sprintf("paper:%d", s.id)}}
	for k, v := range more {
		in[k] = v
	}
	return s.w.CallWithHeaders(s.teacher, http.MethodPost, "/api/v1/teacher/study-recommendations/", in,
		map[string]string{"Idempotency-Key": fmt.Sprintf("paper-%d", s.id)})
}

// standing is how the teacher reads the learner on the study.
func (s setPaper) standing(study int64) map[string]any {
	s.w.T.Helper()
	code, body := s.w.Call(s.teacher, http.MethodGet, fmt.Sprintf("/api/v1/teacher/study-recommendations/%d/outcomes/", study), nil)
	if code != http.StatusOK {
		s.w.T.Fatalf("outcomes = %d %v", code, body)
	}
	return body["learners"].([]any)[0].(map[string]any)
}

func TestAPaperSetToBeTimedIsSatOnceAndItsSolutionsWaitForTheDueDate(t *testing.T) {
	s := newSetPaper(t)
	study := s.set(map[string]any{"timed": true, "due_on": "2099-01-15"})

	_, paper := s.call(http.MethodGet, "", nil)
	rule, _ := paper["set"].(map[string]any)
	if rule == nil || rule["sat"] != false || rule["solutions_open_on"] != "2099-01-16" {
		t.Fatalf("the paper does not say how it is to be sat: %v", paper["set"])
	}
	// Practice opens each solution as it goes, so it is closed however it is asked for.
	sheet := map[string]any{"answers": map[string]int{"1": 2}, "completed": true, "mode": "practice"}
	for name, try := range map[string]func() (int, map[string]any){
		"an answer": func() (int, map[string]any) {
			return s.call(http.MethodPost, "answers/", map[string]any{"n": 1, "option": 2})
		},
		"a practice sheet": func() (int, map[string]any) { return s.call(http.MethodPost, "attempts/", sheet) },
	} {
		if code, body := try(); code != http.StatusConflict || body["code"] != "timed_only" {
			t.Fatalf("%s = %d %v", name, code, body)
		}
	}

	if code, body := s.call(http.MethodPost, "mock/", nil); code != http.StatusCreated {
		t.Fatalf("start = %d %v", code, body)
	}
	sheet["mode"] = "mock"
	for _, time := range []string{"first", "sent twice"} {
		code, done := s.call(http.MethodPost, "attempts/", sheet)
		if code != http.StatusCreated || done["correct"] != float64(1) || len(done["solutions"].([]any)) != 0 || done["solutions_open_on"] != "2099-01-16" {
			t.Fatalf("%s: submit = %d %v", time, code, done)
		}
	}
	if code, body := s.call(http.MethodPost, "mock/", nil); code != http.StatusConflict || body["code"] != "already_sat" {
		t.Errorf("sitting it again = %d %v", code, body)
	}
	if code, body := s.call(http.MethodPost, "answers/", map[string]any{"n": 2, "option": 0}); code != http.StatusConflict || body["code"] != "timed_only" {
		t.Errorf("practising before the due date = %d %v", code, body)
	}
	got := s.standing(study)
	sat, _ := got["paper"].(map[string]any)
	if got["state"] != "attempted" || sat["sittings"] != float64(1) || sat["first_percent"] != float64(33) || sat["seen_before"] != false {
		t.Errorf("the teacher reads %v %v", got["state"], sat)
	}

	// Once the due date is past, everyone may go over it.
	s.exec(`UPDATE study_recommendations SET due_on = CURRENT_DATE - 2 WHERE id = $1`, study)
	if code, body := s.call(http.MethodPost, "answers/", map[string]any{"n": 2, "option": 0}); code != http.StatusOK || body["solution"] == nil {
		t.Errorf("practising after the due date = %d %v", code, body)
	}
}

func TestPracticeLeftPartWayDoesNotOpenAPaperSetToBeTimed(t *testing.T) {
	s := newSetPaper(t)
	s.call(http.MethodPost, "answers/", map[string]any{"n": 1, "option": 2})
	study := s.set(map[string]any{"timed": true})
	_, paper := s.call(http.MethodGet, "", nil)
	if paper["resume"] != nil || s.solutionsShown() != 0 {
		t.Fatalf("the practice is still open: %v", paper["resume"])
	}
	if code, body := s.call(http.MethodPost, "mock/", nil); code != http.StatusCreated {
		t.Fatalf("start = %d %v", code, body)
	}
	// With no due date to wait for, the solutions open when it is handed in.
	code, done := s.call(http.MethodPost, "attempts/", map[string]any{"answers": map[string]int{"1": 2}, "completed": true, "mode": "mock"})
	if code != http.StatusCreated || len(done["solutions"].([]any)) != 3 || done["solutions_open_on"] != nil {
		t.Fatalf("submit = %d %v", code, done)
	}
	if sat := s.standing(study)["paper"].(map[string]any); sat["seen_before"] != true || sat["sittings"] != float64(1) {
		t.Errorf("the teacher is not told the learner had seen it: %v", sat)
	}
	var handedIn int
	if err := s.w.Pool.QueryRow(context.Background(), `SELECT count(*) FROM practice_attempts WHERE user_id = $1 AND completed`, s.learner).Scan(&handedIn); err != nil || handedIn != 1 {
		t.Errorf("the practice left part-way counts as handed in: %d %v", handedIn, err)
	}
}

func TestAPaperSetForPracticeIsFinishedByHandingItIn(t *testing.T) {
	s := newSetPaper(t)
	study := s.set(nil)
	s.call(http.MethodPost, "answers/", map[string]any{"n": 1, "option": 2})
	if got := s.standing(study); got["state"] == "attempted" {
		t.Fatal("one answer finished the paper")
	}
	s.call(http.MethodPost, "attempts/", map[string]any{"answers": map[string]int{"1": 2, "2": 2}, "completed": true})
	if got := s.standing(study); got["state"] != "attempted" || got["paper"].(map[string]any)["first_percent"] != float64(67) {
		t.Errorf("handed in = %v", got)
	}
}

func TestOneQuestionOfAPaperIsFinishedByAnsweringIt(t *testing.T) {
	s := newSetPaper(t)
	study := s.set(map[string]any{"resource": map[string]any{"kind": "past_paper", "ref": fmt.Sprintf("paper:%d", s.id), "question": "2"}})
	s.call(http.MethodPost, "answers/", map[string]any{"n": 1, "option": 2})
	if s.standing(study)["state"] == "attempted" {
		t.Fatal("another question finished it")
	}
	s.call(http.MethodPost, "answers/", map[string]any{"n": 2, "option": 2})
	if got := s.standing(study)["state"]; got != "attempted" {
		t.Errorf("state = %v", got)
	}
}

func TestOnlyAWholePaperIsSetToBeTimed(t *testing.T) {
	s := newSetPaper(t)
	question := map[string]any{"kind": "past_paper", "ref": fmt.Sprintf("paper:%d", s.id), "question": "2"}
	if code, body := s.send(map[string]any{"timed": true, "resource": question}); code != http.StatusBadRequest {
		t.Errorf("one question timed = %d %v", code, body)
	}
}

func TestAPaperSaysWhereItCameFromAndWhatMapleMayDoWithIt(t *testing.T) {
	m := newMockWorld(t)
	ctx := context.Background()
	if _, err := m.w.Pool.Exec(ctx, `UPDATE practice_papers SET label = 'sample', source = 'Written for the design', permitted_use = 'maple_original' WHERE id = $1`, m.id); err != nil {
		t.Fatal(err)
	}
	_, paper := m.call(http.MethodGet, "", nil)
	if paper["label"] != "sample" || paper["source"] != "Written for the design" || paper["permitted_use"] != "maple_original" ||
		paper["sub"] != "A sample paper for practice, not an official one. Practise the objective section." {
		t.Errorf("paper = %v %v %v %q", paper["label"], paper["source"], paper["permitted_use"], paper["sub"])
	}
	_, list := m.w.Call(m.learner, http.MethodGet, listURL, nil)
	if row := testPapers(t, list)[0]; row["label"] != "sample" || row["source"] != "Written for the design" {
		t.Errorf("listed as %v", row)
	}
	// Nobody may call a paper official without saying where it came from and by what right Maple holds it.
	for _, set := range []string{`source = ''`, `permitted_use = 'unrecorded'`, `permitted_use = 'maple_original'`} {
		if _, err := m.w.Pool.Exec(ctx, `UPDATE practice_papers SET label = 'official_uneb', source = 'UNEB', permitted_use = 'permission' WHERE id = $1`, m.id); err != nil {
			t.Fatal(err)
		}
		if _, err := m.w.Pool.Exec(ctx, `UPDATE practice_papers SET `+set+` WHERE id = $1`, m.id); err == nil {
			t.Errorf("an official paper was kept with %s", set)
		}
	}
}

func TestMaplesQuestionsAreTiedToTheirTopics(t *testing.T) {
	p := newPracticeWorld(t)
	ctx := context.Background()
	scalar := func(sql string, args ...any) (id int64) {
		t.Helper()
		if err := p.w.Pool.QueryRow(ctx, sql, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	topic := scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id)
		SELECT 'Test Bearings', 990, cl.id, s.id FROM curriculum_classlevel cl JOIN curriculum_educationlevel el ON el.id = cl.level_id
		JOIN curriculum_curriculumtrack t ON t.id = el.track_id, curriculum_subject s
		WHERE t.code = 'UG_CBC' AND cl.name = 'S1' AND s.name = 'Mathematics' ORDER BY s.id LIMIT 1 RETURNING id`)
	t.Cleanup(func() { _, _ = p.w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE id = $1`, topic) })
	question := ContentQuestion{N: 1, Text: "Which?", Options: []string{"a", "b"}, Domain: "skills", Topic: Topic{Title: "Bearings", Meta: "S1"}, Steps: []Step{},
		CurriculumTopic: &TopicRef{Class: "S1", Name: "Test Bearings"}}
	loose := question
	loose.N, loose.CurriculumTopic = 2, &TopicRef{Class: "S1", Name: "No such topic"}
	paper := ContentPaper{Board: "test-uce", Subject: "mathematics", SubjectName: "Mathematics", SubjectShort: "Math", Exam: "UCE", Year: 2024, Paper: "Paper 9",
		Section: "Section A", Minutes: 20, Label: "maple_practice", Source: "Written by Maple.", PermittedUse: "maple_original", Questions: []ContentQuestion{question, loose}}
	var id int64
	if err := pgx.BeginFunc(ctx, p.w.Pool, func(tx pgx.Tx) (err error) { id, err = Import(ctx, tx, paper); return err }); err != nil {
		t.Fatal(err)
	}
	if got := scalar(`SELECT COALESCE(topic_id, 0) FROM practice_questions WHERE paper_id = $1 AND n = 1`, id); got != topic {
		t.Errorf("question 1 is on topic %d, not %d", got, topic)
	}
	if got := scalar(`SELECT COALESCE(topic_id, 0) FROM practice_questions WHERE paper_id = $1 AND n = 2`, id); got != 0 {
		t.Errorf("a topic Maple does not hold was made up: %d", got)
	}
}
