package mastery

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

func TestStakeholderAuthorizationAndSecurityBoundaries(t *testing.T) {
	// 1. Student cannot view another learner's teacher profile (403) or create interventions (403) or access institution analytics (403).
	hStu := testHandler(nil, identity.User{ID: 202, Role: "student"})
	rStu := chi.NewRouter()
	hStu.Mount(rStu)

	for _, tc := range []struct {
		method, path, body string
	}{
		{http.MethodGet, "/api/v1/teacher/learners/203/intelligence/", ""},
		{http.MethodPost, pathInterventions, `{"learner_id":203,"title":"Physics support"}`},
		{http.MethodPost, pathMasteryEvents, `{"event_id":"ev-m-1","event_type":"AssignmentGraded"}`},
		{http.MethodGet, "/api/v1/parent/children/203/intelligence/", ""},
		{http.MethodGet, pathInstitutionIntelligence, ""},
	} {
		rec := httptest.NewRecorder()
		rStu.ServeHTTP(rec, httptest.NewRequest(tc.method, tc.path, bytes.NewBufferString(tc.body)))
		if rec.Code != http.StatusForbidden {
			t.Fatalf("%s %s as student: expected 403, got %d", tc.method, tc.path, rec.Code)
		}
	}

	// 2. Centralized learning event ingestion accepts reading event without affecting mastery.
	recEv := httptest.NewRecorder()
	rStu.ServeHTTP(recEv, httptest.NewRequest(http.MethodPost, pathLearningEvents, bytes.NewBufferString(`{"event_id":"ev-read-1","event_type":"BookCompleted","resource_id":"book-1"}`)))
	if recEv.Code != http.StatusAccepted {
		t.Fatalf("expected 202 for learning event, got %d: %s", recEv.Code, recEv.Body.String())
	}
	var evOut map[string]any
	_ = json.Unmarshal(recEv.Body.Bytes(), &evOut)
	if evOut["mastery_affected"] != false {
		t.Fatalf("expected mastery_affected=false, got %#v", evOut)
	}

	// 3. Parent can send private encouragement, but CANNOT create teacher interventions or alter mastery policies. (The
	//    weekly report is read from the child's records: TestTheParentsWeeklyReportComesFromTheChildsWeek.)
	hPar := testHandler(nil, identity.User{ID: 501, Role: "parent"})
	rPar := chi.NewRouter()
	hPar.Mount(rPar)

	recEnc := httptest.NewRecorder()
	rPar.ServeHTTP(recEnc, httptest.NewRequest(http.MethodPost, "/api/v1/parent/children/202/encouragements/", bytes.NewBufferString(`{"message":"Proud of your Physics effort!"}`)))
	if recEnc.Code != http.StatusCreated {
		t.Fatalf("expected 201 for encouragement, got %d", recEnc.Code)
	}

	recParPol := httptest.NewRecorder()
	rPar.ServeHTTP(recParPol, httptest.NewRequest(http.MethodPut, pathMasteryPolicies, bytes.NewBufferString(`{"assignment_weight":0.4,"exercise_weight":0.3,"past_paper_weight":0.3}`)))
	if recParPol.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for parent modifying mastery policy, got %d", recParPol.Code)
	}

	// 4. Institution admin accesses school intelligence cleanly.
	hInst := testHandler(nil, identity.User{ID: 900, Role: "institution_admin"})
	rInst := chi.NewRouter()
	hInst.Mount(rInst)
	recInst := httptest.NewRecorder()
	rInst.ServeHTTP(recInst, httptest.NewRequest(http.MethodGet, pathInstitutionIntelligence, nil))
	if recInst.Code != http.StatusOK {
		t.Fatalf("expected 200 for institution admin, got %d", recInst.Code)
	}
}
