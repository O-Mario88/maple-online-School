package examreg

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

// sent is a new learner's application, submitted to the centre with its result slip.
func (s world) sent(t *testing.T) (learner, app int64) {
	t.Helper()
	learner = s.w.Person("student", "", 0)
	app = id(s.draft(t, learner)["id"])
	s.choose(t, learner, app)
	if code, body := s.upload(t, learner, app, "ple"); code != http.StatusCreated {
		t.Fatalf("upload: %d %s", code, body)
	}
	if code, res := s.w.Call(learner, http.MethodPost, fmt.Sprintf("%s%d/submit/", appsURL, app), declared); code != http.StatusOK {
		t.Fatalf("submit: %d %v", code, res)
	}
	return learner, app
}

func (s world) queue(t *testing.T, query string) map[string]any {
	t.Helper()
	code, res := s.w.Call(s.registrar, http.MethodGet, fmt.Sprintf("/api/v1/schools/%d/exam-applications/?%s", s.centre, query), nil)
	if code != http.StatusOK {
		t.Fatalf("the queue %q: %d %v", query, code, res)
	}
	return res
}

func queued(res map[string]any) []int64 {
	out := []int64{}
	for _, v := range res["results"].([]any) {
		out = append(out, id(v.(map[string]any)["id"]))
	}
	return out
}

func documentOf(app map[string]any, key string) map[string]any {
	for _, v := range app["documents"].([]any) {
		if d := v.(map[string]any); d["key"] == key {
			return d
		}
	}
	return nil
}

func TestTheReviewQueueIsFilteredPagedAndInReferenceOrder(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	if code, res := s.offer(t, s.centre, s.registrar, 5); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	_, first := s.sent(t)
	_, second := s.sent(t)
	_, third := s.sent(t)
	s.draft(t, s.learner)
	if code, res := s.act(s.registrar, s.centre, second, "return", map[string]any{"note": "The slip is blurred."}); code != http.StatusOK {
		t.Fatalf("return: %d %v", code, res)
	}
	s.openDocs(t, s.registrar, s.centre, third)
	if code, res := s.act(s.registrar, s.centre, third, "accept", nil); code != http.StatusOK {
		t.Fatalf("accept: %d %v", code, res)
	}

	for query, want := range map[string][]int64{
		"queue=pending": {first, second}, "queue=review": {first}, "queue=correction": {second}, "queue=accepted": {third},
		"queue=registered": {}, "": {first, second, third}, "category=private": {first, second, third}, "category=resit": {},
	} {
		res := s.queue(t, query)
		if got := queued(res); fmt.Sprint(got) != fmt.Sprint(want) || id(res["count"]) != int64(len(want)) {
			t.Errorf("%q: %v of %v, want %v", query, got, res["count"], want)
		}
	}
	res := s.queue(t, "page_size=2&page=2")
	if got := queued(res); len(got) != 1 || got[0] != third || id(res["count"]) != 3 || id(res["page"]) != 2 {
		t.Errorf("the second page of two: %v", res)
	}
	if res["exam"] != "UCE" || id(res["year"]) != int64(s.year) || len(res["exams"].([]any)) != 2 {
		t.Errorf("the sitting shown and the centre's examinations: %v %v %v", res["exam"], res["year"], res["exams"])
	}
	if name := subjectOf(res["subjects"], "MATH"); name == nil || name["name"] != "Mathematics" {
		t.Errorf("the names of the subjects the applications hold: %v", res["subjects"])
	}
	if places := res["places"].(map[string]any); id(places["capacity"]) != 5 || id(places["taken"]) != 1 || id(places["open_visits"]) != 0 {
		t.Errorf("the places the centre has left, and its visit times: %v", places)
	}
	for _, query := range []string{"queue=everything", "page=0", "page_size=5000", "year=soon"} {
		if code, _ := s.w.Call(s.registrar, http.MethodGet, fmt.Sprintf("/api/v1/schools/%d/exam-applications/?%s", s.centre, query), nil); code != http.StatusBadRequest {
			t.Errorf("%q is refused: %d", query, code)
		}
	}
	if code, _ := s.w.Call(s.otherStaff, http.MethodGet, fmt.Sprintf("/api/v1/schools/%d/exam-applications/", s.centre), nil); code != http.StatusForbidden {
		t.Errorf("another school's staff can't read it: %d", code)
	}
}

func TestACorrectionNamesTheDocumentsToReplaceAndTheyMustBeReplacedFirst(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	if code, res := s.offer(t, s.centre, s.registrar, 5); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	learner, app := s.sent(t)
	_, otherApp := s.sent(t)
	slip := id(documentOf(s.queue(t, "")["results"].([]any)[0].(map[string]any), "ple")["id"])

	if code, res := s.act(s.registrar, s.centre, app, "return", map[string]any{"documents": []int64{slip}}); code != http.StatusBadRequest {
		t.Errorf("a correction says what to correct: %d %v", code, res)
	}
	if code, res := s.act(s.registrar, s.centre, otherApp, "return", map[string]any{"note": "Replace it", "documents": []int64{slip}}); code != http.StatusBadRequest {
		t.Errorf("another application's document can't be sent back: %d %v", code, res)
	}
	if code, res := s.act(s.registrar, s.centre, app, "accept", map[string]any{"documents": []int64{slip}}); code != http.StatusBadRequest {
		t.Errorf("only a correction sends documents back: %d %v", code, res)
	}
	code, res := s.act(s.registrar, s.centre, app, "return", map[string]any{"note": "The slip is blurred.", "documents": []int64{slip}})
	if doc := documentOf(res, "ple"); code != http.StatusOK || doc["status"] != "rejected" || doc["note"] != "The slip is blurred." {
		t.Fatalf("the document goes back with the reason: %d %v", code, res)
	}
	url := fmt.Sprintf("%s%d/", appsURL, app)
	if code, res := s.w.Call(learner, http.MethodPost, url+"submit/", declared); code != http.StatusBadRequest {
		t.Errorf("sent again without a new slip: %d %v", code, res)
	}
	if code, body := s.upload(t, learner, app, "ple"); code != http.StatusCreated {
		t.Fatalf("replace: %d %s", code, body)
	}
	if code, res := s.w.Call(learner, http.MethodPost, url+"submit/", declared); code != http.StatusOK {
		t.Fatalf("submit again: %d %v", code, res)
	}
	s.openDocs(t, s.registrar, s.centre, app)
	code, res = s.act(s.registrar, s.centre, app, "accept", nil)
	if doc := documentOf(res, "ple"); code != http.StatusOK || doc["status"] != "accepted" {
		t.Errorf("inviting the candidate accepts what they sent: %d %v", code, res)
	}
}

func TestNoInvitationWhileADocumentHasToBeReplaced(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	if code, res := s.offer(t, s.centre, s.registrar, 5); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	_, app := s.sent(t)
	slip := id(documentOf(s.queue(t, "")["results"].([]any)[0].(map[string]any), "ple")["id"])
	review := fmt.Sprintf("/api/v1/schools/%d/exam-applications/%d/documents/%d/review/", s.centre, app, slip)
	if code, res := s.w.Call(s.registrar, http.MethodPost, review, map[string]any{"status": "rejected", "note": "Too dark"}); code != http.StatusOK {
		t.Fatalf("reject the slip: %d %v", code, res)
	}
	if code, res := s.act(s.registrar, s.centre, app, "accept", nil); code != http.StatusConflict {
		t.Errorf("no invitation while a document needs replacing: %d %v", code, res)
	}

	var link string
	if err := s.w.Pool.QueryRow(context.Background(), `SELECT link FROM inbox_notifications WHERE user_id = $1 ORDER BY id LIMIT 1`, s.registrar).Scan(&link); err != nil {
		t.Fatalf("the school's notice: %v", err)
	}
	if link != fmt.Sprintf("/admin/exam-applications?application=%d", app) {
		t.Errorf("the notice opens the application on the review page: %q", link)
	}
}
