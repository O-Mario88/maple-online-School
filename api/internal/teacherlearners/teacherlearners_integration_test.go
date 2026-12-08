package teacherlearners

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestTeacherLearnersIndependentFlow(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r

	teacher := w.Person("teacher", "", 0)
	studentA := w.Person("student", "", 0)
	studentB := w.Person("student", "", 0)

	// 1. Empty state for new independent teacher (no school membership required).
	code, raw := w.Call(teacher, http.MethodGet, "/api/v1/teacher/learners/", nil)
	if code != http.StatusOK {
		t.Fatalf("empty GET = %d %v", code, raw)
	}
	cohorts, _ := raw["cohorts"].([]any)
	if len(cohorts) != 0 || raw["active_cohort"] != nil {
		t.Fatalf("expected empty cohorts, got %v", raw)
	}

	// 2. Non-teacher student gets 403 Forbidden.
	code, _ = w.Call(studentA, http.MethodGet, "/api/v1/teacher/learners/", nil)
	if code != http.StatusForbidden {
		t.Fatalf("student GET = %d, want 403", code)
	}

	// 3. Create cohort with custom competencies.
	code, created := w.Call(teacher, http.MethodPost, "/api/v1/teacher/learners/cohorts/", map[string]any{
		"title":        "O-Level Mathematics",
		"term":         "Term 3",
		"color_key":    "blue",
		"competencies": []string{"Algebra", "Trigonometry"},
	})
	if code != http.StatusCreated {
		t.Fatalf("POST cohort = %d %v", code, created)
	}
	cohortID := int64(created["id"].(float64))

	// Enroll both students in cohort.
	if _, err := w.Pool.Exec(context.Background(), `
		INSERT INTO teacher_cohort_students (cohort_id, student_id) VALUES ($1, $2), ($1, $3)
	`, cohortID, studentA, studentB); err != nil {
		t.Fatal(err)
	}

	// Fetch cohort to get competency IDs.
	code, raw = w.Call(teacher, http.MethodGet, "/api/v1/teacher/learners/?cohort="+strconv.FormatInt(cohortID, 10), nil)
	if code != http.StatusOK {
		t.Fatalf("GET cohort = %d %v", code, raw)
	}
	b, _ := json.Marshal(raw)
	var resp LearnersResponse
	if err := json.Unmarshal(b, &resp); err != nil {
		t.Fatal(err)
	}
	if len(resp.Competencies) != 2 || resp.KPIs.NoData != 2 {
		t.Fatalf("expected 2 competencies and 2 no_data students, got comps=%d kpis=%+v", len(resp.Competencies), resp.KPIs)
	}

	// 4. Upsert scores: studentA high (90, 86), studentB at risk (52, 48).
	for _, sc := range []struct {
		sid, cid int64
		score    int
	}{
		{studentA, resp.Competencies[0].ID, 90},
		{studentA, resp.Competencies[1].ID, 86},
		{studentB, resp.Competencies[0].ID, 52},
		{studentB, resp.Competencies[1].ID, 48},
	} {
		code, body := w.Call(teacher, http.MethodPut, "/api/v1/teacher/learners/scores/", map[string]any{
			"cohort_id":     cohortID,
			"student_id":    sc.sid,
			"competency_id": sc.cid,
			"score":         sc.score,
		})
		if code != http.StatusOK {
			t.Fatalf("PUT score = %d %v", code, body)
		}
	}

	// 5. Log a 1-click Intervention Pack and a Small Group intervention.
	code, body := w.Call(teacher, http.MethodPost, "/api/v1/teacher/learners/interventions/", map[string]any{
		"cohort_id":         cohortID,
		"student_ids":       []int64{studentB},
		"kind":              "intervention_pack",
		"summary":           "Sent Trigonometry remediation video + 5 targeted questions.",
		"competency_label":  "Trigonometry",
		"include_video":     true,
		"include_questions": true,
		"auto_assign":       true,
	})
	if code != http.StatusCreated {
		t.Fatalf("POST intervention pack = %d %v", code, body)
	}

	code, body = w.Call(teacher, http.MethodPost, "/api/v1/teacher/learners/interventions/", map[string]any{
		"cohort_id":        cohortID,
		"student_ids":      []int64{studentB},
		"kind":             "small_group",
		"summary":          "Added to Trigonometry Rescue Group.",
		"competency_label": "Trigonometry",
		"group_name":       "Trigonometry Rescue Group",
	})
	if code != http.StatusCreated {
		t.Fatalf("POST small group = %d %v", code, body)
	}

	// 6. Verify final GET reflects KPIs, averages, interventions, and small group.
	code, raw = w.Call(teacher, http.MethodGet, "/api/v1/teacher/learners/", nil)
	if code != http.StatusOK {
		t.Fatalf("final GET = %d %v", code, raw)
	}
	b, _ = json.Marshal(raw)
	var final LearnersResponse
	if err := json.Unmarshal(b, &final); err != nil {
		t.Fatal(err)
	}
	if final.KPIs.OnTrack != 1 || final.KPIs.AtRisk != 1 || final.KPIs.NoData != 0 {
		t.Fatalf("unexpected KPIs: %+v", final.KPIs)
	}
	if len(final.Interventions) != 2 || len(final.Groups) != 1 || final.Groups[0].Name != "Trigonometry Rescue Group" {
		t.Fatalf("unexpected interventions/groups: ints=%d groups=%+v", len(final.Interventions), final.Groups)
	}
}
