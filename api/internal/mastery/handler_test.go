package mastery

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

func testHandler(c *Client, u identity.User) *Handler {
	h := NewHandler(nil, c, func(next http.Handler) http.Handler { return next })
	h.userFrom = func(context.Context) identity.User { return u }
	return h
}

func TestLearnerMasteryLiveAndFallback(t *testing.T) {
	// 1. Live Python mock server responding with authoritative evaluation.
	py := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/mastery/evaluate" {
			t.Fatalf("unexpected path %s", r.URL.Path)
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"learner_id": "202",
			"skills": []map[string]any{
				{"skill_id": "s3-math-quad", "weighted_mastery_score": 74.5, "status": "proficient"},
			},
		})
	}))
	defer py.Close()

	h := testHandler(NewClient(py.URL), identity.User{ID: 202, Role: "student"})
	r := chi.NewRouter()
	h.Mount(r)

	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, pathLearnerMastery, nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var got map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if got["analytics_engine"] != "python-live" || got["analytics_pending"] != false {
		t.Fatalf("expected python-live non-pending response, got %#v", got)
	}

	// 2. PY-04: Python unavailable -> graceful fallback (200 with analytics_pending=true).
	hDown := testHandler(NewClient("http://127.0.0.1:1"), identity.User{ID: 202, Role: "student"})
	rDown := chi.NewRouter()
	hDown.Mount(rDown)
	recDown := httptest.NewRecorder()
	rDown.ServeHTTP(recDown, httptest.NewRequest(http.MethodGet, pathLearnerMastery, nil))
	if recDown.Code != http.StatusOK {
		t.Fatalf("expected 200 fallback when Python offline, got %d", recDown.Code)
	}
	var fb map[string]any
	_ = json.Unmarshal(recDown.Body.Bytes(), &fb)
	if fb["analytics_pending"] != true {
		t.Fatalf("expected analytics_pending=true in fallback, got %#v", fb)
	}
}

func TestPolicyAuthorizationAndWeightValidation(t *testing.T) {
	// Learner cannot modify mastery policy (403).
	hStudent := testHandler(nil, identity.User{ID: 202, Role: "student"})
	rStudent := chi.NewRouter()
	hStudent.Mount(rStudent)
	rec := httptest.NewRecorder()
	rStudent.ServeHTTP(rec, httptest.NewRequest(http.MethodPut, pathMasteryPolicies, bytes.NewBufferString(`{"assignment_weight":0.4,"exercise_weight":0.3,"past_paper_weight":0.3}`)))
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for student modifying policy, got %d", rec.Code)
	}

	// Admin with invalid weights != 100% gets 400.
	hAdmin := testHandler(nil, identity.User{ID: 1, Role: "admin"})
	rAdmin := chi.NewRouter()
	hAdmin.Mount(rAdmin)
	recBad := httptest.NewRecorder()
	rAdmin.ServeHTTP(recBad, httptest.NewRequest(http.MethodPut, pathMasteryPolicies, bytes.NewBufferString(`{"assignment_weight":0.5,"exercise_weight":0.4,"past_paper_weight":0.3}`)))
	if recBad.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for weights != 100%%, got %d", recBad.Code)
	}

	// Admin with valid weights summing to 100% succeeds (200).
	recOK := httptest.NewRecorder()
	rAdmin.ServeHTTP(recOK, httptest.NewRequest(http.MethodPut, pathMasteryPolicies, bytes.NewBufferString(`{"assignment_weight":0.4,"exercise_weight":0.3,"past_paper_weight":0.3,"assignment_mastery_threshold":80,"past_paper_mastery_threshold":70,"overall_mastery_threshold":85}`)))
	if recOK.Code != http.StatusOK {
		t.Fatalf("expected 200 for valid admin policy, got %d: %s", recOK.Code, recOK.Body.String())
	}
}

// The learning-time endpoint asks for sign-in and turns away an unknown time zone or a span it does not serve.
func TestLearnerActivityChecksItsQuery(t *testing.T) {
	cases := []struct {
		user identity.User
		url  string
		code int
	}{
		{identity.User{}, "/api/v1/learner/activity/", http.StatusUnauthorized},
		{identity.User{ID: 7, Role: "student"}, "/api/v1/learner/activity/?tz=Mars/Olympus", http.StatusBadRequest},
		{identity.User{ID: 7, Role: "student"}, "/api/v1/learner/activity/?days=0", http.StatusBadRequest},
		{identity.User{ID: 7, Role: "student"}, "/api/v1/learner/activity/?days=63", http.StatusBadRequest},
	}
	for _, c := range cases {
		r := chi.NewRouter()
		testHandler(nil, c.user).Mount(r)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, c.url, nil))
		if rec.Code != c.code {
			t.Errorf("%s = %d, want %d", c.url, rec.Code, c.code)
		}
	}
}
