package examreg

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// The application's Documents step (mockup 09): each file says what it is and how large, a draft moves on to Review
// only with every document the sitting asks for, and a file the centre rejects has to be replaced first.
func TestTheDocumentsStepNeedsEveryRequiredDocumentBeforeReview(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	if code, res := s.offer(t, s.centre, s.registrar, 5); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	app := id(s.draft(t, s.learner)["id"])
	appURL := fmt.Sprintf("%s%d/", appsURL, app)
	s.choose(t, s.learner, app)
	review := map[string]any{"draft_step": "review"}

	if code, res := s.w.Call(s.learner, http.MethodPatch, appURL, review); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(res["detail"]), "PLE result slip") {
		t.Errorf("can't review without the PLE slip: %d %v", code, res)
	}
	if code, body := s.upload(t, s.learner, app, "ple"); code != http.StatusCreated {
		t.Fatalf("upload: %d %s", code, body)
	}
	code, res := s.w.Call(s.learner, http.MethodPatch, appURL, review)
	if code != http.StatusOK || res["draft_step"] != "review" {
		t.Fatalf("the optional photo isn't needed: %d %v", code, res)
	}
	doc := res["documents"].([]any)[0].(map[string]any)
	if doc["mime_type"] != "application/pdf" || id(doc["size_bytes"]) != int64(len("%PDF-1.4 a result slip")) {
		t.Errorf("a document says its kind and size: %v", doc)
	}
	specs := res["requirement"].(map[string]any)["documents"].([]any)
	if len(specs) != 2 || specs[0].(map[string]any)["label"] != "PLE result slip" {
		t.Errorf("the documents the sitting asks for: %v", specs)
	}

	if code, res := s.w.Call(s.learner, http.MethodPost, appURL+"submit/", map[string]any{}); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(res["detail"]), "true and correct") {
		t.Errorf("it goes only with the learner's declaration: %d %v", code, res)
	}
	if code, res := s.w.Call(s.learner, http.MethodPost, appURL+"submit/", declared); code != http.StatusOK {
		t.Fatalf("submit: %d %v", code, res)
	}
	if code, res := s.w.Call(s.registrar, http.MethodPost, fmt.Sprintf("/api/v1/schools/%d/exam-applications/%d/documents/%d/review/", s.centre, app, id(doc["id"])),
		map[string]any{"status": "rejected", "note": "The slip is blurred."}); code != http.StatusOK {
		t.Fatalf("reject: %d %v", code, res)
	}
	if code, res := s.act(s.registrar, s.centre, app, "request_info", map[string]any{"note": "Send a clearer slip"}); code != http.StatusOK {
		t.Fatalf("request information: %d %v", code, res)
	}
	if code, _ := s.w.Call(s.learner, http.MethodPatch, appURL, review); code != http.StatusBadRequest {
		t.Errorf("a rejected document has to be replaced: %d", code)
	}
	if code, body := s.upload(t, s.learner, app, "ple"); code != http.StatusCreated {
		t.Fatalf("replace: %d %s", code, body)
	}
	if code, res := s.w.Call(s.learner, http.MethodPatch, appURL, review); code != http.StatusOK {
		t.Errorf("once replaced it can be reviewed again: %d %v", code, res)
	}
}
