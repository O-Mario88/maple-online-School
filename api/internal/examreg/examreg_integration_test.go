package examreg

import (
	"bytes"
	"context"
	"fmt"
	"math/rand/v2"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	examsURL = "/api/v1/national-exams/"
	appsURL  = "/api/v1/national-exams/applications/"
)

type world struct {
	w                       *testkit.World
	year                    int
	admin                   int64
	centre, unverified      int64
	other                   int64
	registrar, otherStaff   int64
	learner, second, parent int64
}

// declared is what a learner sends with their application.
var declared = map[string]any{"declaration": true}

func school(w *testkit.World, name string, verified bool) int64 {
	w.T.Helper()
	id := w.School(name)
	ctx := context.Background()
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO network_profiles (school_id, slug, town, district, curricula, levels, stay, mode, programs, facilities, blurb,
		  learners, verified_at, published_at)
		VALUES ($1, $2, 'Town', 'Wakiso', '{UNEB}', '{O-Level}', 'Day', 'Physical', '{}', '{Library}', 'A test school.', 400, now(), now())`,
		id, fmt.Sprintf("exam-%d", id)); err != nil {
		w.T.Fatalf("profile: %v", err)
	}
	// A school is a centre by its number alone, once Maple has verified the school.
	number := any(nil)
	if verified {
		number = centreNumberOf(id)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO network_exam_centres (school_id, boards, exams, external, centre_number)
		VALUES ($1, '{UNEB}', '{UCE,UACE}', true, $2)`, id, number); err != nil {
		w.T.Fatalf("centre: %v", err)
	}
	return id
}

func centreNumberOf(school int64) string { return fmt.Sprintf("X%d", school) }

// number is the centre number of the school the learners apply to.
func (s world) number() string { return centreNumberOf(s.centre) }

func newWorld(t *testing.T) world {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser, media.DiskBlobs{Dir: t.TempDir()}).Mount(r)
	w.Router = r
	s := world{w: w, year: 2030 + rand.IntN(60)}
	s.admin = w.Person("admin", "", 0)
	s.centre = school(w, "Centre College", true)
	s.unverified = school(w, "Unverified College", false)
	s.other = school(w, "Other College", true)
	s.registrar = w.Person("teacher", "registrar", s.centre)
	s.otherStaff = w.Person("teacher", "registrar", s.other)
	s.learner = w.Person("student", "", 0)
	s.second = w.Person("student", "", 0)
	s.parent = w.Person("parent", "", 0)
	w.LinkParent(s.parent, s.learner, "approved")
	ctx := context.Background()
	t.Cleanup(func() {
		schools := []int64{s.centre, s.unverified, s.other}
		_, _ = w.Pool.Exec(ctx, `UPDATE exam_registration_applications SET evidence_document_id = NULL WHERE school_id = ANY($1)`, schools)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM exam_registration_applications WHERE school_id = ANY($1)`, schools)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM exam_appointment_slots WHERE school_id = ANY($1)`, schools)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM exam_sitting_centres WHERE school_id = ANY($1)`, schools)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM exam_centre_offers WHERE school_id = ANY($1)`, schools)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM national_exam_requirements WHERE verified_by = $1`, s.admin)
	})
	return s
}

func (s world) requirement(t *testing.T) {
	t.Helper()
	today := time.Now()
	body := map[string]any{
		"exam": "UCE", "year": s.year, "category": "private",
		"opens_on": today.AddDate(0, 0, -1).Format(time.DateOnly), "closes_on": today.AddDate(0, 0, 30).Format(time.DateOnly),
		"late_closes_on": today.AddDate(0, 0, 60).Format(time.DateOnly), "late_surcharge_pct": 50, "board_fee_ugx": 164000,
		"eligibility":       []string{"Sat PLE and passed"},
		"documents":         []map[string]any{{"key": "ple", "label": "PLE result slip", "required": true}, {"key": "photo", "label": "Passport photo", "required": false}},
		"guardian_required": false, "practical_subjects": []string{"BIO", "CHE", "PHY", "ICT"}, "source_url": "https://www.monitor.co.ug/uganda/news/national/uneb-sets-june-30-deadline-for-2026-national-exams-registration-5477664",
		"verified_on": today.Format(time.DateOnly), "exams_start_on": fmt.Sprintf("%d-05-10", s.year),
	}
	if code, res := s.w.Call(s.learner, http.MethodPut, examsURL+"requirements/", body); code != http.StatusForbidden {
		t.Errorf("only Maple's administrators set requirements: %d %v", code, res)
	}
	if code, res := s.w.Call(s.admin, http.MethodPut, examsURL+"requirements/", body); code != http.StatusOK {
		t.Fatalf("requirements: %d %v", code, res)
	}
}

func (s world) offer(t *testing.T, school, staff int64, capacity int) (int, map[string]any) {
	t.Helper()
	return s.w.Call(staff, http.MethodPut, fmt.Sprintf("/api/v1/schools/%d/exam-centre/offers/", school),
		map[string]any{"exam": "UCE", "year": s.year, "capacity": capacity, "centre_charge_ugx": 30000,
			"practical_subjects": []string{"BIO", "CHE", "PHY", "ICT"}})
}

func (s world) draft(t *testing.T, learner int64) map[string]any {
	t.Helper()
	code, app := s.w.Call(learner, http.MethodPost, appsURL, map[string]any{"exam": "UCE", "year": s.year, "category": "private", "school": s.centre})
	if code != http.StatusCreated {
		t.Fatalf("draft: %d %v", code, app)
	}
	return app
}

func (s world) upload(t *testing.T, learner int64, app int64, key string) (int, string) {
	t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	_ = mw.WriteField("doc_key", key)
	part, _ := mw.CreateFormFile("file", "slip.pdf")
	_, _ = part.Write([]byte("%PDF-1.4 a result slip"))
	_ = mw.Close()
	req := httptest.NewRequest(http.MethodPost, fmt.Sprintf("%s%d/documents/", appsURL, app), &buf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	return s.w.Raw(learner, req)
}

func (s world) act(staff, school, app int64, action string, body any) (int, map[string]any) {
	return s.w.Call(staff, http.MethodPost, fmt.Sprintf("/api/v1/schools/%d/exam-applications/%d/%s/", school, app, action), body)
}

func id(v any) int64 { f, _ := v.(float64); return int64(f) }

func TestOnlySchoolsWithACentreNumberAreListedForTheSitting(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	if code, res := s.offer(t, s.unverified, s.registrar, 5); code != http.StatusForbidden {
		t.Errorf("staff of another school can't set its offer: %d %v", code, res)
	}
	unverifiedStaff := s.w.Person("teacher", "registrar", s.unverified)
	if code, _ := s.offer(t, s.unverified, unverifiedStaff, 5); code != http.StatusConflict {
		t.Errorf("a school without a centre number can't take candidates: %d", code)
	}
	if code, res := s.offer(t, s.centre, s.registrar, 2); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	code, exams := s.w.Call(s.learner, http.MethodGet, examsURL, nil)
	if code != http.StatusOK {
		t.Fatalf("exams: %d %v", code, exams)
	}
	found := false
	for _, e := range exams["results"].([]any) {
		e := e.(map[string]any)
		for _, r := range e["requirements"].([]any) {
			r := r.(map[string]any)
			if e["code"] == "UCE" && id(r["year"]) == int64(s.year) {
				found = r["board_fee_ugx"] == float64(164000) && r["source_url"] != "" && r["verified_on"] != ""
			}
		}
	}
	if !found {
		t.Errorf("the sitting's verified requirements with their source: %v", exams)
	}
	code, centres := s.w.Call(s.learner, http.MethodGet, fmt.Sprintf("%scentres/?exam=UCE&year=%d", examsURL, s.year), nil)
	if code != http.StatusOK {
		t.Fatalf("centres: %d %v", code, centres)
	}
	for _, x := range centres["results"].([]any) {
		if id(x.(map[string]any)["school"]) == s.unverified {
			t.Errorf("a school without a centre number is listed: %v", x)
		}
	}
	c := centreIn(t, centres, s.centre)
	if id(c["places_left"]) != 2 || id(c["total_fee_ugx"]) != 194000 || c["verified"] != true {
		t.Errorf("places, the board's fee plus the centre's charge, verified: %v", c)
	}
}

func TestALearnerAppliesThroughToOfficialRegistrationWithoutBeingEnrolled(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	if code, res := s.offer(t, s.centre, s.registrar, 5); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	app := s.draft(t, s.learner)
	appID := id(app["id"])
	if app["status"] != "draft" || app["next_party"] != "learner" || app["official"] != false {
		t.Errorf("a new application is a draft for the learner, not registration: %v", app)
	}
	if code, _ := s.w.Call(s.learner, http.MethodPost, appsURL, map[string]any{"exam": "UCE", "year": s.year, "category": "private", "school": s.other}); code != http.StatusConflict {
		t.Errorf("one live application per examination and year: %d", code)
	}
	url := fmt.Sprintf("%s%d/", appsURL, appID)
	if code, res := s.w.Call(s.learner, http.MethodPatch, url, map[string]any{"draft_step": "academic",
		"personal": map[string]any{"full_name": "Test Learner", "date_of_birth": "2009-04-02"},
		"academic": map[string]any{"previous_school": "Home study", "ple_year": 2022}, "subjects": append(slices.Clone(ugandaS4Core), "ICT")}); code != http.StatusOK {
		t.Fatalf("save draft: %d %v", code, res)
	}
	if code, _ := s.w.Call(s.second, http.MethodGet, url, nil); code != http.StatusNotFound {
		t.Errorf("another learner can't read it: %d", code)
	}
	code, res := s.w.Call(s.learner, http.MethodPost, url+"submit/", declared)
	if code != http.StatusBadRequest {
		t.Errorf("the required PLE slip is missing: %d %v", code, res)
	}
	if code, body := s.upload(t, s.learner, appID, "ple"); code != http.StatusCreated {
		t.Fatalf("upload: %d %s", code, body)
	}
	if code, res := s.w.Call(s.learner, http.MethodPost, url+"submit/", declared); code != http.StatusOK || res["status"] != "submitted" || res["next_party"] != "school" {
		t.Fatalf("submit: %d %v", code, res)
	}
	if n := s.w.Notes(s.registrar, "exam_registration"); n != 1 {
		t.Errorf("the centre's registrar is told: %d", n)
	}
	schoolList := fmt.Sprintf("/api/v1/schools/%d/exam-applications/", s.centre)
	if code, _ := s.w.Call(s.otherStaff, http.MethodGet, schoolList, nil); code != http.StatusForbidden {
		t.Errorf("another school's staff can't read the centre's applications: %d", code)
	}
	if code, _ := s.act(s.otherStaff, s.other, appID, "accept", nil); code != http.StatusNotFound {
		t.Errorf("another school can't decide it: %d", code)
	}
	code, list := s.w.Call(s.registrar, http.MethodGet, schoolList, nil)
	if code != http.StatusOK || len(list["results"].([]any)) != 1 {
		t.Fatalf("the centre sees it: %d %v", code, list)
	}
	if code, res := s.act(s.registrar, s.centre, appID, "request_info", map[string]any{"note": "Send a clearer slip"}); code != http.StatusOK || res["next_party"] != "learner" {
		t.Fatalf("request information: %d %v", code, res)
	}
	if n := s.w.Notes(s.learner, "exam_registration"); n != 1 {
		t.Errorf("the learner is told what's needed: %d", n)
	}
	if code, _ := s.upload(t, s.learner, appID, "ple"); code != http.StatusCreated {
		t.Errorf("replace the slip: %d", code)
	}
	if code, res := s.w.Call(s.learner, http.MethodPost, url+"submit/", declared); code != http.StatusOK || res["status"] != "submitted" {
		t.Fatalf("resubmit: %d %v", code, res)
	}
	s.openDocs(t, s.registrar, s.centre, appID)
	if code, res := s.act(s.registrar, s.centre, appID, "accept", nil); code != http.StatusOK || res["status"] != "accepted" || res["official"] != false {
		t.Fatalf("acceptance is not official registration: %d %v", code, res)
	}
	start := time.Now().Add(72 * time.Hour).UTC().Truncate(time.Hour)
	code, slot := s.w.Call(s.registrar, http.MethodPost, fmt.Sprintf("/api/v1/schools/%d/exam-centre/slots/", s.centre),
		map[string]any{"starts_at": start.Format(time.RFC3339), "ends_at": start.Add(time.Hour).Format(time.RFC3339), "places": 1, "location": "Admin block", "office": "Registrar"})
	if code != http.StatusCreated {
		t.Fatalf("slot: %d %v", code, slot)
	}
	code, booked := s.w.Call(s.learner, http.MethodPost, url+"appointments/", map[string]any{"slot": id(slot["id"])})
	if code != http.StatusOK || booked["status"] != "appointment_scheduled" || booked["appointment"] == nil {
		t.Fatalf("book: %d %v", code, booked)
	}
	if ref, _ := booked["reference"].(string); ref == "" {
		t.Errorf("an application reference to bring: %v", booked)
	}
	s.checkVisit(t, appID)
	for _, step := range []string{"verified", "official_pending"} {
		if code, res := s.act(s.registrar, s.centre, appID, step, nil); code != http.StatusOK {
			t.Fatalf("%s: %d %v", step, code, res)
		}
	}
	if code, res := s.act(s.registrar, s.centre, appID, "confirm", map[string]any{}); code != http.StatusBadRequest {
		t.Errorf("official registration needs the board's evidence: %d %v", code, res)
	}
	s.evidence(t, appID)
	code, done := s.act(s.registrar, s.centre, appID, "confirm", map[string]any{"evidence_kind": "index_number", "evidence_ref": "U0000/123", "evidence_on": time.Now().Format(time.DateOnly), "registration_centre": s.number(), "sitting_centre": s.number()})
	if code != http.StatusOK || done["status"] != "official_confirmed" || done["official"] != true {
		t.Fatalf("confirm: %d %v", code, done)
	}
	code, tl := s.w.Call(s.learner, http.MethodGet, url+"timeline/", nil)
	if code != http.StatusOK || len(tl["events"].([]any)) < 9 {
		t.Errorf("every step is on the timeline: %d %v", code, tl)
	}
	var enrolled int
	if err := s.w.Pool.QueryRow(context.Background(), `SELECT
		(SELECT count(*) FROM institutions_institutionmembership WHERE user_id = $1 AND institution_id = $2) +
		(SELECT count(*) FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id WHERE e.student_id = $1 AND c.institution_id = $2)`,
		s.learner, s.centre).Scan(&enrolled); err != nil || enrolled != 0 {
		t.Errorf("registering for an examination never enrols the learner: %d %v", enrolled, err)
	}
	if n := s.w.Notes(s.parent, "exam_registration"); n == 0 {
		t.Errorf("the approved parent hears of the official registration")
	}
}

func TestAppointmentsAndCentreCapacityCannotBeOverbooked(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	if code, res := s.offer(t, s.centre, s.registrar, 1); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	apps := []int64{}
	for _, learner := range []int64{s.learner, s.second} {
		app := id(s.draft(t, learner)["id"])
		if code, _ := s.upload(t, learner, app, "ple"); code != http.StatusCreated {
			t.Fatalf("upload")
		}
		s.choose(t, learner, app)
		if code, res := s.w.Call(learner, http.MethodPost, fmt.Sprintf("%s%d/submit/", appsURL, app), declared); code != http.StatusOK {
			t.Fatalf("submit: %d %v", code, res)
		}
		apps = append(apps, app)
	}
	s.openDocs(t, s.registrar, s.centre, apps[0])
	if code, _ := s.act(s.registrar, s.centre, apps[0], "accept", nil); code != http.StatusOK {
		t.Fatalf("first accept")
	}
	s.openDocs(t, s.registrar, s.centre, apps[1])
	if code, res := s.act(s.registrar, s.centre, apps[1], "accept", nil); code != http.StatusConflict {
		t.Errorf("the centre's places are full: %d %v", code, res)
	}
	if code, res := s.act(s.registrar, s.centre, apps[1], "waitlist", nil); code != http.StatusOK || res["status"] != "waitlisted" {
		t.Errorf("waitlist: %d %v", code, res)
	}
	start := time.Now().Add(48 * time.Hour).UTC().Truncate(time.Hour)
	_, slot := s.w.Call(s.registrar, http.MethodPost, fmt.Sprintf("/api/v1/schools/%d/exam-centre/slots/", s.centre),
		map[string]any{"starts_at": start.Format(time.RFC3339), "ends_at": start.Add(time.Hour).Format(time.RFC3339), "places": 1, "location": "Hall"})
	if code, _ := s.w.Call(s.second, http.MethodPost, fmt.Sprintf("%s%d/appointments/", appsURL, apps[1]), map[string]any{"slot": id(slot["id"])}); code != http.StatusConflict {
		t.Errorf("only an accepted application books a visit: %d", code)
	}
	if code, _ := s.w.Call(s.learner, http.MethodPost, fmt.Sprintf("%s%d/appointments/", appsURL, apps[0]), map[string]any{"slot": id(slot["id"])}); code != http.StatusOK {
		t.Fatalf("book")
	}
	code, mine := s.w.Call(s.learner, http.MethodGet, appsURL, nil)
	if code != http.StatusOK || len(mine["results"].([]any)) != 1 {
		t.Errorf("My Applications lists the learner's own: %d %v", code, mine)
	}
	code, docs := s.w.Call(s.second, http.MethodGet, fmt.Sprintf("%s%d/", appsURL, apps[1]), nil)
	if code != http.StatusOK || len(docs["documents"].([]any)) != 1 {
		t.Fatalf("the second learner's documents: %d %v", code, docs)
	}
	doc := id(docs["documents"].([]any)[0].(map[string]any)["id"])
	if code, _ := s.w.Call(s.learner, http.MethodGet, fmt.Sprintf("%s%d/documents/%d/file/", appsURL, apps[1], doc), nil); code != http.StatusNotFound {
		t.Errorf("a learner can't fetch another's document: %d", code)
	}
	if code, _ := s.w.Raw(s.registrar, httptest.NewRequest(http.MethodGet, fmt.Sprintf("/api/v1/schools/%d/exam-applications/%d/documents/%d/file/", s.centre, apps[1], doc), nil)); code != http.StatusOK {
		t.Errorf("the centre reads a document sent to it: %d", code)
	}
	if code, res := s.w.Call(s.learner, http.MethodPost, fmt.Sprintf("%s%d/withdraw/", appsURL, apps[0]), nil); code != http.StatusOK || res["status"] != "withdrawn" {
		t.Errorf("withdraw: %d %v", code, res)
	}
}
