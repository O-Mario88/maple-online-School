package examreg

import (
	"bytes"
	"fmt"
	"maps"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// The visit in person (mockup 17): the centre checks the candidate in, sees the originals, matches the person, takes the
// guardian's signature, and only then marks them verified; official registration needs the board's evidence, checked.

var (
	signature = map[string]any{"name": "Sarah Test", "relationship": "Mother", "strokes": [][]int{{10, 20, 40, 60, 90, 30}, {100, 40, 150, 45}}}
	wholeDone = map[string]any{"checked_in": true, "originals": []string{"ple"}, "identity_matched": true, "signature": signature}
)

func (s world) visitURL(app int64) string {
	return fmt.Sprintf("/api/v1/schools/%d/exam-applications/%d/visit/", s.centre, app)
}

// checkVisit does everything the centre does at the visit, short of marking the candidate verified.
func (s world) checkVisit(t *testing.T, app int64) {
	t.Helper()
	if code, res := s.w.Call(s.registrar, http.MethodPut, s.visitURL(app), wholeDone); code != http.StatusOK {
		t.Fatalf("the visit's checks: %d %v", code, res)
	}
}

func (s world) sendEvidence(user, app int64) (int, string) {
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	part, _ := mw.CreateFormFile("file", "receipt.pdf")
	_, _ = part.Write([]byte("%PDF-1.4 the board's receipt"))
	_ = mw.Close()
	req := httptest.NewRequest(http.MethodPost, strings.Replace(s.visitURL(app), "visit/", "evidence/", 1), &buf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	return s.w.Raw(user, req)
}

// evidence uploads the board's evidence and checks it.
func (s world) evidence(t *testing.T, app int64) {
	t.Helper()
	if code, body := s.sendEvidence(s.registrar, app); code != http.StatusCreated {
		t.Fatalf("evidence: %d %s", code, body)
	}
	doc := id(s.visitOf(t, app)["evidence"].(map[string]any)["id"])
	if code, res := s.act(s.registrar, s.centre, app, fmt.Sprintf("documents/%d/review", doc), map[string]any{"status": "accepted"}); code != http.StatusOK {
		t.Fatalf("check the evidence: %d %v", code, res)
	}
}

func (s world) visitOf(t *testing.T, app int64) map[string]any {
	t.Helper()
	code, res := s.w.Call(s.registrar, http.MethodGet, s.visitURL(app), nil)
	if code != http.StatusOK {
		t.Fatalf("the visit: %d %v", code, res)
	}
	return res["visit"].(map[string]any)
}

// booked is an application accepted by the centre, with a visit booked at the given time.
func (s world) booked(t *testing.T, learner int64, at time.Time) int64 {
	t.Helper()
	app := id(s.draft(t, learner)["id"])
	_, _ = s.upload(t, learner, app, "ple")
	_, _ = s.upload(t, learner, app, "photo")
	s.choose(t, learner, app)
	url := fmt.Sprintf("%s%d/", appsURL, app)
	if code, res := s.w.Call(learner, http.MethodPost, url+"submit/", declared); code != http.StatusOK {
		t.Fatalf("submit: %d %v", code, res)
	}
	s.openDocs(t, s.registrar, s.centre, app)
	if code, res := s.act(s.registrar, s.centre, app, "accept", nil); code != http.StatusOK {
		t.Fatalf("accept: %d %v", code, res)
	}
	s.book(t, learner, app, at)
	return app
}

func (s world) book(t *testing.T, learner, app int64, at time.Time) {
	t.Helper()
	code, slot := s.w.Call(s.registrar, http.MethodPost, fmt.Sprintf("/api/v1/schools/%d/exam-centre/slots/", s.centre),
		map[string]any{"starts_at": at.Format(time.RFC3339), "ends_at": at.Add(30 * time.Minute).Format(time.RFC3339), "places": 1, "location": "Admin block"})
	if code != http.StatusCreated {
		t.Fatalf("slot: %d %v", code, slot)
	}
	if code, res := s.w.Call(learner, http.MethodPost, fmt.Sprintf("%s%d/appointments/", appsURL, app), map[string]any{"slot": id(slot["id"])}); code != http.StatusOK {
		t.Fatalf("book: %d %v", code, res)
	}
}

// noon is midday in East Africa, days from now.
func noon(days int) time.Time {
	d := time.Now().In(eat).AddDate(0, 0, days)
	return time.Date(d.Year(), d.Month(), d.Day(), 12, 0, 0, 0, eat)
}

func TestACandidateIsVerifiedOnlyOnceEveryCheckIsMade(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	_, _ = s.offer(t, s.centre, s.registrar, 5)
	app := s.booked(t, s.learner, noon(2))
	put := func(body map[string]any) (int, map[string]any) {
		return s.w.Call(s.registrar, http.MethodPut, s.visitURL(app), body)
	}
	if code, res := put(map[string]any{"originals": []string{"ple"}}); code != http.StatusConflict {
		t.Errorf("the candidate is checked in first: %d %v", code, res)
	}
	code, res := put(map[string]any{"checked_in": true})
	v, _ := res["visit"].(map[string]any)
	if code != http.StatusOK || v["checked_in_at"] == nil || v["ready"] != false {
		t.Fatalf("checked in: %d %v", code, res)
	}
	originals := v["originals"].([]any)
	if len(originals) != 1 || originals[0].(map[string]any)["key"] != "ple" || originals[0].(map[string]any)["seen"] != false {
		t.Errorf("the originals to see are the documents sent, and a photo has none: %v", originals)
	}
	if code, res := s.act(s.registrar, s.centre, app, "missed", nil); code != http.StatusConflict {
		t.Errorf("a candidate who is here didn't miss the visit: %d %v", code, res)
	}
	for name, body := range map[string]map[string]any{
		"a document never sent":     {"originals": []string{"passport"}},
		"a signature with no lines": {"signature": map[string]any{"name": "Sarah Test", "relationship": "Mother", "strokes": [][]int{}}},
		"a signature with no name":  {"signature": map[string]any{"name": " ", "relationship": "Mother", "strokes": signature["strokes"]}},
		"a line off the paper":      {"signature": map[string]any{"name": "Sarah Test", "relationship": "Mother", "strokes": [][]int{{10, 20, 4000, 60}}}},
		"half a point":              {"signature": map[string]any{"name": "Sarah Test", "relationship": "Mother", "strokes": [][]int{{10, 20, 30}}}},
	} {
		if code, res := put(body); code != http.StatusBadRequest {
			t.Errorf("%s: %d %v", name, code, res)
		}
	}
	for _, missing := range []string{"originals", "identity_matched", "signature"} {
		body := maps.Clone(wholeDone)
		delete(body, missing)
		_, _ = put(map[string]any{"originals": []string{}, "identity_matched": false, "signature": nil})
		if code, res := put(body); code != http.StatusOK {
			t.Fatalf("without %s: %d %v", missing, code, res)
		}
		if code, res := s.act(s.registrar, s.centre, app, "verified", nil); code != http.StatusConflict {
			t.Errorf("verified without %s: %d %v", missing, code, res)
		}
	}
	s.checkVisit(t, app)
	if v := s.visitOf(t, app); v["ready"] != true || v["signature"].(map[string]any)["name"] != "Sarah Test" {
		t.Errorf("everything is checked: %v", v)
	}
	if code, body := s.sendEvidence(s.registrar, app); code != http.StatusCreated {
		t.Errorf("a candidate who is here may bring the board's evidence: %d %s", code, body)
	}
	if code, res := s.act(s.registrar, s.centre, app, "confirm", map[string]any{"evidence_kind": "board_letter", "evidence_ref": "1", "evidence_on": noon(0).Format(time.DateOnly)}); code != http.StatusConflict {
		t.Errorf("registration waits for the candidate to be verified: %d %v", code, res)
	}
	slip := func(user int64) (int, string) {
		return s.w.Raw(user, httptest.NewRequest(http.MethodGet, s.visitURL(app)+"slip/", nil))
	}
	code, pdf := slip(s.registrar)
	for _, want := range []string{"VERIFICATION SLIP", fmt.Sprintf("EX-%05d", app), "PLE result slip", "Sarah Test", " l S", "not official registration"} {
		if code != http.StatusOK || !strings.Contains(pdf, want) {
			t.Errorf("the slip says %q: %d", want, code)
		}
	}
	for _, user := range []int64{s.otherStaff, s.learner} {
		if code, _ := slip(user); code != http.StatusForbidden {
			t.Errorf("only the centre has the slip: %d", code)
		}
		if code, _ := s.w.Call(user, http.MethodPut, s.visitURL(app), wholeDone); code != http.StatusForbidden {
			t.Errorf("only the centre checks a candidate: %d", code)
		}
	}
	if code, res := s.act(s.registrar, s.centre, app, "verified", nil); code != http.StatusOK || res["status"] != stVerified || res["official"] != false {
		t.Fatalf("verified in person, not yet registered: %d %v", code, res)
	}
	if code, res := put(map[string]any{"identity_matched": false}); code != http.StatusConflict {
		t.Errorf("the checks stand once the candidate is verified: %d %v", code, res)
	}
}

func TestAMovedVisitIsCheckedInAgain(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	_, _ = s.offer(t, s.centre, s.registrar, 5)
	app := s.booked(t, s.learner, noon(2))
	_, _ = s.w.Call(s.registrar, http.MethodPut, s.visitURL(app), map[string]any{"checked_in": true, "originals": []string{"ple"}})
	s.book(t, s.learner, app, noon(3))
	if v := s.visitOf(t, app); v["checked_in_at"] != nil || v["originals"].([]any)[0].(map[string]any)["seen"] != true {
		t.Errorf("the original seen stays seen, and the new visit starts at the door: %v", v)
	}
}

func TestTheDaysAppointmentsAreListedInOrder(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	_, _ = s.offer(t, s.centre, s.registrar, 5)
	late := s.booked(t, s.learner, noon(4).Add(time.Hour))
	early := s.booked(t, s.second, noon(4))
	third := s.w.Person("student", "", 0)
	next := s.booked(t, third, noon(6))
	url := fmt.Sprintf("/api/v1/schools/%d/exam-visits/", s.centre)
	code, res := s.w.Call(s.registrar, http.MethodGet, url, nil)
	rows, _ := res["appointments"].([]any)
	if code != http.StatusOK || len(rows) != 2 || res["today"] != noon(0).Format(time.DateOnly) || res["day"] != noon(4).Format(time.DateOnly) {
		t.Fatalf("with nobody today, the next day somebody comes: %d %v", code, res)
	}
	if a := rows[0].(map[string]any)["application"].(map[string]any); id(a["id"]) != early {
		t.Errorf("the earliest first: %v", a)
	}
	if res["previous_day"] != nil || res["next_day"] != noon(6).Format(time.DateOnly) {
		t.Errorf("the days either side: %v %v", res["previous_day"], res["next_day"])
	}
	code, res = s.w.Call(s.registrar, http.MethodGet, url+"?day="+noon(6).Format(time.DateOnly), nil)
	if rows, _ := res["appointments"].([]any); code != http.StatusOK || len(rows) != 1 || id(rows[0].(map[string]any)["application"].(map[string]any)["id"]) != next {
		t.Errorf("a chosen day: %d %v", code, res)
	}
	if code, _ := s.w.Call(s.registrar, http.MethodGet, url+"?day=tomorrow", nil); code != http.StatusBadRequest {
		t.Errorf("a day is a date: %d", code)
	}
	if code, _ := s.w.Call(s.otherStaff, http.MethodGet, url, nil); code != http.StatusForbidden {
		t.Errorf("another school can't read them: %d", code)
	}
	if code, res := s.act(s.registrar, s.centre, late, "missed", nil); code != http.StatusOK {
		t.Fatalf("missed: %d %v", code, res)
	}
	_, res = s.w.Call(s.registrar, http.MethodGet, url, nil)
	if rows, _ := res["appointments"].([]any); len(rows) != 2 {
		t.Errorf("who missed the visit stays on its day: %v", rows)
	}
}

func TestOfficialRegistrationNeedsTheBoardsEvidenceChecked(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	_, _ = s.offer(t, s.centre, s.registrar, 5)
	if _, err := s.w.Pool.Exec(t.Context(), `UPDATE network_exam_centres SET centre_number = $2 WHERE school_id = $1`, s.centre, fmt.Sprintf("U%d", s.centre)); err != nil {
		t.Fatal(err)
	}
	number := fmt.Sprintf("U%d", s.centre)
	app := s.booked(t, s.learner, noon(2))
	if code, _ := s.sendEvidence(s.registrar, app); code != http.StatusConflict {
		t.Errorf("there is no evidence before the visit: %d", code)
	}
	s.checkVisit(t, app)
	_, _ = s.act(s.registrar, s.centre, app, "verified", nil)
	good := map[string]any{"evidence_kind": "board_letter", "evidence_ref": "UNEB/REG/11427", "evidence_on": noon(0).Format(time.DateOnly), "registration_centre": number, "sitting_centre": number}
	confirm := func(change map[string]any) (int, map[string]any) {
		body := maps.Clone(good)
		maps.Copy(body, change)
		return s.act(s.registrar, s.centre, app, "confirm", body)
	}
	if code, res := confirm(nil); code != http.StatusConflict {
		t.Errorf("no evidence yet: %d %v", code, res)
	}
	if code, _ := s.sendEvidence(s.otherStaff, app); code != http.StatusForbidden {
		t.Errorf("another school can't send it: %d", code)
	}
	if code, body := s.sendEvidence(s.registrar, app); code != http.StatusCreated {
		t.Fatalf("evidence: %d %s", code, body)
	}
	if code, res := confirm(nil); code != http.StatusConflict {
		t.Errorf("nobody has checked it: %d %v", code, res)
	}
	doc := id(s.visitOf(t, app)["evidence"].(map[string]any)["id"])
	told := s.w.Notes(s.learner, noteKind)
	if code, _ := s.act(s.registrar, s.centre, app, fmt.Sprintf("documents/%d/review", doc), map[string]any{"status": "rejected", "note": "Another candidate's"}); code != http.StatusOK || s.w.Notes(s.learner, noteKind) != told {
		t.Errorf("the school's own file is not the learner's to replace: %d", code)
	}
	s.evidence(t, app)
	_, mine := s.w.Call(s.learner, http.MethodGet, fmt.Sprintf("%s%d/", appsURL, app), nil)
	if docs := mine["documents"].([]any); len(docs) != 2 {
		t.Errorf("the learner's documents are the ones they sent: %v", docs)
	}
	for name, change := range map[string]map[string]any{
		"a date to come":         {"evidence_on": noon(3).Format(time.DateOnly)},
		"no date":                {"evidence_on": ""},
		"no reference":           {"evidence_ref": " "},
		"another centre":         {"registration_centre": "U9999"},
		"another sitting centre": {"sitting_centre": "U9999"},
	} {
		if code, res := confirm(change); code != http.StatusBadRequest {
			t.Errorf("%s: %d %v", name, code, res)
		}
	}
	code, res := confirm(nil)
	if e, _ := res["evidence"].(map[string]any); code != http.StatusOK || res["official"] != true || e["ref"] != "UNEB/REG/11427" || e["on"] != good["evidence_on"] {
		t.Fatalf("confirmed: %d %v", code, res)
	}
	if code, _ := s.act(s.registrar, s.centre, app, fmt.Sprintf("documents/%d/review", id(s.visitOf(t, app)["evidence"].(map[string]any)["id"])), map[string]any{"status": "rejected"}); code != http.StatusNotFound {
		t.Errorf("evidence stands once registration is confirmed: %d", code)
	}
}

func TestAnAfternoonIsSplitIntoVisitTimes(t *testing.T) {
	s := newWorld(t)
	add := func(minutes int) (int, map[string]any) {
		return s.w.Call(s.registrar, http.MethodPost, fmt.Sprintf("/api/v1/schools/%d/exam-centre/slots/", s.centre),
			map[string]any{"starts_at": noon(5).Format(time.RFC3339), "ends_at": noon(5).Add(3 * time.Hour).Format(time.RFC3339), "minutes": minutes, "places": 2, "location": "Admin block"})
	}
	if code, res := add(50); code != http.StatusBadRequest {
		t.Errorf("three hours don't divide by fifty minutes: %d %v", code, res)
	}
	if code, res := add(30); code != http.StatusCreated || id(res["added"]) != 6 {
		t.Fatalf("six half hours: %d %v", code, res)
	}
	if code, res := add(30); code != http.StatusConflict {
		t.Errorf("the same times twice: %d %v", code, res)
	}
}
