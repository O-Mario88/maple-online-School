package teachergrading

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/markassist"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// newNotebooks is the audit brief's lesson: the right profit, divided by sales instead of cost, on a rubric of two.
func newNotebooks(t *testing.T) (markWorld, *markassist.Fixture) {
	t.Helper()
	m := newMarkWorld(t)
	provider := &markassist.Fixture{Answer: markassist.FullMarks}
	r := chi.NewRouter()
	NewHandler(m.Pool, m.Auth.RequireUser).WithAssistant(markassist.New(m.Pool, provider)).Mount(r)
	m.Router = r
	m.id(`UPDATE accounts_user SET full_name = 'Joel Mugisha' WHERE id = $1 RETURNING id`, m.learners[0])
	m.id(`UPDATE assessments_submission SET answers_data = '{"solution": "Joel: 5,000 / 30,000 x 100 = 16.67%", "final_answer": "16.67%"}' WHERE id = $1 RETURNING id`, m.subs[0])
	m.id(`INSERT INTO assessment_rubric_lines (assessment_id, position, name, weight, levels) VALUES ($1, 1, 'Costs and profit', 60, 4) RETURNING id`, m.work)
	m.id(`INSERT INTO assessment_rubric_lines (assessment_id, position, name, weight, levels) VALUES ($1, 2, 'Percentage profit', 40, 4) RETURNING id`, m.work)
	return m, provider
}

func (m markWorld) row(sub int64) map[string]any {
	m.T.Helper()
	_, page := m.Call(m.teacher, http.MethodGet, fmt.Sprintf("/api/v1/teacher/grading/?assignment=%d", m.work), nil)
	for _, s := range page["submissions"].([]any) {
		if row := s.(map[string]any); int64(row["id"].(float64)) == sub {
			return row
		}
	}
	m.T.Fatalf("hand-in %d is not in the queue", sub)
	return nil
}

func (m markWorld) answered(sub int64) (row, suggestion map[string]any) {
	m.T.Helper()
	for range 100 {
		row = m.row(sub)
		if suggestion, _ = row["suggestion"].(map[string]any); suggestion != nil && suggestion["status"] != "pending" {
			return row, suggestion
		}
		time.Sleep(20 * time.Millisecond)
	}
	m.T.Fatal("no answer came")
	return nil, nil
}

func TestAWrongSuggestionOnAnAssignmentIsRejectedAndNeverPosted(t *testing.T) {
	m, provider := newNotebooks(t)
	path := m.path(m.subs[0], "suggestion/")
	for who, user := range map[string]int64{"another teacher": m.other, "the learner": m.learners[0]} {
		if code, _ := m.Call(user, http.MethodPost, path, nil); code != http.StatusNotFound && code != http.StatusForbidden {
			t.Errorf("%s asking = %d", who, code)
		}
	}
	if code, body := m.Call(m.teacher, http.MethodPost, path, nil); code != http.StatusAccepted || len(provider.Sent()) > 1 {
		t.Fatalf("ask = %d %v", code, body)
	}
	row, suggestion := m.answered(m.subs[0])
	if row["status"] != "ai_scored" || row["suggested_score"] != 20.0 || row["graded_at"] != nil {
		t.Errorf("the queue reads %v %v %v", row["status"], row["suggested_score"], row["graded_at"])
	}
	if n := m.id(`SELECT count(*) FROM grading_graderecord WHERE submission_id = $1`, m.subs[0]); n != 0 || m.notices(m.learners[0]) != 0 {
		t.Error("the suggestion was posted")
	}
	sent, err := json.Marshal(provider.Sent()[0])
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(sent), "Joel") || !strings.Contains(string(sent), "16.67%") {
		t.Errorf("sent %s", sent)
	}
	code, out := m.mark(m.subs[0], map[string]any{"score": 12, "feedback": "Divide by the cost.", "rubric_scores": map[string]int{"c1": 12, "c2": 0},
		"suggestion": map[string]any{"id": suggestion["id"], "rejected": true}})
	if code != http.StatusOK || out["score"] != 12.0 {
		t.Fatalf("mark = %d %v", code, out)
	}
	if n := m.id(`SELECT count(*) FROM marking_assists WHERE submission_id = $1 AND decision = 'rejected' AND final_marks = '{"c1": 12, "c2": 0}'`, m.subs[0]); n != 1 {
		t.Error("the rejection is not on record")
	}
	if row := m.row(m.subs[0]); row["status"] != "graded" || row["score"] != 12.0 {
		t.Errorf("the queue reads %v %v", row["status"], row["score"])
	}
}

// A hand-in that changed after it was read is not shown marks for what it used to say.
func TestAnOldSuggestionIsNotShownBesideNewAnswers(t *testing.T) {
	m, _ := newNotebooks(t)
	m.Call(m.teacher, http.MethodPost, m.path(m.subs[0], "suggestion/"), nil)
	m.answered(m.subs[0])
	m.id(`UPDATE assessments_submission SET answers_data = '{"final_answer": "20%"}' WHERE id = $1 RETURNING id`, m.subs[0])
	if row := m.row(m.subs[0]); row["suggestion"] != nil || row["suggested_score"] != nil || row["status"] != "needs_review" {
		t.Errorf("the queue reads %v %v %v", row["status"], row["suggested_score"], row["suggestion"])
	}
}

// Typed work is also kept as a document of the same words, which is no photo the assistant couldn't read.
func TestOnlyWhatTheAssistantCannotReadIsNamedAsUnread(t *testing.T) {
	typed := `"text": "5,000 / 25,000\n\nFinal answer: 20%", "solution": "5,000 / 25,000", "final_answer": "20%", "filename": "Solution.docx"`
	document := `{"key": "solution", "name": "Solution.docx", "kind": "text"}`
	for _, tc := range []struct {
		name, answers string
		unread, lines int
	}{
		{"typed", `{` + typed + `, "files": [` + document + `]}`, 0, 2},
		{"typed, with a page photographed", `{` + typed + `, "files": [` + document + `, {"key": "scans", "name": "Pages.pdf", "kind": "image"}]}`, 1, 2},
		{"typed, with a document sent", `{` + typed + `, "files": [` + document + `, {"key": "upload-4", "name": "Report.pdf", "kind": "text"}]}`, 1, 2},
		{"typed, with a graph drawn", `{` + typed + `, "graph": "/api/v1/site/assets/graph.png", "files": [` + document + `]}`, 1, 2},
		{"one file handed in", `{"filename": "work.jpg"}`, 1, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := assistWork(dbgen.AssignmentForAssistRow{AnswersData: []byte(tc.answers)}, nil, 20)
			if len(got.Unread) != tc.unread || len(got.Lines) != tc.lines {
				t.Errorf("unread %v, lines %v", got.Unread, got.Lines)
			}
		})
	}
}
