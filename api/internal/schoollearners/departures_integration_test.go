package schoollearners

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/quicksignin"
)

func (w world) squad(t *testing.T, class, member int64) int64 {
	id := w.id(t, `INSERT INTO study_squads (slug, name, join_code, class_id) VALUES ('leave-' || gen_random_uuid(), 'Leavers', gen_random_uuid()::text, $1) RETURNING id`, class)
	w.exec(t, `INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name) VALUES ($1, $2, 'm', 'Ruth')`, id, member)
	return id
}

func day(offset int) string {
	return time.Now().In(kampala).AddDate(0, 0, offset).Format(time.DateOnly)
}

func (w world) leavePath(learner int64) string {
	return w.url(fmt.Sprintf("learners/%d/departure/", learner))
}

// Audit A71 (SR09, WDR-screen): no page or operation ended a learner's place at a school.
func TestASchoolEndsALearnersPlace(t *testing.T) {
	w := newWorld(t)
	ruth := w.learner(t, "Ruth Apio", "LV-1-"+fmt.Sprint(w.school))
	parent := w.Person("parent", "", 0)
	w.LinkParent(parent, ruth, "approved")
	w.Enrol(w.s1, ruth)
	w.Enrol(w.maths, ruth)
	squad := w.squad(t, w.maths, ruth)
	body := map[string]any{"kind": "transfer", "new_school": "Gulu High School", "last_day": day(0), "reason": "The family is moving to Gulu."}

	for name, bad := range map[string]map[string]any{
		"no reason":    {"kind": "left", "last_day": day(0), "reason": " "},
		"no such kind": {"kind": "expelled", "last_day": day(0), "reason": "x"},
		"not a day":    {"kind": "left", "last_day": "31 Dec", "reason": "x"},
		"years ahead":  {"kind": "left", "last_day": day(800), "reason": "x"},
	} {
		if code, out := w.Call(w.registrar, http.MethodPost, w.leavePath(ruth), bad); code != http.StatusBadRequest {
			t.Errorf("%s: %d %v", name, code, out)
		}
	}
	w.must(t, w.teacher, http.MethodPost, w.leavePath(ruth), body, http.StatusForbidden)
	w.must(t, w.outsider, http.MethodPost, w.leavePath(ruth), body, http.StatusForbidden)
	if out := w.must(t, w.registrar, http.MethodPost, w.leavePath(ruth), body, http.StatusCreated); out["ended"] != true {
		t.Errorf("a last day of today ends it now: %v", out)
	}

	page := w.must(t, w.head, http.MethodGet, w.url("learners/"), nil, http.StatusOK)
	if row(t, page, ruth) != nil {
		t.Error("still listed as at the school")
	}
	left := row(t, w.must(t, w.head, http.MethodGet, w.url("learners/?status=left"), nil, http.StatusOK), ruth)
	if d, _ := left["departure"].(map[string]any); d == nil || d["kind"] != "transfer" || d["new_school"] != "Gulu High School" || d["last_day"] != day(0) || d["ended"] != true {
		t.Errorf("the list of those who left says where to and when: %v", left)
	}
	if in := w.in(t, ruth); len(in) != 0 {
		t.Errorf("still in classes %v", in)
	}
	if n := w.id(t, `SELECT count(*) FROM study_squad_members WHERE squad_id = $1 AND user_id = $2 AND removed_at IS NULL`, squad, ruth); n != 0 {
		t.Error("still in the class's squad")
	}
	if w.Notes(ruth, "school_place_ended") != 1 || w.Notes(parent, "school_place_ended") != 1 || w.Notes(w.teacher, "school_place_ended") != 1 {
		t.Error("the learner, their parent and the class teacher are each told once")
	}
	w.must(t, w.registrar, http.MethodPost, w.leavePath(ruth), body, http.StatusConflict)

	// A mistake: the school takes her back, and puts her in a class again.
	w.must(t, w.registrar, http.MethodDelete, w.leavePath(ruth), nil, http.StatusOK)
	back := row(t, w.must(t, w.head, http.MethodGet, w.url("learners/"), nil, http.StatusOK), ruth)
	if back == nil || back["class"] != "" || back["departure"] != nil {
		t.Errorf("taken back: %v", back)
	}
	w.must(t, w.registrar, http.MethodDelete, w.leavePath(ruth), nil, http.StatusNotFound)
}

func TestAPlannedDepartureWaitsForTheLastDay(t *testing.T) {
	w := newWorld(t)
	ruth := w.learner(t, "Ruth Apio", "LV-2-"+fmt.Sprint(w.school))
	w.Enrol(w.s1, ruth)
	plan := map[string]any{"kind": "left", "last_day": day(5), "reason": "Finishing early."}
	if out := w.must(t, w.registrar, http.MethodPost, w.leavePath(ruth), plan, http.StatusCreated); out["ended"] != false {
		t.Errorf("planned: %v", out)
	}
	r := row(t, w.must(t, w.head, http.MethodGet, w.url("learners/"), nil, http.StatusOK), ruth)
	if d, _ := r["departure"].(map[string]any); r["class"] != "S1" || d == nil || d["ended"] != false {
		t.Errorf("still here until then: %v", r)
	}
	at := func(days int) time.Time { return time.Now().In(kampala).AddDate(0, 0, days) }
	if _, err := EndDue(t.Context(), w.Pool, at(5)); err != nil || !w.in(t, ruth)[w.s1] {
		t.Errorf("the last day is a school day: %v", err)
	}
	w.must(t, w.registrar, http.MethodDelete, w.leavePath(ruth), nil, http.StatusOK)
	if _, err := EndDue(t.Context(), w.Pool, at(6)); err != nil || !w.in(t, ruth)[w.s1] {
		t.Errorf("a plan the school dropped ends nothing: %v", err)
	}
	w.must(t, w.registrar, http.MethodPost, w.leavePath(ruth), plan, http.StatusCreated)
	if n, err := EndDue(t.Context(), w.Pool, at(6)); err != nil || n < 1 || w.in(t, ruth)[w.s1] {
		t.Errorf("the day after, the place ends: %d %v", n, err)
	}
}

// A learner a school imported has no email or password: their badge is their only way to the work that stays theirs.
func TestALearnerWhoLeftStillOpensTheirWorkWithTheirBadge(t *testing.T) {
	w := newWorld(t)
	ruth := w.learner(t, "Ruth Apio", "")
	badge, err := quicksignin.NewBadge()
	if err != nil {
		t.Fatal(err)
	}
	if err := badge.Give(t.Context(), dbgen.New(w.Pool), w.school, ruth, w.head); err != nil {
		t.Fatal(err)
	}
	quicksignin.NewHandler(w.Pool, w.Tokens, w.Auth.RequireUser).Mount(w.Router.(chi.Router))
	may := func() bool {
		code, _ := w.Call(0, http.MethodPost, "/api/v1/auth/badge/", map[string]any{"badge": badge.Code, "pin": badge.PIN})
		return code == http.StatusOK
	}
	if !may() {
		t.Fatal("the badge should work while she is at the school")
	}
	w.must(t, w.registrar, http.MethodPost, w.leavePath(ruth), map[string]any{"kind": "left", "last_day": day(0), "reason": "Moving."}, http.StatusCreated)
	if !may() {
		t.Error("the badge stopped when she left, and with it her own copy of her work")
	}
	w.must(t, w.registrar, http.MethodDelete, w.leavePath(ruth), nil, http.StatusOK)
	w.exec(t, `UPDATE institutions_institutionmembership SET status = 'suspended' WHERE user_id = $1`, ruth)
	if may() {
		t.Error("a learner the school suspended signs in with their badge")
	}
}

func TestATransferLetterCarriesTheReportCards(t *testing.T) {
	w := newWorld(t)
	ruth := w.learner(t, "Ruth Apio", "LV-3-"+fmt.Sprint(w.school))
	w.Enrol(w.s1, ruth)
	letter := w.url(fmt.Sprintf("learners/%d/transfer-letter.pdf", ruth))
	w.must(t, w.registrar, http.MethodGet, letter, nil, http.StatusNotFound)
	term := w.Term(w.school)
	w.exec(t, `INSERT INTO grading_reportcard (overall_score, overall_grade_letter, is_published, published_at, generated_at, institution_id, student_id, term_id, class_id)
		VALUES (81.5, 'A', true, now(), now(), $1, $2, $3, $4)`, w.school, ruth, term, w.s1)
	w.must(t, w.registrar, http.MethodPost, w.leavePath(ruth), map[string]any{"kind": "transfer", "new_school": "Gulu High School", "last_day": day(0), "reason": "A private family matter."}, http.StatusCreated)

	get := func(user int64) (int, string) { return w.Raw(user, httptest.NewRequest(http.MethodGet, letter, nil)) }
	code, pdf := get(w.registrar)
	if code != http.StatusOK || !strings.HasPrefix(pdf, "%PDF") {
		t.Fatalf("letter: %d %.40s", code, pdf)
	}
	for _, want := range []string{"Transfer letter", "Ruth Apio", "Gulu High School", "81.5"} {
		if !strings.Contains(pdf, want) {
			t.Errorf("the letter lacks %q", want)
		}
	}
	if strings.Contains(pdf, "private family matter") {
		t.Error("why the learner leaves is the school's own note, not for the letter")
	}
	if code, _ := get(w.outsider); code != http.StatusForbidden {
		t.Errorf("another school: %d", code)
	}
}
