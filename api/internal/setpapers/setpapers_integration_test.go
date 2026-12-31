package setpapers_test

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/assignmentwork"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerwork"
	"github.com/O-Mario88/maple-online-School/api/internal/learning"
	"github.com/O-Mario88/maple-online-School/api/internal/practice"
	"github.com/O-Mario88/maple-online-School/api/internal/teachergrading"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	papersURL  = "/api/v1/learner/practice-papers/"
	workURL    = "/api/v1/assessments/assessment/"
	gradingURL = "/api/v1/teacher/grading/"
)

// room is a teacher's class of two, a parent, and a paper of three multiple-choice questions (2, 1 and 1 marks, each
// right at its third option) and two written ones (4 and 5 marks).
type room struct {
	*testkit.World
	teacher, colleague, sarah, liam, parent int64
	class, paper                            int64
}

func newRoom(t *testing.T) room {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	need := w.Auth.RequireUser
	practice.NewHandler(w.Pool, need).Mount(r)
	learning.NewHandler(learning.NewPostgresStore(w.Pool), w.Ids, need).Mount(r)
	teachergrading.NewHandler(w.Pool, need).Mount(r)
	assignmentwork.NewHandler(w.Pool, need).Mount(r)
	learnerwork.NewHandler(w.Pool, need).Mount(r)
	w.Router = r
	m := room{World: w}
	school := w.School("Set Paper School")
	m.teacher, m.colleague = w.Person("teacher", "subject_teacher", school), w.Person("teacher", "subject_teacher", school)
	m.sarah, m.liam = w.Person("student", "student", school), w.Person("student", "student", school)
	m.parent = w.Person("parent", "parent", school)
	w.LinkParent(m.parent, m.sarah, "approved")
	m.class = w.Class(school, m.teacher)
	w.Enrol(m.class, m.sarah)
	w.Enrol(m.class, m.liam)
	clean := func() {
		const work = `(SELECT id FROM assessments_assessment WHERE practice_paper_id IN (SELECT id FROM practice_papers WHERE board = 'test-set'))`
		m.exec(`DELETE FROM practice_attempts WHERE paper_id IN (SELECT id FROM practice_papers WHERE board = 'test-set')`)
		m.exec(`DELETE FROM grading_graderecord WHERE submission_id IN (SELECT id FROM assessments_submission WHERE assessment_id IN ` + work + `)`)
		m.exec(`DELETE FROM assessments_submission WHERE assessment_id IN ` + work)
		m.exec(`UPDATE assessments_assessment SET practice_paper_id = NULL WHERE id IN ` + work)
		m.exec(`DELETE FROM practice_papers WHERE board = 'test-set'`)
		m.exec(`DELETE FROM curriculum_board_links WHERE board = 'test-set'`)
	}
	clean() // what a run that was cut short left behind
	t.Cleanup(clean)
	m.exec(`INSERT INTO curriculum_board_links (board, track_id, neutral) VALUES ('test-set', NULL, true)`)
	m.paper = m.id(`INSERT INTO practice_papers (board, subject, year, paper, exam, subject_name, subject_short, section, minutes, label)
		VALUES ('test-set', 'mathematics', 2025, 'Paper 1', 'UCE', 'Mathematics', 'Math', 'Section A', 60, 'maple_practice') RETURNING id`)
	for n, marks := range []int{2, 1, 1} {
		m.exec(`INSERT INTO practice_questions (paper_id, n, text, options, answer, domain, scheme, topic, marks)
			VALUES ($1, $2, 'Choose one.', ARRAY['7', '8', '10'], 2, 'skills', '{}', '{}', $3)`, m.paper, n+1, marks)
	}
	m.exec(`INSERT INTO practice_questions (paper_id, n, text, options, answer, domain, scheme, topic, kind, marks, guide) VALUES
		($1, 4, 'Find the selling price.', '{}', 0, 'skills', '{}', '{}', 'written', 4, '[{"says":"Finds the cost","marks":1},{"says":"Finds 25%","marks":2},{"says":"Adds the profit","marks":1}]'),
		($1, 5, 'Explain the graph.', '{}', 0, 'skills', '{}', '{}', 'written', 5, '[{"says":"Reads the axes","marks":2},{"says":"Explains the slope","marks":3}]')`, m.paper)
	return m
}

func (m room) exec(sql string, args ...any) {
	m.T.Helper()
	if _, err := m.Pool.Exec(context.Background(), sql, args...); err != nil {
		m.T.Fatal(err)
	}
}

func (m room) id(sql string, args ...any) int64 {
	m.T.Helper()
	var id int64
	if err := m.Pool.QueryRow(context.Background(), sql, args...).Scan(&id); err != nil {
		m.T.Fatal(err)
	}
	return id
}

func stamp(at time.Time) string { return at.UTC().Format(time.RFC3339) }

// body is the paper set for the class, open now for two hours.
func (m room) body(more map[string]any) map[string]any {
	now := time.Now()
	out := map[string]any{"title": "Mock one", "instructions": "", "is_published": true, "due_at": stamp(now.Add(2 * time.Hour)),
		"paper":          map[string]any{"id": m.paper, "timed": true, "opens_at": stamp(now.Add(-time.Minute))},
		"builder_config": map[string]any{"format": "past_paper", "school_class_ids": []int64{m.class}}}
	for k, v := range more {
		out[k] = v
	}
	return out
}

func (m room) set(more map[string]any) int64 {
	m.T.Helper()
	code, out := m.Call(m.teacher, http.MethodPost, workURL, m.body(more))
	if code != http.StatusCreated {
		m.T.Fatalf("set the paper = %d %v", code, out)
	}
	return int64(out["id"].(float64))
}

func (m room) sit(who int64, method, rest string, body any) (int, map[string]any) {
	m.T.Helper()
	return m.Call(who, method, fmt.Sprintf("%s%d/%s", papersURL, m.paper, rest), body)
}

func (m room) start(who int64) {
	m.T.Helper()
	if code, out := m.sit(who, http.MethodPost, "mock/", nil); code != http.StatusCreated {
		m.T.Fatalf("start = %d %v", code, out)
	}
}

func (m room) handIn(who int64, answers map[string]int, written map[string]string) map[string]any {
	m.T.Helper()
	code, out := m.sit(who, http.MethodPost, "attempts/", map[string]any{"mode": "mock", "completed": true, "answers": answers, "written": written})
	if code != http.StatusCreated {
		m.T.Fatalf("hand in = %d %v", code, out)
	}
	return out
}

func (m room) submission(work, who int64) int64 {
	m.T.Helper()
	return m.id(`SELECT id FROM assessments_submission WHERE assessment_id = $1 AND student_id = $2`, work, who)
}

func (m room) marking(sub int64) map[string]any {
	m.T.Helper()
	code, out := m.Call(m.teacher, http.MethodGet, fmt.Sprintf("%ssubmissions/%d/paper/", gradingURL, sub), nil)
	if code != http.StatusOK {
		m.T.Fatalf("open the paper to mark = %d %v", code, out)
	}
	return out
}

func (m room) award(who, sub int64, n int, awards ...int) (int, map[string]any) {
	m.T.Helper()
	return m.Call(who, http.MethodPut, fmt.Sprintf("%ssubmissions/%d/paper/%d/", gradingURL, sub, n), map[string]any{"awards": awards})
}

func (m room) send(sub int64, more map[string]any) (int, map[string]any) {
	m.T.Helper()
	in := map[string]any{"feedback": ""}
	for k, v := range more {
		in[k] = v
	}
	return m.Call(m.teacher, http.MethodPost, fmt.Sprintf("%ssubmissions/%d/paper/send/", gradingURL, sub), in)
}

func code(out map[string]any) string { s, _ := out["code"].(string); return s }

// Audit A48 (PP08-screen, PP09): a teacher could not set a timed paper or mark a written answer.
func TestASetPaperIsSatMarkedAndItsResultReachesTheLearner(t *testing.T) {
	m := newRoom(t)
	work := m.set(nil)
	if n := m.Notes(m.sarah, "assignment"); n != 1 {
		t.Errorf("Sarah was told %d times that the paper is set", n)
	}
	var says string
	if err := m.Pool.QueryRow(context.Background(), `SELECT body FROM inbox_notifications WHERE user_id = $1`, m.sarah).Scan(&says); err != nil || !strings.Contains(says, "open") || strings.Contains(says, "Hand it in") {
		t.Errorf("the notice does not say when the paper is open: %q %v", says, err)
	}

	// The learner's list and assignment page lead to the paper, which can't be handed in any other way.
	_, list := m.Call(m.sarah, http.MethodGet, "/api/v1/learner/work/", nil)
	if first := list["results"].([]any)[0].(map[string]any); first["paper_id"] != float64(m.paper) || first["state"] != "due" || first["max_score"] != 13.0 {
		t.Errorf("the paper on the learner's list: %v", first)
	}
	_, page := m.Call(m.sarah, http.MethodGet, fmt.Sprintf("/api/v1/learner/assignments/%d/work/", work), nil)
	if p, _ := page["paper"].(map[string]any); p == nil || p["id"] != float64(m.paper) || page["editable"] != false {
		t.Errorf("the assignment page: %v", page)
	}
	if c, out := m.Call(m.sarah, http.MethodPost, "/api/v1/assessments/submission/", map[string]any{"assessment": work, "answers_data": map[string]any{}}); c != http.StatusConflict || code(out) != "paper" {
		t.Errorf("handing the paper in as other work = %d %v", c, out)
	}

	_, paper := m.sit(m.sarah, http.MethodGet, "", nil)
	set, _ := paper["set"].(map[string]any)
	if given, _ := set["assignment"].(map[string]any); given == nil || given["id"] != float64(work) || given["open"] != true || given["timed"] != true || set["sat"] != false {
		t.Fatalf("how the paper is to be sat: %v", set)
	}
	q := paper["questions"].([]any)[3].(map[string]any)
	if q["kind"] != "written" || q["marks"] != 4.0 || q["solution"] != nil || strings.Contains(fmt.Sprint(paper), "Finds the cost") {
		t.Errorf("a written question before it is answered: %v", q)
	}
	if c, out := m.sit(m.sarah, http.MethodPost, "answers/", map[string]any{"n": 1, "option": 2, "mode": "practice"}); c != http.StatusConflict || code(out) != "timed_only" {
		t.Errorf("practising a set paper = %d %v", c, out)
	}

	m.start(m.sarah)
	if c, out := m.sit(m.sarah, http.MethodPost, "answers/", map[string]any{"n": 4, "text": "Cost = 48,000", "mode": "mock"}); c != http.StatusOK || out["solution"] != nil {
		t.Fatalf("a written answer = %d %v", c, out)
	}
	_, paper = m.sit(m.sarah, http.MethodGet, "", nil)
	if resume, _ := paper["resume"].(map[string]any); resume == nil || resume["written"].(map[string]any)["4"] != "Cost = 48,000" {
		t.Errorf("the written answer was not kept: %v", paper["resume"])
	}
	done := m.handIn(m.sarah, map[string]int{"1": 2, "2": 0, "3": 2}, map[string]string{"4": "Selling price = 60,000", "5": "  "})
	if len(done["solutions"].([]any)) != 0 || done["correct"] != 2.0 || done["total"] != 3.0 || done["to_mark"] != 1.0 {
		t.Errorf("the hand-in: %v", done)
	}
	if n := m.Notes(m.teacher, "submission"); n != 1 {
		t.Errorf("the teacher was told %d times", n)
	}
	if c, out := m.sit(m.sarah, http.MethodPost, "mock/", nil); c != http.StatusConflict || code(out) != "already_sat" {
		t.Errorf("sitting it again = %d %v", c, out)
	}

	sub := m.submission(work, m.sarah)
	view := m.marking(sub)
	if view["maple_marks"] != 3.0 || view["total_marks"] != 13.0 || view["to_mark"] != 1.0 || view["left_marks"] != 4.0 || view["name"] != "UCE Mathematics 2025, Paper 1" {
		t.Fatalf("the paper to mark: %v", view)
	}
	answers := view["answers"].([]any)
	if a := answers[0].(map[string]any); len(answers) != 2 || a["n"] != 4.0 || a["answer"] != "Selling price = 60,000" || len(a["guide"].([]any)) != 3 || a["awards"] != nil {
		t.Errorf("the answers to mark: %v", answers)
	}
	if c, out := m.Call(m.teacher, http.MethodGet, fmt.Sprintf("%ssubmissions/%d/paper/", gradingURL, sub), nil); c != http.StatusOK || !leftBlank(out, 5) {
		t.Errorf("the teacher is not shown the question left blank = %d %v", c, out)
	}
	if c, out := m.send(sub, nil); c != http.StatusConflict || code(out) != "to_mark" {
		t.Errorf("sending an unfinished result = %d %v", c, out)
	}
	for name, try := range map[string][]int{"too few lines": {1}, "more than a line carries": {1, 3, 1}, "less than nothing": {-1, 2, 1}} {
		if c, _ := m.award(m.teacher, sub, 4, try...); c != http.StatusBadRequest {
			t.Errorf("%s = %d", name, c)
		}
	}
	if c, _ := m.award(m.colleague, sub, 4, 1, 2, 1); c != http.StatusNotFound {
		t.Errorf("a colleague marked it: %d", c)
	}
	if c, _ := m.award(m.teacher, sub, 5, 2, 3); c != http.StatusBadRequest {
		t.Errorf("a blank answer was given marks: %d", c)
	}
	if c, out := m.Call(m.teacher, http.MethodPut, fmt.Sprintf("%ssubmissions/%d/", gradingURL, sub), map[string]any{"score": 13, "feedback": ""}); c != http.StatusConflict || code(out) != "paper" {
		t.Errorf("one mark for the whole paper = %d %v", c, out)
	}
	c, out := m.award(m.teacher, sub, 4, 1, 1, 1)
	if c != http.StatusOK || out["teacher_marks"] != 3.0 || out["to_mark"] != 0.0 || out["left_marks"] != 0.0 {
		t.Fatalf("mark an answer = %d %v", c, out)
	}
	if n := m.Notes(m.sarah, "grade"); n != 0 {
		t.Error("the learner was told before the result was sent")
	}
	for range 2 {
		if c, out := m.send(sub, map[string]any{"feedback": "Show the 25% first."}); c != http.StatusOK || out["score"] != 6.0 {
			t.Fatalf("send the result = %d %v", c, out)
		}
	}
	if a, b := m.Notes(m.sarah, "grade"), m.Notes(m.parent, "grade"); a != 1 || b != 1 {
		t.Errorf("the result was told %d and %d times", a, b)
	}
	// A mark changed after it was sent is the learner's only when it is sent again, with a reason.
	m.award(m.teacher, sub, 4, 1, 2, 1)
	if v := m.marking(sub); v["sent_score"] != 6.0 || v["changed"] != true {
		t.Errorf("the changed paper: %v", v)
	}
	if c, out := m.send(sub, nil); c != http.StatusBadRequest || code(out) != "reason" {
		t.Errorf("a correction without a reason = %d %v", c, out)
	}
	if c, out := m.send(sub, map[string]any{"reason": "The 25% is in the margin."}); c != http.StatusOK || out["score"] != 7.0 {
		t.Errorf("the correction = %d %v", c, out)
	}
}

func TestASetPaperOpensAndClosesOnTheServersClock(t *testing.T) {
	m := newRoom(t)
	now := time.Now()
	paper := func(timed bool, opens time.Time) map[string]any {
		return map[string]any{"id": m.paper, "timed": timed, "opens_at": stamp(opens)}
	}
	work := m.set(map[string]any{"paper": paper(true, now.Add(time.Hour)), "due_at": stamp(now.Add(3 * time.Hour))})
	if c, out := m.sit(m.sarah, http.MethodPost, "mock/", nil); c != http.StatusConflict || code(out) != "not_open" {
		t.Fatalf("starting before it opens = %d %v", c, out)
	}
	// Twenty minutes before it closes, twenty minutes are left of the paper's sixty.
	m.exec(`UPDATE assessments_assessment SET opens_at = now() - interval '2 hours', due_at = now() + interval '20 minutes' WHERE id = $1`, work)
	c, out := m.sit(m.sarah, http.MethodPost, "mock/", nil)
	if left, _ := out["seconds_left"].(float64); c != http.StatusCreated || left < 1190 || left > 1200 {
		t.Fatalf("starting late = %d %v", c, out)
	}
	m.sit(m.sarah, http.MethodPost, "answers/", map[string]any{"n": 1, "option": 2, "mode": "mock"})
	m.sit(m.sarah, http.MethodPost, "answers/", map[string]any{"n": 4, "text": "Half done", "mode": "mock"})

	// It closes with the paper open: what was kept in time is handed in, with nobody pressing anything.
	m.exec(`UPDATE assessments_assessment SET due_at = now() - interval '5 minutes' WHERE id = $1`, work)
	m.exec(`UPDATE practice_attempts SET ends_at = now() - interval '5 minutes' WHERE user_id = $1`, m.sarah)
	for range 2 {
		if _, err := practice.CloseSetPapers(context.Background(), m.Pool); err != nil {
			t.Fatal(err)
		}
	}
	sub := m.submission(work, m.sarah)
	if v := m.marking(sub); v["maple_marks"] != 2.0 || v["answers"].([]any)[0].(map[string]any)["answer"] != "Half done" {
		t.Errorf("what was handed in at the bell: %v", v)
	}
	if m.id(`SELECT count(*) FROM assessments_submission WHERE assessment_id = $1`, work) != 1 {
		t.Error("the learner who never opened it was handed in too, or Sarah twice")
	}
	// Closed, its answers and guide are open to everybody, and it can be practised.
	c, out = m.sit(m.liam, http.MethodPost, "answers/", map[string]any{"n": 4, "text": "60,000", "mode": "practice"})
	if c != http.StatusOK || !strings.Contains(fmt.Sprint(out["solution"]), "Finds the cost") {
		t.Errorf("practising the closed paper = %d %v", c, out)
	}
}

func TestAPaperOfMultipleChoiceIsMarkedAsItIsHandedIn(t *testing.T) {
	m := newRoom(t)
	m.exec(`DELETE FROM practice_questions WHERE paper_id = $1 AND kind = 'written'`, m.paper)
	work := m.set(map[string]any{"paper": map[string]any{"id": m.paper, "timed": false, "opens_at": stamp(time.Now().Add(-time.Minute))}})
	c, out := m.sit(m.sarah, http.MethodPost, "mock/", nil)
	if left, _ := out["seconds_left"].(float64); c != http.StatusCreated || left < 7100 {
		t.Fatalf("an untimed paper is open until it closes: %d %v", c, out)
	}
	m.handIn(m.sarah, map[string]int{"1": 2, "2": 2}, nil)
	var score float64
	if err := m.Pool.QueryRow(context.Background(), `SELECT g.score::float8 FROM grading_graderecord g WHERE g.submission_id = $1`, m.submission(work, m.sarah)).Scan(&score); err != nil || score != 3 {
		t.Errorf("the mark = %v %v", score, err)
	}
	if a, b := m.Notes(m.parent, "grade"), m.Notes(m.teacher, "submission"); a != 1 || b != 0 {
		t.Errorf("told: the parent %d, the teacher %d", a, b)
	}
}

func TestAPaperIsSetOnlyAsItCanBeSat(t *testing.T) {
	m := newRoom(t)
	now := time.Now()
	empty := m.id(`INSERT INTO practice_papers (board, subject, year, paper, exam, subject_name, subject_short, section, minutes)
		VALUES ('test-set', 'mathematics', 2024, 'Paper 1', 'UCE', 'Mathematics', 'Math', 'Section A', 60) RETURNING id`)
	t.Cleanup(func() { m.exec(`DELETE FROM practice_papers WHERE id = $1`, empty) })
	paper := func(id int64, timed bool, opens time.Time) map[string]any {
		return map[string]any{"id": id, "timed": timed, "opens_at": stamp(opens)}
	}
	for name, more := range map[string]map[string]any{
		"a paper with no questions":       {"paper": paper(empty, true, now)},
		"a paper Maple hasn't":            {"paper": paper(1<<40, true, now)},
		"no closing time":                 {"due_at": nil},
		"closing before it opens":         {"paper": paper(m.paper, false, now.Add(3*time.Hour))},
		"less time than the paper takes":  {"paper": paper(m.paper, true, now), "due_at": stamp(now.Add(30 * time.Minute))},
		"a class of another curriculum's": {"title": "other"},
	} {
		if name == "a class of another curriculum's" {
			m.exec(`UPDATE practice_papers SET curriculum_neutral = false, curriculum_id = (SELECT id FROM curriculum_curriculumtrack WHERE code = 'KE_KICD_CBE') WHERE id = $1`, m.paper)
		}
		if c, out := m.Call(m.teacher, http.MethodPost, workURL, m.body(more)); c != http.StatusBadRequest {
			t.Errorf("%s = %d %v", name, c, out)
		}
		m.exec(`UPDATE practice_papers SET curriculum_neutral = true, curriculum_id = NULL WHERE id = $1`, m.paper)
	}

	// A draft may still lack its times, and is published with them.
	code1, draft := m.Call(m.teacher, http.MethodPost, workURL, m.body(map[string]any{"is_published": false, "due_at": nil, "paper": map[string]any{"id": m.paper, "timed": true}}))
	if code1 != http.StatusCreated || draft["paper"].(map[string]any)["id"] != float64(m.paper) || draft["max_score"] != "13.00" {
		t.Fatalf("a draft = %d %v", code1, draft)
	}
	at := fmt.Sprintf("%s%d/", workURL, int64(draft["id"].(float64)))
	if c, out := m.Call(m.teacher, http.MethodPatch, at, m.body(nil)); c != http.StatusOK || out["is_published"] != true {
		t.Fatalf("publish it = %d %v", c, out)
	}

	// Once somebody has started, how it is sat stays; it can still close later, and their clock follows.
	m.start(m.sarah)
	if c, out := m.Call(m.teacher, http.MethodPatch, at, m.body(map[string]any{"paper": paper(m.paper, false, now)})); c != http.StatusConflict || code(out) != "started" {
		t.Errorf("changing a paper being sat = %d %v", c, out)
	}
	m.exec(`UPDATE assessments_assessment SET due_at = now() + interval '10 minutes' WHERE practice_paper_id = $1`, m.paper)
	m.exec(`UPDATE practice_attempts SET ends_at = now() + interval '10 minutes' WHERE user_id = $1`, m.sarah)
	var opens time.Time
	if err := m.Pool.QueryRow(context.Background(), `SELECT opens_at FROM assessments_assessment WHERE practice_paper_id = $1`, m.paper).Scan(&opens); err != nil {
		t.Fatal(err)
	}
	if c, out := m.Call(m.teacher, http.MethodPatch, at, m.body(map[string]any{"paper": paper(m.paper, true, opens), "due_at": stamp(now.Add(4 * time.Hour))})); c != http.StatusOK {
		t.Fatalf("closing it later = %d %v", c, out)
	}
	if left := m.id(`SELECT extract(epoch FROM ends_at - now())::bigint FROM practice_attempts WHERE user_id = $1`, m.sarah); left < 3500 || left > 3600 {
		t.Errorf("Sarah has %d seconds, not the paper's hour", left)
	}
	// Once it has closed its answers are open, so it can't open again.
	m.exec(`UPDATE assessments_assessment SET due_at = now() - interval '1 hour', opens_at = now() - interval '3 hours' WHERE practice_paper_id = $1`, m.paper)
	if err := m.Pool.QueryRow(context.Background(), `SELECT opens_at FROM assessments_assessment WHERE practice_paper_id = $1`, m.paper).Scan(&opens); err != nil {
		t.Fatal(err)
	}
	if c, out := m.Call(m.teacher, http.MethodPatch, at, m.body(map[string]any{"paper": paper(m.paper, true, opens)})); c != http.StatusConflict || code(out) != "closed" {
		t.Errorf("opening a closed paper again = %d %v", c, out)
	}
}

// Audit A58: ten free papers a month are a learner's own practice; the one their teacher set is school work.
func TestASetPaperUsesNoneOfTheFreePlansPapers(t *testing.T) {
	m := newRoom(t)
	plan, paper := access.NewPostgresStore(m.Pool), strconv.FormatInt(m.paper, 10)
	use, _, err := plan.OpenFree(t.Context(), m.sarah, "paper", paper, time.Now())
	if err != nil || len(use.Paper) != 1 || len(use.SetPapers) != 0 {
		t.Fatalf("before it is set it is one of the ten: %+v %v", use, err)
	}
	m.exec(`DELETE FROM access_free_opens WHERE user_id = $1`, m.sarah)
	m.set(nil)
	use, opened, err := plan.OpenFree(t.Context(), m.sarah, "paper", paper, time.Now())
	if err != nil || !opened || len(use.Paper) != 0 || !slices.Contains(use.SetPapers, paper) {
		t.Errorf("once set it opens and counts for nothing: %+v %v %v", use, opened, err)
	}
}

func TestAWithdrawnPaperIsNoLongerOwed(t *testing.T) {
	m := newRoom(t)
	work := m.set(nil)
	m.start(m.sarah)
	if c, _ := m.Call(m.teacher, http.MethodPost, fmt.Sprintf("%s%d/withdraw/", workURL, work), map[string]any{"reason": "Wrong paper."}); c != http.StatusNoContent {
		t.Fatalf("withdraw = %d", c)
	}
	m.handIn(m.sarah, map[string]int{"1": 2}, nil)
	if m.id(`SELECT count(*) FROM assessments_submission WHERE assessment_id = $1`, work) != 0 {
		t.Error("a withdrawn paper was handed in")
	}
	_, list := m.Call(m.sarah, http.MethodGet, "/api/v1/learner/work/", nil)
	if slices.ContainsFunc(list["results"].([]any), func(x any) bool { return x.(map[string]any)["id"] == float64(work) }) {
		t.Error("a withdrawn paper is still on the learner's list")
	}
}

// leftBlank says whether the sheet lists question n with nothing written and no marks, and waits for none.
func leftBlank(sheet map[string]any, n float64) bool {
	answers, _ := sheet["answers"].([]any)
	for _, a := range answers {
		if q, _ := a.(map[string]any); q["n"] == n {
			return q["answer"] == "" && q["awards"] == nil && sheet["to_mark"] == 1.0
		}
	}
	return false
}
