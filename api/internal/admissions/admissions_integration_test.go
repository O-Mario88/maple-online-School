package admissions_test

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/admissions"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func admissionsWorld(t *testing.T) *testkit.World {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	w.Auth.Mount(r)
	admissions.NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	return w
}

func base(school int64) string { return fmt.Sprintf("/api/v1/schools/%d/admissions/", school) }

func exec(t *testing.T, w *testkit.World, query string, args ...any) {
	t.Helper()
	if _, err := w.Pool.Exec(t.Context(), query, args...); err != nil {
		t.Fatal(err)
	}
}

func scalar(t *testing.T, w *testkit.World, query string, args ...any) int64 {
	t.Helper()
	var n int64
	if err := w.Pool.QueryRow(t.Context(), query, args...).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

// world is a school with this term and last, its headteacher, a teacher, and three inquiries this term: one a family
// has not authorised contact on, one they authorised by email only, and one whose consent they withdrew.
type world struct {
	*testkit.World
	school, head, teacher, term, last int64
	inquiry                           map[string]int64
}

func setup(t *testing.T) world {
	t.Helper()
	w := admissionsWorld(t)
	s := world{World: w, inquiry: map[string]int64{}}
	s.school = w.School("Admissions School")
	s.head = w.Person("teacher", "headteacher", s.school)
	s.teacher = w.Person("teacher", "subject_teacher", s.school)
	s.term = w.Term(s.school)
	s.last = scalar(t, w, `INSERT INTO scheduling_academicterm (start_date, end_date, is_active, institution_id, name)
		VALUES (current_date - 150, current_date - 40, false, $1, 'Term 2') RETURNING id`, s.school)
	add := func(ref, name, stage, status string, channels []string) {
		var consent, at, purpose any
		if status != "" {
			consent, purpose, at = status, "Admissions follow-up for the next intake", "2026-10-28T10:00:00Z"
		}
		s.inquiry[name] = scalar(t, w, `INSERT INTO school_inquiries (school_id, ref, name, level, program, stage, phone, email,
				consent_purpose, consent_channels, consent_status, consent_at)
			VALUES ($1, $2, $3, 'S.1 (O-Level)', 'O-Level', $4, '+256 770 400 102', 'family@example.com', $5, $6, $7, $8) RETURNING id`,
			s.school, ref, name, stage, purpose, channels, consent, at)
	}
	add("INQ-26401", "Nalongo M.", "New", "", []string{})
	add("INQ-26402", "Akello R.", "Contact Authorized", "granted", []string{"email"})
	add("INQ-26403", "Pinto N.", "Contact Authorized", "withdrawn", []string{"phone", "email"})
	return s
}

func (s world) page(t *testing.T, user int64, query string) map[string]any {
	t.Helper()
	code, out := s.Call(user, http.MethodGet, base(s.school)+query, nil)
	if code != http.StatusOK {
		t.Fatalf("admissions page: %d %v", code, out)
	}
	return out
}

func inquiryByName(t *testing.T, page map[string]any, name string) map[string]any {
	t.Helper()
	for _, x := range page["inquiries"].([]any) {
		if i := x.(map[string]any); i["name"] == name {
			return i
		}
	}
	t.Fatalf("no inquiry from %s", name)
	return nil
}

func kpi(page map[string]any, key, when string) int {
	return int(page["kpis"].(map[string]any)[key].(map[string]any)[when].(float64))
}

func TestOnlyTheSchoolsLeadersAndRegistrarSeeItsAdmissions(t *testing.T) {
	s := setup(t)
	if code, _ := s.Call(s.teacher, http.MethodGet, base(s.school), nil); code != http.StatusForbidden {
		t.Fatalf("a teacher saw the school's inquiries: %d", code)
	}
	other := s.School("Another School")
	if code, _ := s.Call(s.head, http.MethodGet, base(other), nil); code != http.StatusForbidden {
		t.Fatalf("a headteacher saw another school's inquiries: %d", code)
	}
}

func TestContactDetailsAreReleasedOnlyOnTheChannelsAFamilyAuthorised(t *testing.T) {
	s := setup(t)
	p := s.page(t, s.head, "")
	nalongo := inquiryByName(t, p, "Nalongo M.")
	if c := nalongo["contact"].(map[string]any); len(c) != 0 {
		t.Fatalf("a family that hasn't authorised contact had its details shown: %v", c)
	}
	if nalongo["consent"] != nil {
		t.Fatalf("no consent should read as null: %v", nalongo["consent"])
	}
	akello := inquiryByName(t, p, "Akello R.")
	c := akello["contact"].(map[string]any)
	if c["email"] != "family@example.com" || c["phone"] != nil {
		t.Fatalf("email-only consent should release the email alone: %v", c)
	}
	if consent := akello["consent"].(map[string]any); consent["status"] != "granted" || consent["purpose"] != "Admissions follow-up for the next intake" {
		t.Fatalf("consent: %v", consent)
	}
	if c := inquiryByName(t, p, "Pinto N.")["contact"].(map[string]any); len(c) != 0 {
		t.Fatalf("withdrawn consent still released details: %v", c)
	}
}

func TestTheTermsFiguresAddTheRecordsToWhatWasBroughtForward(t *testing.T) {
	s := setup(t)
	exec(t, s.World, `INSERT INTO school_brought_forward (school_id, page, measure, term_id, amount) VALUES
		($1, 'admissions', 'inquiries', $2, 317), ($1, 'admissions', 'inquiries', $3, 229),
		($1, 'admissions', 'enrolled', $2, 1038), ($1, 'admissions', 'stage:New', $2, 319),
		($1, 'admissions', 'unique_visitors', $2, 12360), ($1, 'admissions', 'impressions', $2, 28340)`, s.school, s.term, s.last)
	p := s.page(t, s.head, "")
	if kpi(p, "inquiries", "now") != 320 || kpi(p, "inquiries", "before") != 229 {
		t.Fatalf("inquiries: %v", p["kpis"])
	}
	if kpi(p, "enrolled", "now") != 1038 {
		t.Fatalf("enrolled: %v", p["kpis"])
	}
	if got := p["stage_totals"].(map[string]any)["New"].(float64); got != 320 {
		t.Fatalf("New inquiries this term: %v", got)
	}
	if got := p["unique_visitors"].(map[string]any)["now"].(float64); got != 12360 {
		t.Fatalf("unique visitors: %v", got)
	}
	terms := p["terms"].([]any)
	if len(terms) != 2 || terms[0].(map[string]any)["id"].(float64) != float64(s.term) || p["term"].(float64) != float64(s.term) {
		t.Fatalf("terms: %v, chosen %v", terms, p["term"])
	}
	last := s.page(t, s.head, fmt.Sprintf("?term=%d", s.last))
	if kpi(last, "inquiries", "now") != 229 || len(last["inquiries"].([]any)) != 0 {
		t.Fatalf("last term: %v", last["kpis"])
	}
	if code, _ := s.Call(s.head, http.MethodGet, base(s.school)+"?term=999999999", nil); code != http.StatusNotFound {
		t.Fatalf("another school's term: %d", code)
	}
}

func TestAnInquiryMovesOnOnlyOnceTheFamilyAuthorisedContact(t *testing.T) {
	s := setup(t)
	move := func(name string) (int, map[string]any) {
		return s.Call(s.head, http.MethodPost, fmt.Sprintf("%sinquiries/%d/advance/", base(s.school), s.inquiry[name]), nil)
	}
	if code, out := move("Nalongo M."); code != http.StatusConflict || out["code"] != "no_consent" {
		t.Fatalf("an inquiry moved past New without consent: %d %v", code, out)
	}
	if code, out := move("Pinto N."); code != http.StatusConflict || out["code"] != "no_consent" {
		t.Fatalf("an inquiry moved after consent was withdrawn: %d %v", code, out)
	}
	code, out := move("Akello R.")
	if code != http.StatusOK || out["stage"] != "Contacted" {
		t.Fatalf("move: %d %v", code, out)
	}
	for _, want := range []string{"Interested", "Applied", "Enrolled"} {
		if code, out := move("Akello R."); code != http.StatusOK || out["stage"] != want {
			t.Fatalf("move to %s: %d %v", want, code, out)
		}
	}
	if code, out := move("Akello R."); code != http.StatusConflict || out["code"] != "enrolled" {
		t.Fatalf("moved past Enrolled: %d %v", code, out)
	}
	if kpi(s.page(t, s.head, ""), "enrolled", "now") != 1 {
		t.Fatal("an enrolment this term should count")
	}
	other := s.School("Another School")
	otherHead := s.Person("teacher", "headteacher", other)
	if code, _ := s.Call(otherHead, http.MethodPost, fmt.Sprintf("%sinquiries/%d/advance/", base(other), s.inquiry["Akello R."]), nil); code != http.StatusNotFound {
		t.Fatalf("another school moved this school's inquiry: %d", code)
	}
}

func TestAnExportNeedsAPurposeIsLoggedAndCarriesOnlyAuthorisedDetails(t *testing.T) {
	s := setup(t)
	if code, out := s.Call(s.head, http.MethodPost, base(s.school)+"exports/", map[string]any{"purpose": " "}); code != http.StatusBadRequest {
		t.Fatalf("an export without a purpose: %d %v", code, out)
	}
	code, out := s.Call(s.head, http.MethodPost, base(s.school)+"exports/", map[string]any{"purpose": "Follow-up calls"})
	if code != http.StatusCreated {
		t.Fatalf("export: %d %v", code, out)
	}
	rows := out["rows"].([]any)
	if len(rows) != 3 || out["count"].(float64) != 3 {
		t.Fatalf("export rows: %v", out)
	}
	for _, r := range rows {
		row := r.(map[string]any)
		authorised := row["name"] == "Akello R."
		if (row["email"] != "") != authorised || row["phone"] != "" {
			t.Fatalf("export released details it shouldn't: %v", row)
		}
	}
	if n := scalar(t, s.World, `SELECT count(*) FROM school_inquiry_exports WHERE school_id = $1 AND exported_by = $2 AND purpose = 'Follow-up calls' AND count = 3`, s.school, s.head); n != 1 {
		t.Fatalf("the export wasn't logged: %d", n)
	}
}

func TestACampaignIsScheduledAndListedFirst(t *testing.T) {
	s := setup(t)
	exec(t, s.World, `INSERT INTO school_campaigns (school_id, title, sub, status, photo_key, views, interested, applications, position)
		VALUES ($1, 'Term 1, 2027 Admissions', 'O-Level | A-Level | STEM', 'Active', 'photos/campaign-1.jpg', 12340, 1486, 830, 0)`, s.school)
	if code, _ := s.Call(s.head, http.MethodPost, base(s.school)+"campaigns/", map[string]any{"title": "", "sub": "x"}); code != http.StatusBadRequest {
		t.Fatalf("a campaign without a title: %d", code)
	}
	code, out := s.Call(s.head, http.MethodPost, base(s.school)+"campaigns/", map[string]any{"title": "School Open Day", "sub": ""})
	if code != http.StatusCreated || out["status"] != "Scheduled" || out["sub"] != "Admissions announcement" {
		t.Fatalf("campaign: %d %v", code, out)
	}
	list := s.page(t, s.head, "")["campaigns"].([]any)
	first := list[0].(map[string]any)
	if len(list) != 2 || first["title"] != "School Open Day" || first["photo"] != "/api/v1/site/assets/photos/campaign-1.jpg" || first["views"].(float64) != 0 {
		t.Fatalf("campaigns: %v", list)
	}
}
