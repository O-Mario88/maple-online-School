package examreg

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

const consentsURL = "/api/v1/national-exams/guardian-consents/"

// The application's Candidate step (mockup 07): the candidate's details are checked as they are saved, and a
// guardian's consent comes from a parent linked to the learner, never from the learner themself.
func TestTheCandidateStepChecksDetailsAndTakesConsentOnlyFromALinkedParent(t *testing.T) {
	s := newWorld(t)
	ctx := context.Background()
	s.requirement(t)
	if code, res := s.offer(t, s.centre, s.registrar, 10); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	app := s.draft(t, s.learner)
	appURL := fmt.Sprintf("%s%d/", appsURL, id(app["id"]))

	for _, bad := range []map[string]any{
		{"personal": map[string]any{"full_name": "Ruth Nakimuli", "date_of_birth": "14/03/2010"}},
		{"guardian": map[string]any{"name": "Grace Nakimuli", "email": "not an email"}},
		{"personal": map[string]any{"full_name": strings.Repeat("x", 300)}},
	} {
		if code, res := s.w.Call(s.learner, http.MethodPatch, appURL, bad); code != http.StatusBadRequest {
			t.Errorf("refused %v: %d %v", bad, code, res)
		}
	}
	code, res := s.w.Call(s.learner, http.MethodPatch, appURL, map[string]any{
		"personal": map[string]any{"full_name": "Ruth Nakimuli", "date_of_birth": "2010-03-14", "gender": "female"},
		"guardian": map[string]any{"name": "Grace Nakimuli", "relationship": "mother", "email": "grace@example.com", "consent": true},
	})
	if code != http.StatusOK {
		t.Fatalf("details: %d %v", code, res)
	}
	if _, says := res["guardian"].(map[string]any)["consent"]; says {
		t.Errorf("the learner can't record their guardian's consent: %v", res["guardian"])
	}
	if c := res["guardian_consent"].(map[string]any); c["status"] != "none" {
		t.Errorf("no consent until a parent gives it: %v", c)
	}

	// A learner with no linked parent is told to link one; the linked one is asked.
	other := s.draft(t, s.second)
	if code, res := s.w.Call(s.second, http.MethodPost, fmt.Sprintf("%s%d/guardian-consent/", appsURL, id(other["id"])), nil); code != http.StatusConflict {
		t.Errorf("no linked parent to ask: %d %v", code, res)
	}
	code, res = s.w.Call(s.learner, http.MethodPost, appURL+"guardian-consent/", nil)
	if code != http.StatusOK || res["guardian_consent"].(map[string]any)["status"] != "requested" {
		t.Fatalf("asked: %d %v", code, res)
	}

	stranger := s.w.Person("parent", "", 0)
	if _, list := s.w.Call(stranger, http.MethodGet, consentsURL, nil); len(list["results"].([]any)) != 0 {
		t.Errorf("another parent sees nothing: %v", list)
	}
	decide := fmt.Sprintf("%s%d/", consentsURL, id(app["id"]))
	if code, _ := s.w.Call(stranger, http.MethodPost, decide, map[string]any{"decision": "approved"}); code != http.StatusNotFound {
		t.Errorf("another parent can't consent: %d", code)
	}
	if code, _ := s.w.Call(s.learner, http.MethodPost, decide, map[string]any{"decision": "approved"}); code != http.StatusForbidden {
		t.Errorf("the learner can't consent for their parent: %d", code)
	}
	_, list := s.w.Call(s.parent, http.MethodGet, consentsURL, nil)
	items := list["results"].([]any)
	if len(items) != 1 || items[0].(map[string]any)["status"] != "requested" || items[0].(map[string]any)["exam"] != "UCE" {
		t.Fatalf("the parent sees the request: %v", list)
	}

	// The sitting asks for consent: the application can't be sent until the parent gives it.
	if _, err := s.w.Pool.Exec(ctx, `UPDATE national_exam_requirements SET guardian_required = true WHERE id = $1`, id(app["requirement"].(map[string]any)["id"])); err != nil {
		t.Fatal(err)
	}
	if code, msg := s.upload(t, s.learner, id(app["id"]), "ple"); code != http.StatusCreated {
		t.Fatalf("upload: %d %s", code, msg)
	}
	s.choose(t, s.learner, id(app["id"]))
	if code, res := s.w.Call(s.learner, http.MethodPost, appURL+"submit/", declared); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(res["detail"]), "consent") {
		t.Errorf("not without the parent's consent: %d %v", code, res)
	}
	code, res = s.w.Call(s.parent, http.MethodPost, decide, map[string]any{"decision": "approved"})
	if code != http.StatusOK || res["status"] != "approved" || res["decided_at"] == nil {
		t.Fatalf("the parent consents: %d %v", code, res)
	}
	_, got := s.w.Call(s.learner, http.MethodGet, appURL, nil)
	if c := got["guardian_consent"].(map[string]any); c["status"] != "approved" || c["by"] == "" || c["at"] == nil {
		t.Errorf("the learner sees who consented and when: %v", c)
	}
	if code, res := s.w.Call(s.learner, http.MethodPost, appURL+"submit/", declared); code != http.StatusOK {
		t.Errorf("sent once consent is in: %d %v", code, res)
	}
	if code, _ := s.w.Call(s.parent, http.MethodPost, decide, map[string]any{"decision": "declined"}); code != http.StatusConflict {
		t.Errorf("a sent application's consent stands: %d", code)
	}
}
