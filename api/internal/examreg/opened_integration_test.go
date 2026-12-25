package examreg

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
)

// openDocs is the centre opening each document an application carries, as its review page does.
func (s world) openDocs(t *testing.T, staff, school, app int64) {
	t.Helper()
	code, res := s.w.Call(staff, http.MethodGet, fmt.Sprintf("/api/v1/schools/%d/exam-applications/%d/", school, app), nil)
	if code != http.StatusOK {
		t.Fatalf("the application: %d %v", code, res)
	}
	docs, _ := res["documents"].([]any)
	for _, d := range docs {
		doc := id(d.(map[string]any)["id"])
		url := fmt.Sprintf("/api/v1/schools/%d/exam-applications/%d/documents/%d/file/", school, app, doc)
		if code, body := s.w.Raw(staff, httptest.NewRequest(http.MethodGet, url, nil)); code != http.StatusOK {
			t.Fatalf("open document %d: %d %s", doc, code, body)
		}
	}
}

// Audit D-33 (Edwin, 22 Dec 2026): the centre opens at least one of a candidate's documents before accepting them.
func TestTheCentreOpensADocumentBeforeAccepting(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	if code, res := s.offer(t, s.centre, s.registrar, 5); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	_, app := s.sent(t)
	code, res := s.act(s.registrar, s.centre, app, "accept", nil)
	if code != http.StatusConflict {
		t.Fatalf("accepting unopened documents: %d %v, want 409", code, res)
	}
	if res["detail"] != "Open at least one of the candidate's documents before accepting them." {
		t.Errorf("the refusal: %v", res)
	}
	s.openDocs(t, s.registrar, s.centre, app)
	if code, res := s.act(s.registrar, s.centre, app, "accept", nil); code != http.StatusOK {
		t.Fatalf("accept once a document is opened: %d %v", code, res)
	}
}
