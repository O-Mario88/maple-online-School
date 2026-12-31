package classsquads

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

// analytics stands in for the Python service: it answers what it is told to and keeps what it was sent.
type analytics struct {
	answer string
	sent   string
	asked  int
}

func (a *analytics) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(r.Body)
	a.sent, a.asked = string(body), a.asked+1
	if r.URL.Path != "/v1/squads/groups" || a.answer == "" {
		w.WriteHeader(http.StatusInternalServerError)
		return
	}
	_, _ = io.WriteString(w, a.answer)
}

type proposal struct {
	name, why string
	learners  int
}

// suggestWorld is the making world with four learners in the class and an analytics service to ask.
func suggestWorld(t *testing.T) (makingWorld, *analytics, func(who int64, method string, topic int64, size int) (int, []proposal, map[string]any)) {
	t.Helper()
	m, py := newMakingWorld(t), &analytics{}
	m.w.Enrol(m.class, m.outsider)
	server := httptest.NewServer(py)
	t.Cleanup(server.Close)
	r := chi.NewRouter()
	NewHandler(m.w.Pool, m.w.Auth.RequireUser).WithSquadChat(true).WithAnalytics(server.URL).Mount(r)
	m.w.Router = r
	return m, py, func(who int64, method string, topic int64, size int) (int, []proposal, map[string]any) {
		code, body := m.w.Call(who, http.MethodPost, "/api/v1/class-squads/groups/suggest/",
			map[string]any{"class_id": m.class, "method": method, "topic_id": topic, "max_members": size})
		var out []proposal
		groups, _ := body["groups"].([]any)
		for _, x := range groups {
			g := x.(map[string]any)
			out = append(out, proposal{g["name"].(string), g["why"].(string), len(g["learner_ids"].([]any))})
		}
		return code, out, body
	}
}

func (m makingWorld) level(learner, outcome int64, level string) {
	m.t.Helper()
	if _, err := m.w.Pool.Exec(context.Background(), `INSERT INTO competency_evidence (learner_id, competency_id, level, source_kind, source_id)
		VALUES ($1, $2, $3, 'activity_of_integration', 1)`, learner, outcome, level); err != nil {
		m.t.Fatal(err)
	}
	m.t.Cleanup(func() {
		_, _ = m.w.Pool.Exec(context.Background(), `DELETE FROM competency_evidence WHERE learner_id = $1`, learner)
	})
}

// Edwin, 24 December 2026: "Receive Python-generated grouping suggestions".
func TestPythonSuggestsHowAClassCouldBeSharedOut(t *testing.T) {
	m, py, suggest := suggestWorld(t)
	m.level(m.amina, m.outcomes[0], "further_practice")
	m.level(m.amina, m.outcomes[0], "demonstrating")
	m.level(m.joel, m.outcomes[0], "further_practice")
	py.answer = fmt.Sprintf(`{"rule_version":"r","groups":[
		{"learners":[0,1],"basis":"mixed","focus":%d,"shown":1,"needs":1,"unassessed":0},
		{"learners":[2,3],"basis":"mixed","focus":null,"shown":0,"needs":0,"unassessed":2}]}`, m.outcomes[0])

	code, groups, body := suggest(m.teacher, "recommended", m.topic, 2)
	if code != http.StatusOK || len(groups) != 2 || body["by"] != "python-rules" {
		t.Fatalf("a suggestion = %d %v", code, body)
	}
	if groups[0].name != "Profit and loss 1" || groups[1].name != "Profit and loss 2" {
		t.Errorf("the squads are called %q and %q", groups[0].name, groups[1].name)
	}
	if !strings.Contains(groups[0].why, "1 of these 2 has shown “Work out a profit” and 1 needs more practice on it") {
		t.Errorf("the first squad's reason is %q", groups[0].why)
	}
	if !strings.Contains(groups[1].why, "None of these learners has assessed work on this topic yet") {
		t.Errorf("the second squad's reason is %q", groups[1].why)
	}

	// Python is sent numbers: no name, no account's id; and only each learner's latest level.
	var sent struct {
		Learners []struct {
			Ref    int               `json:"ref"`
			Levels map[string]string `json:"levels"`
		} `json:"learners"`
	}
	if err := json.Unmarshal([]byte(py.sent), &sent); err != nil || len(sent.Learners) != 4 {
		t.Fatalf("Python was sent %s", py.sent)
	}
	latest := map[string]int{}
	for i, l := range sent.Learners {
		if l.Ref != i {
			t.Errorf("learner %d was sent as %d", i, l.Ref)
		}
		latest[l.Levels[fmt.Sprint(m.outcomes[0])]]++
	}
	if latest["demonstrating"] != 1 || latest["further_practice"] != 1 || latest[""] != 2 {
		t.Errorf("Python was sent the levels %v", latest)
	}
	// Nothing is stored until the teacher confirms.
	var squads int
	if err := m.w.Pool.QueryRow(context.Background(), `SELECT count(*)::int FROM study_squads WHERE class_id = $1`, m.class).Scan(&squads); err != nil || squads != 1 {
		t.Errorf("the class has %d squads after a suggestion, want the one it had (%v)", squads, err)
	}
}

func TestASuggestionNeverRestsOnAnAnswerThatMakesNoSense(t *testing.T) {
	m, py, suggest := suggestWorld(t)
	for what, answer := range map[string]string{
		"no answer":         "",
		"a learner twice":   `{"groups":[{"learners":[0,1],"basis":"gaps"},{"learners":[1,2],"basis":"gaps"}]}`,
		"a learner missing": `{"groups":[{"learners":[0,1],"basis":"gaps"}]}`,
		"a stranger":        `{"groups":[{"learners":[0,1],"basis":"gaps"},{"learners":[2,9],"basis":"gaps"}]}`,
		"too many together": `{"groups":[{"learners":[0,1,2,3],"basis":"gaps"}]}`,
		"nonsense":          `[]`,
	} {
		py.answer = answer
		code, groups, body := suggest(m.teacher, "gaps", m.topic, 2)
		if code != http.StatusOK || body["by"] != "even" || len(groups) != 2 || groups[0].learners != 2 || groups[1].learners != 2 {
			t.Errorf("%s = %d %v", what, code, body)
			continue
		}
		if !strings.Contains(groups[0].why, "could not compare") {
			t.Errorf("%s: the teacher is told %q", what, groups[0].why)
		}
	}
	// Chance needs nobody's work.
	py.asked = 0
	for _, method := range []string{"random", "project"} {
		if code, groups, _ := suggest(m.teacher, method, m.topic, 3); code != http.StatusOK || len(groups) != 2 {
			t.Errorf("%s = %d %v", method, code, groups)
		}
	}
	if py.asked != 0 {
		t.Errorf("Python was asked %d times to share a class out by chance", py.asked)
	}
}

func TestOnlyTheClassesTeacherAsksForSuggestions(t *testing.T) {
	m, _, suggest := suggestWorld(t)
	for _, who := range []int64{m.head, m.amina} {
		if code, _, _ := suggest(who, "mixed", m.topic, 2); code != http.StatusNotFound {
			t.Errorf("somebody else asks = %d, want 404", code)
		}
	}
	for what, bad := range map[string]struct {
		method string
		topic  int64
		size   int
	}{"an unknown method": {"attainment", m.topic, 2}, "manual": {"manual", m.topic, 2}, "another topic": {"mixed", m.topic + 9999, 2}, "one in each": {"mixed", m.topic, 1}, "thirteen in each": {"mixed", m.topic, 13}} {
		if code, _, body := suggest(m.teacher, bad.method, bad.topic, bad.size); code != http.StatusBadRequest {
			t.Errorf("%s = %d %v, want 400", what, code, body)
		}
	}
	// A name the class already has is passed over.
	if code, body := m.make(m.teacher, m.wanted("profit and loss 1", m.amina, m.joel)); code != http.StatusCreated {
		t.Fatalf("make a squad = %d %v", code, body)
	}
	if _, groups, _ := suggest(m.teacher, "random", m.topic, 2); len(groups) != 2 || groups[0].name != "Profit and loss 2" || groups[1].name != "Profit and loss 3" {
		t.Errorf("the squads are called %v", groups)
	}
	// Three learners can't be shared out in twos: somebody would be alone.
	if _, err := m.w.Pool.Exec(context.Background(), `UPDATE classes_classenrollment SET status = 'withdrawn' WHERE enrolled_class_id = $1 AND student_id = $2`, m.class, m.outsider); err != nil {
		t.Fatal(err)
	}
	if code, _, body := suggest(m.teacher, "random", m.topic, 2); code != http.StatusBadRequest || !strings.Contains(said(body), "alone") {
		t.Errorf("three learners in twos = %d %v, want 400", code, body)
	}
}

// Audit S01: "Verify exact outcome, reason, workload and no silent enrolment", with a private alternative that exists.
func TestASuggestionSaysTheWorkEachLearnerHasAndWhatElseThereIs(t *testing.T) {
	m, py, suggest := suggestWorld(t)
	ctx := context.Background()
	py.answer = `{"rule_version":"r","groups":[{"learners":[0,1],"basis":"even"},{"learners":[2,3],"basis":"even"}]}`
	if _, _, body := suggest(m.teacher, "recommended", m.topic, 2); body["alternative"] != nil || len(body["outcomes"].([]any)) != 2 {
		t.Errorf("with no exercise on the topic = %v, and an alternative that does not exist is never named", body)
	}
	var exercise, rec int64
	if err := m.w.Pool.QueryRow(ctx, `INSERT INTO exercises (title, curriculum_version_id, class_level_id, subject_id, topic_id, difficulty, origin, institution_id, status, published_at)
		SELECT 'Tuck shop profits', (SELECT min(id) FROM curriculum_curriculumversion), t.class_level_id, t.subject_id, t.id, 'foundation', 'school', $2, 'published', now()
		  FROM curriculum_topic t WHERE t.id = $1 RETURNING id`, m.topic, m.school).Scan(&exercise); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = m.w.Pool.Exec(ctx, `DELETE FROM exercises WHERE id = $1`, exercise) })
	if err := m.w.Pool.QueryRow(ctx, `INSERT INTO study_recommendations (author_id, idempotency_key, subject, skill, goal, criterion, purpose, required, resource_kind, resource_title, effort_minutes)
		VALUES ($1, 'squad-workload', 'Mathematics', 'Profit', 'Work out a profit', 'Alone', 'support', true, 'other', 'Reading', 25) RETURNING id`, m.teacher).Scan(&rec); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = m.w.Pool.Exec(ctx, `DELETE FROM study_recommendations WHERE id = $1`, rec) })
	if _, err := m.w.Pool.Exec(ctx, `INSERT INTO study_recommendation_recipients (recommendation_id, learner_id) VALUES ($1, $2)`, rec, m.joel); err != nil {
		t.Fatal(err)
	}
	_, _, body := suggest(m.teacher, "recommended", m.topic, 2)
	if alone, _ := body["alternative"].(map[string]any); alone == nil || alone["title"] != "Tuck shop profits" {
		t.Errorf("the alternative = %v", body["alternative"])
	}
	for _, x := range body["groups"].([]any) {
		g := x.(map[string]any)
		for i, who := range g["learner_ids"].([]any) {
			want := 0.0
			if int64(who.(float64)) == m.joel {
				want = 25
			}
			if got := g["workload_minutes"].([]any)[i]; got != want {
				t.Errorf("learner %v has %v minutes under way, want %v", who, got, want)
			}
		}
	}
	var made int
	if err := m.w.Pool.QueryRow(ctx, `SELECT count(*) FROM study_squad_members WHERE user_id = ANY($1)`, []int64{m.amina, m.joel, m.ruth, m.outsider}).Scan(&made); err != nil || made != 0 {
		t.Errorf("a suggestion put %d learners in squads (%v)", made, err)
	}
}
