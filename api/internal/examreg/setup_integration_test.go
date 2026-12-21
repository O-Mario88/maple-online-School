package examreg

// The school's Exam centre setup (Edwin's mockup 15): rooms, venues, the documents Maple checks, the dates it proposes
// for its inspection, and sending all of it to Maple, which alone verifies.

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func (s world) setupURL(school int64, part string) string {
	return fmt.Sprintf("/api/v1/schools/%d/exam-centre/%s", school, part)
}

func (s world) setup(t *testing.T) map[string]any {
	t.Helper()
	code, res := s.w.Call(s.registrar, http.MethodGet, s.setupURL(s.centre, fmt.Sprintf("setup/?exam=UCE&year=%d", s.year)), nil)
	if code != http.StatusOK {
		t.Fatalf("setup: %d %v", code, res)
	}
	return res
}

func (s world) centreRequirement(t *testing.T) {
	t.Helper()
	s.requirement(t)
	t.Cleanup(func() {
		ctx := context.Background()
		for _, table := range []string{"exam_centre_submissions", "exam_centre_visits", "exam_centre_documents"} {
			_, _ = s.w.Pool.Exec(ctx, `DELETE FROM `+table+` WHERE school_id = ANY($1)`, []int64{s.centre, s.unverified, s.other})
		}
	})
}

func (s world) centreFile(t *testing.T, staff, school int64, key, content string) (int, map[string]any) {
	t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	_ = mw.WriteField("exam", "UCE")
	_ = mw.WriteField("year", fmt.Sprint(s.year))
	_ = mw.WriteField("doc_key", key)
	part, _ := mw.CreateFormFile("file", key+".pdf")
	_, _ = part.Write([]byte(content))
	_ = mw.Close()
	req := httptest.NewRequest(http.MethodPost, s.setupURL(school, "documents/"), &buf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	code, body := s.w.Raw(staff, req)
	res := map[string]any{}
	_ = json.Unmarshal([]byte(body), &res)
	return code, res
}

func missing(res map[string]any) string {
	out := []string{}
	for _, m := range res["missing"].([]any) {
		out = append(out, m.(string))
	}
	return strings.Join(out, " ")
}

func TestASchoolSetsUpItsCentreAndSendsItToMaple(t *testing.T) {
	s := newWorld(t)
	s.centreRequirement(t)
	exam := map[string]any{"exam": "UCE", "year": s.year}
	with := func(more map[string]any) map[string]any {
		out := map[string]any{"exam": "UCE", "year": s.year}
		for k, v := range more {
			out[k] = v
		}
		return out
	}

	start := s.setup(t)
	if start["offer"] != nil || !strings.Contains(missing(start), "rooms") || !strings.Contains(missing(start), "Centre inspection report") {
		t.Errorf("an empty setup says what is needed: %v", start)
	}
	if code, res := s.w.Call(s.registrar, http.MethodPost, s.setupURL(s.centre, "submissions/"), exam); code != http.StatusConflict {
		t.Errorf("an incomplete centre can't be sent: %d %v", code, res)
	}

	rooms := with(map[string]any{"rooms": 30, "room_capacity": 40, "centre_charge_ugx": 20000})
	if code, res := s.w.Call(s.registrar, http.MethodPut, s.setupURL(s.centre, "offers/"), rooms); code != http.StatusOK {
		t.Fatalf("rooms: %d %v", code, res)
	}
	number, annex := fmt.Sprintf("M%d", s.centre), fmt.Sprintf("X%d", s.centre)
	add := func(body map[string]any) (int, map[string]any) {
		return s.w.Call(s.registrar, http.MethodPost, s.setupURL(s.centre, "venues/"), with(body))
	}
	if code, res := add(map[string]any{"code": number, "name": "Centre College", "kind": "main", "places": 900}); code != http.StatusCreated {
		t.Fatalf("main venue: %d %v", code, res)
	}
	if code, _ := add(map[string]any{"code": number, "name": "Again", "kind": "annex", "places": 1}); code != http.StatusConflict {
		t.Errorf("a board's code belongs to one venue: %d", code)
	}
	if code, _ := add(map[string]any{"code": "Z" + annex, "name": "Second main", "kind": "main", "places": 1}); code != http.StatusConflict {
		t.Errorf("a centre has one main venue: %d", code)
	}
	code, venue := add(map[string]any{"code": annex, "name": "Centre Annex", "kind": "annex", "hall": "Block B", "places": 200})
	if code != http.StatusCreated {
		t.Fatalf("annex: %d %v", code, venue)
	}
	if got := missing(s.setup(t)); !strings.Contains(got, "1,200 places") {
		t.Errorf("every place is shared among the venues: %q", got)
	}
	place := s.setupURL(s.centre, fmt.Sprintf("venues/%d/", id(venue["id"])))
	if code, res := s.w.Call(s.registrar, http.MethodPut, place, with(map[string]any{"places": 300})); code != http.StatusOK {
		t.Fatalf("places: %d %v", code, res)
	}
	for _, v := range s.setup(t)["venues"].([]any) {
		if v.(map[string]any)["verified"] != false {
			t.Errorf("a school can't verify its own venue: %v", v)
		}
	}

	for _, key := range []string{"inspection", "seating"} {
		if code, res := s.centreFile(t, s.registrar, s.centre, key, "%PDF-1.4 "+key); code != http.StatusCreated {
			t.Fatalf("file: %d %v", code, res)
		}
	}
	if code, _ := s.centreFile(t, s.registrar, s.centre, "other", "%PDF-1.4 x"); code != http.StatusBadRequest {
		t.Errorf("only the documents the sitting asks for: %d", code)
	}
	if code, _ := s.centreFile(t, s.registrar, s.centre, "seating", "plain words"); code != http.StatusBadRequest {
		t.Errorf("only PDFs and pictures: %d", code)
	}
	when := time.Now().AddDate(0, 0, 20).UTC().Truncate(time.Hour).Format(time.RFC3339)
	visit := func(body map[string]any) int {
		code, _ := s.w.Call(s.registrar, http.MethodPut, s.setupURL(s.centre, "visits/"), with(body))
		return code
	}
	if code := visit(map[string]any{"kind": "inspection", "starts_at": time.Now().Add(-time.Hour).Format(time.RFC3339)}); code != http.StatusBadRequest {
		t.Errorf("a date gone by: %d", code)
	}
	for range 2 {
		if code := visit(map[string]any{"kind": "inspection", "starts_at": when}); code != http.StatusOK {
			t.Fatalf("inspection: %d", code)
		}
	}
	if code := visit(map[string]any{"kind": "annex", "venue": id(venue["id"]), "starts_at": when}); code != http.StatusOK {
		t.Errorf("annex inspection: %d", code)
	}

	ready := s.setup(t)
	if missing(ready) != "" || len(ready["visits"].([]any)) != 2 {
		t.Errorf("complete, with one date for each visit: %v", ready)
	}
	offer, fees := ready["offer"].(map[string]any), ready["fees"].(map[string]any)
	if offer["capacity"] != float64(1200) || offer["rooms"] != float64(30) || fees["board_ugx"] != float64(164000) || fees["annex_ugx"] != float64(100000) {
		t.Errorf("the rooms make the places, and the fees are the board's: %v %v", offer, fees)
	}
	if code, res := s.w.Call(s.registrar, http.MethodPost, s.setupURL(s.centre, "submissions/"), exam); code != http.StatusCreated {
		t.Fatalf("submit: %d %v", code, res)
	}
	if code, _ := s.w.Call(s.registrar, http.MethodPost, s.setupURL(s.centre, "submissions/"), exam); code != http.StatusConflict {
		t.Errorf("Maple already has it: %d", code)
	}
	if code, _ := s.centreFile(t, s.registrar, s.centre, "seating", "%PDF-1.4 new"); code != http.StatusConflict {
		t.Errorf("a document stays as it is while Maple checks it: %d", code)
	}
	if got := s.setup(t)["submission"].(map[string]any); got["status"] != "submitted" {
		t.Errorf("waiting for Maple: %v", got)
	}
}

func TestAVenueReachesCandidatesOnceMapleVerifiesIt(t *testing.T) {
	s := newWorld(t)
	s.centreRequirement(t)
	if code, res := s.offer(t, s.centre, s.registrar, 5); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	code, venue := s.w.Call(s.registrar, http.MethodPost, s.setupURL(s.centre, "venues/"),
		map[string]any{"exam": "UCE", "year": s.year, "code": fmt.Sprintf("V%d", s.centre), "name": "New hall", "kind": "main", "places": 5})
	if code != http.StatusCreated {
		t.Fatalf("venue: %d %v", code, venue)
	}
	app := id(s.draft(t, s.learner)["id"])
	centre := fmt.Sprintf("%s%d/", appsURL, app)
	venues := func() int {
		_, res := s.w.Call(s.learner, http.MethodGet, centre+"centre/", nil)
		return len(res["venues"].([]any))
	}
	if n := venues(); n != 0 {
		t.Errorf("an unverified venue is not offered to candidates: %d", n)
	}
	if code, _ := s.w.Call(s.learner, http.MethodPatch, centre, map[string]any{"sitting_centre": id(venue["id"])}); code != http.StatusBadRequest {
		t.Errorf("an unverified venue can't be chosen: %d", code)
	}
	if _, err := s.w.Pool.Exec(context.Background(), `UPDATE exam_sitting_centres SET verified_at = now() WHERE id = $1`, id(venue["id"])); err != nil {
		t.Fatal(err)
	}
	if n := venues(); n != 1 {
		t.Errorf("a verified venue is offered: %d", n)
	}
	if code, _ := s.w.Call(s.registrar, http.MethodPut, s.setupURL(s.centre, fmt.Sprintf("venues/%d/", id(venue["id"]))),
		map[string]any{"exam": "UCE", "year": s.year, "places": 5, "name": "Renamed"}); code != http.StatusConflict {
		t.Errorf("what Maple verified isn't renamed: %d", code)
	}
}

func TestOnlyTheSchoolsOwnLeadersSetUpItsCentre(t *testing.T) {
	s := newWorld(t)
	s.centreRequirement(t)
	code, doc := s.centreFile(t, s.registrar, s.centre, "seating", "%PDF-1.4 plan")
	if code != http.StatusCreated {
		t.Fatalf("file: %d %v", code, doc)
	}
	read := func(user, school int64) int {
		code, _ := s.w.Raw(user, httptest.NewRequest(http.MethodGet, s.setupURL(school, fmt.Sprintf("documents/%d/file/", id(doc["id"]))), nil))
		return code
	}
	if code := read(s.registrar, s.centre); code != http.StatusOK {
		t.Errorf("its own file: %d", code)
	}
	if code := read(s.otherStaff, s.other); code != http.StatusNotFound {
		t.Errorf("another school's file: %d", code)
	}
	for _, user := range []int64{s.otherStaff, s.learner} {
		if code, _ := s.w.Call(user, http.MethodGet, s.setupURL(s.centre, "setup/"), nil); code != http.StatusForbidden {
			t.Errorf("setup is the school's own: %d", code)
		}
		if code := read(user, s.centre); code != http.StatusForbidden {
			t.Errorf("so are its files: %d", code)
		}
	}
	if code, _ := s.w.Call(s.registrar, http.MethodPut, s.setupURL(s.centre, "offers/"),
		map[string]any{"exam": "UCE", "year": s.year, "rooms": 2, "room_capacity": 0}); code != http.StatusBadRequest {
		t.Errorf("rooms seat someone: %d", code)
	}
}

func TestPlacesCantFallBelowTheCandidatesAccepted(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	if code, _ := s.offer(t, s.centre, s.registrar, 2); code != http.StatusOK {
		t.Fatal(code)
	}
	app := id(s.draft(t, s.learner)["id"])
	if _, err := s.w.Pool.Exec(context.Background(), `UPDATE exam_registration_applications SET status = 'accepted' WHERE id = $1`, app); err != nil {
		t.Fatal(err)
	}
	if code, res := s.offer(t, s.centre, s.registrar, 0); code != http.StatusConflict {
		t.Errorf("a place is held: %d %v", code, res)
	}
}

func TestACentresCertificateIsAskedForUntilMapleHasOneThatLasts(t *testing.T) {
	s := newWorld(t)
	s.centreRequirement(t)
	ctx := t.Context()
	if _, err := s.w.Pool.Exec(ctx, `UPDATE national_exam_requirements SET centre_documents = centre_documents || '[{"key":"certificate","label":"Centre registration certificate","required":true}]'
		WHERE exam_code = 'UCE' AND exam_year = $1`, s.year); err != nil {
		t.Fatal(err)
	}
	asked := func() bool { return strings.Contains(missing(s.setup(t)), "Centre registration certificate") }
	certificate := func(until string) {
		if _, err := s.w.Pool.Exec(ctx, `UPDATE network_exam_centres SET board_ref = 'UNEB-1', valid_from = '2020-01-01', valid_until = $2 WHERE school_id = $1`, s.centre, until); err != nil {
			t.Fatal(err)
		}
	}
	if !asked() {
		t.Error("a centre without a certificate on record sends one")
	}
	certificate(fmt.Sprintf("%d-05-09", s.year))
	if !asked() {
		t.Error("one that ends the day before the papers start isn't enough")
	}
	certificate(fmt.Sprintf("%d-12-31", s.year))
	if asked() {
		t.Error("asked for a certificate Maple already has")
	}
}
