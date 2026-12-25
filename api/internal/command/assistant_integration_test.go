package command_test

import (
	"fmt"
	"net/http"
	"testing"
)

// Before anyone relies on the marking assistant, Maple can see how far its suggestions were from the teachers' marks.
func TestTheMarkingAssistantIsJudgedByTheTeachersMarks(t *testing.T) {
	w := commandWorld(t)
	admin, teacher := w.Person("admin", "", 0), w.Person("teacher", "", 0)
	model := fmt.Sprintf("test-%d", admin)
	var work int64
	if err := w.Pool.QueryRow(t.Context(), `INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title)
		VALUES ('assignment', 'teacher', 20, now(), $1, '', true, 'Judged') RETURNING id`, teacher).Scan(&work); err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct{ decision, suggested, given string }{
		{"accepted", `[{"key":"c1","marks":4},{"key":"c2","marks":6}]`, `{"c1":4,"c2":6}`},
		{"rejected", `[{"key":"c1","marks":10},{"key":"c2","marks":null}]`, `{"c1":4,"c2":3}`},
	} {
		if _, err := w.Pool.Exec(t.Context(), `
			WITH s AS (INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id)
			           VALUES ('submitted', now(), '{}', $1, $2) RETURNING id)
			INSERT INTO marking_assists (submission_id, work_version, status, provider, model, prompt_version, suggestion, decision, final_marks, decided_at)
			SELECT id, 'v', 'ready', 'fixture', $3, '1', jsonb_build_object('unsupported', 1, 'criteria', $4::jsonb), $5, $6::jsonb, now() FROM s`,
			work, w.Person("student", "", 0), model, c.suggested, c.decision, c.given); err != nil {
			t.Fatal(err)
		}
	}
	if code, _ := w.Call(teacher, http.MethodGet, "/api/v1/command/marking-assistant/", nil); code != http.StatusForbidden {
		t.Errorf("a teacher reading it = %d", code)
	}
	_, page := w.Call(admin, http.MethodGet, "/api/v1/command/marking-assistant/", nil)
	for _, r := range page["results"].([]any) {
		rec := r.(map[string]any)
		if rec["model"] != model {
			continue
		}
		got := fmt.Sprint(rec["asked"], rec["accepted"], rec["rejected"], rec["criteria"], rec["same"], rec["over_marked"], rec["mean_error"], rec["unsupported"])
		if got != "2 1 1 3 2 1 2 2" {
			t.Errorf("the record reads %s", got)
		}
		return
	}
	t.Error("the version is not in the report")
}
