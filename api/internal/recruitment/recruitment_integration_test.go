package recruitment

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type world struct {
	w                     *testkit.World
	school, other         int64
	registrar, otherStaff int64
	teacher               int64
	independent, moving   int64
	browsing, declined    int64
	apps                  map[int64]int64
	blobs                 media.DiskBlobs
}

func listed(w *testkit.World, name string) int64 {
	w.T.Helper()
	id := w.School(name)
	if _, err := w.Pool.Exec(context.Background(), `
		INSERT INTO network_profiles (school_id, slug, town, district, curricula, levels, stay, mode, blurb, verified_at, published_at)
		VALUES ($1, $2, 'Town', 'Wakiso', '{UNEB}', '{O-Level}', 'Day', 'Physical', 'A test school.', now(), now())`,
		id, fmt.Sprintf("recruit-%d", id)); err != nil {
		w.T.Fatalf("profile: %v", err)
	}
	return id
}

func apply(w *testkit.World, school, learner int64, submitted bool) int64 {
	w.T.Helper()
	var id int64
	query := `INSERT INTO network_applications (school_id, user_id) VALUES ($1, $2) RETURNING id`
	if submitted {
		query = `INSERT INTO network_applications (school_id, user_id, status, shared, consent_text, consented_at, submitted_at)
			VALUES ($1, $2, 'submitted', '{"applying_for":"Senior Two (S.2)","applicant":{"first":"Test","last":"Learner"},
			  "current":{"school":"Home study"},"guardian":{},"academic":{"stream":""},"documents":[]}', 'I agree', now(), now()) RETURNING id`
	}
	if err := w.Pool.QueryRow(context.Background(), query, school, learner).Scan(&id); err != nil {
		w.T.Fatalf("application: %v", err)
	}
	return id
}

func newWorld(t *testing.T) world {
	w := testkit.New(t)
	r := chi.NewRouter()
	blobs := media.DiskBlobs{Dir: t.TempDir()}
	NewHandler(w.Pool, w.Auth.RequireUser).WithBlobs(blobs).Mount(r)
	w.Router = r
	s := world{w: w, apps: map[int64]int64{}, blobs: blobs}
	s.school = listed(w, "Recruiting College")
	s.other = listed(w, "Other College")
	s.registrar = w.Person("teacher", "registrar", s.school)
	s.otherStaff = w.Person("teacher", "registrar", s.other)
	s.teacher = w.Person("teacher", "teacher", s.school)
	s.independent = w.Person("student", "", 0)
	s.moving = w.Person("student", "student", s.other)
	s.browsing = w.Person("student", "", 0)
	s.declined = w.Person("student", "", 0)
	for _, l := range []int64{s.independent, s.moving, s.declined} {
		s.apps[l] = apply(w, s.school, l, true)
	}
	s.apps[s.browsing] = apply(w, s.school, s.browsing, false)
	ctx := context.Background()
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM learner_transitions WHERE school_id = ANY($1)`, []int64{s.school, s.other})
	})
	return s
}

func (s world) path(rest string) string {
	return fmt.Sprintf("/api/v1/schools/%d/recruitment/%s", s.school, rest)
}

func (s world) act(learner int64, action string) (int, map[string]any) {
	return s.w.Call(s.registrar, http.MethodPost, s.path(fmt.Sprintf("applications/%d/%s/", s.apps[learner], action)), map[string]any{})
}

func names(list any) []int64 {
	out := []int64{}
	for _, v := range list.([]any) {
		out = append(out, int64(v.(map[string]any)["learner"].(float64)))
	}
	return out
}

func TestOnlyTheSchoolsAdmissionsStaffSeeRecruitment(t *testing.T) {
	s := newWorld(t)
	for _, who := range []int64{s.otherStaff, s.teacher, s.independent} {
		if code, _ := s.w.Call(who, http.MethodGet, s.path(""), nil); code != http.StatusForbidden {
			t.Errorf("user %d must not see the school's recruitment: %d", who, code)
		}
	}
	if code, _ := s.w.Call(s.otherStaff, http.MethodPost, fmt.Sprintf("/api/v1/schools/%d/recruitment/applications/%d/admit/", s.other, s.apps[s.independent]), map[string]any{}); code != http.StatusNotFound {
		t.Errorf("another school can't act on this school's application: %d", code)
	}
}

func TestAdmittingAndConfirmingEnrolmentCountsATransitionOnce(t *testing.T) {
	s := newWorld(t)
	parent := s.w.Person("parent", "", 0)
	s.w.LinkParent(parent, s.independent, "approved")
	code, page := s.w.Call(s.registrar, http.MethodGet, s.path(""), nil)
	if code != http.StatusOK {
		t.Fatalf("page: %d %v", code, page)
	}
	if got := names(page["prospective"]); len(got) != 4 {
		t.Errorf("the three who applied and the one filling in the form are listed: %v", got)
	}
	if code, _ := s.act(s.browsing, "admit"); code != http.StatusNotFound {
		t.Errorf("an unsent application can't be admitted: %d", code)
	}
	if code, _ := s.act(s.independent, "enrol"); code != http.StatusConflict {
		t.Errorf("enrolment is confirmed only after admission: %d", code)
	}
	if code, res := s.act(s.independent, "admit"); code != http.StatusOK || res["status"] != "admitted" {
		t.Fatalf("admit: %d %v", code, res)
	}
	if n := s.w.Notes(s.independent, "school_admission"); n != 1 {
		t.Errorf("the learner hears of the offer: %d", n)
	}
	// The learner's notice opens their applications; a parent, who can't open those, gets the school's profile.
	for who, want := range map[int64]string{s.independent: "/learn/applications?tab=admission", parent: fmt.Sprintf("/network/schools/recruit-%d", s.school)} {
		var link string
		if err := s.w.Pool.QueryRow(context.Background(), `SELECT link FROM inbox_notifications WHERE user_id = $1 AND kind = 'school_admission'`, who).Scan(&link); err != nil || link != want {
			t.Errorf("the offer's notice opens %q, %v; want %q", link, err, want)
		}
	}
	code, res := s.act(s.independent, "enrol")
	if code != http.StatusOK || res["status"] != "enrolled" || res["counted"] != true {
		t.Fatalf("enrol: %d %v", code, res)
	}
	if tr := res["transition"].(map[string]any); tr["from"] != "independent" {
		t.Errorf("a learner with no school moves from independent learning: %v", tr)
	}
	code, again := s.act(s.independent, "enrol")
	if code != http.StatusOK || again["counted"] != false {
		t.Errorf("confirming twice never counts twice: %d %v", code, again)
	}
	var transitions, members int
	ctx := context.Background()
	_ = s.w.Pool.QueryRow(ctx, `SELECT count(*) FROM learner_transitions WHERE learner_id = $1 AND school_id = $2`, s.independent, s.school).Scan(&transitions)
	_ = s.w.Pool.QueryRow(ctx, `SELECT count(*) FROM institutions_institutionmembership WHERE user_id = $1 AND institution_id = $2 AND role = 'student' AND status = 'active'`,
		s.independent, s.school).Scan(&members)
	if transitions != 1 || members != 1 {
		t.Errorf("one transition and one enrolment: %d %d", transitions, members)
	}

	if code, _ := s.act(s.moving, "admit"); code != http.StatusOK {
		t.Fatalf("admit the second")
	}
	if code, res := s.act(s.moving, "enrol"); code != http.StatusOK || res["transition"].(map[string]any)["from"] != "school" {
		t.Errorf("a learner already at a school moves between schools: %d %v", code, res)
	}
	if code, res := s.act(s.declined, "decline"); code != http.StatusOK || res["status"] != "declined" {
		t.Errorf("decline: %d %v", code, res)
	}
	if code, _ := s.act(s.declined, "admit"); code != http.StatusConflict {
		t.Errorf("a declined application stays closed: %d", code)
	}

	_, page = s.w.Call(s.registrar, http.MethodGet, s.path(""), nil)
	kpis := page["kpis"].(map[string]any)
	if kpis["independent_transitions_12m"] != float64(1) || kpis["transitions_12m"] != float64(2) || kpis["admissions_this_month"] != float64(2) {
		t.Errorf("transitions and confirmed admissions: %v", kpis)
	}
	if kpis["external_candidates"] != float64(0) {
		t.Errorf("no applicant is left waiting: %v", kpis)
	}
	funnel := page["funnel"].(map[string]any)
	if funnel["applied"] != float64(3) || funnel["admitted"] != float64(2) {
		t.Errorf("the school's own applicants are counted exactly: %v", funnel)
	}
	if funnel["engaged"] != nil {
		t.Errorf("visitor figures under five people stay hidden: %v", funnel)
	}
	if kpis["active_enrolments"] != float64(2) || kpis["active_enrolments_before"] != float64(0) {
		t.Errorf("the two who joined are the school's only learners, and nobody was a month ago: %v", kpis)
	}
	if len(page["trend"].([]any)) != 12 || len(page["admitted"].([]any)) != 0 {
		t.Errorf("twelve months of trend, nobody left awaiting confirmation: %v", page)
	}
}

// D-22: the school opens the very files a learner attached to the application they sent it, and no other school can.
func TestTheSchoolOpensTheFilesAnApplicantAttached(t *testing.T) {
	s := newWorld(t)
	ctx := context.Background()
	file := func(app int64, key, text string) {
		blob := fmt.Sprintf("network-applications/%d/%s", app, key)
		if err := s.blobs.Put(ctx, blob, []byte(text)); err != nil {
			t.Fatal(err)
		}
		if _, err := s.w.Pool.Exec(ctx, `INSERT INTO network_application_files (application_id, doc_key, file_name, mime_type, size_bytes, blob_key)
			VALUES ($1, $2, $3, 'application/pdf', $4, $5)`, app, key, key+".pdf", len(text), blob); err != nil {
			t.Fatal(err)
		}
	}
	sent, started := s.apps[s.independent], s.apps[s.browsing]
	file(sent, "report", "%PDF-1.4 the learner's report")
	file(started, "report", "%PDF-1.4 not sent yet")
	open := func(user, school, app int64) (int, string) {
		return s.w.Raw(user, httptest.NewRequest(http.MethodGet, fmt.Sprintf("/api/v1/schools/%d/recruitment/applications/%d/documents/report/", school, app), nil))
	}
	if code, body := open(s.registrar, s.school, sent); code != http.StatusOK || body != "%PDF-1.4 the learner's report" {
		t.Errorf("the registrar opens the file: %d %q", code, body)
	}
	if code, _ := open(s.otherStaff, s.school, sent); code != http.StatusForbidden {
		t.Errorf("another school's registrar: want 403, got %d", code)
	}
	if code, _ := open(s.otherStaff, s.other, sent); code != http.StatusNotFound {
		t.Errorf("another school asking through its own page: want 404, got %d", code)
	}
	if code, _ := open(s.teacher, s.school, sent); code != http.StatusForbidden {
		t.Errorf("a teacher: want 403, got %d", code)
	}
	if code, _ := open(s.registrar, s.school, started); code != http.StatusNotFound {
		t.Errorf("a file on an application not yet sent: want 404, got %d", code)
	}
}
