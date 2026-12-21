package schoolprofile_test

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/schoolprofile"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type world struct {
	*testkit.World
	school, head, teacher int64
}

func setup(t *testing.T) world {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	w.Auth.Mount(r)
	schoolprofile.NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	s := world{World: w}
	s.school = w.School("Profile School")
	s.head = w.Person("teacher", "headteacher", s.school)
	s.teacher = w.Person("teacher", "subject_teacher", s.school)
	return s
}

func exec(t *testing.T, w *testkit.World, query string, args ...any) {
	t.Helper()
	if _, err := w.Pool.Exec(t.Context(), query, args...); err != nil {
		t.Fatal(err)
	}
}

func scalar[T any](t *testing.T, w *testkit.World, query string, args ...any) T {
	t.Helper()
	var v T
	if err := w.Pool.QueryRow(t.Context(), query, args...).Scan(&v); err != nil {
		t.Fatal(err)
	}
	return v
}

func path(school int64, rest string) string {
	return fmt.Sprintf("/api/v1/schools/%d/profile/%s", school, rest)
}

// listed gives the school a verified, unpublished School Network profile with the sample's details, a verified UNEB
// centre, two gallery photos and the School Network policies accepted.
func listed(t *testing.T, s world) {
	t.Helper()
	exec(t, s.World, `INSERT INTO network_profiles (school_id, slug, town, district, curricula, levels, stay, mode, programs,
			facilities, blurb, pass_rate, pass_board, pass_exam, pass_year, pass_source, established, admissions_opens,
			admissions_deadline, fee_min_ugx, fee_max_ugx, requirements, gallery, verified_at, school_type, ownership,
			registration, country, address, contact_phone, contact_email, website, crest, policy_accepted_at)
		VALUES ($1, 'profile-school-'||$1::bigint, 'Entebbe', 'Wakiso', '{UNEB}', '{O-Level,A-Level}', 'Day & Boarding', 'Physical',
			'{STEM,Sciences}', '{Library,Computer labs,Sports field,Science laboratories}',
			'A secondary school in Entebbe committed to academic excellence, character and holistic growth for every learner.',
			96, 'UNEB', 'UCE', 2025, 'UNEB UCE 2025 results', 2012, '2026-10-15', '2026-12-20', 1400000, 1900000,
			'{UCE results slip,Birth certificate}', '{school-network/campus-a.jpg,school-network/campus-b.jpg}', now(),
			'Secondary School', 'Private', 'PSS/3421/2012', 'Uganda', 'Plot 45, Airport Road, Entebbe', '+256 414 320 112',
			'admissions@school.example', 'school.maple.school', 'school-network/crest.png', now())`, s.school)
	exec(t, s.World, `INSERT INTO network_exam_centres (school_id, boards, exams, external, centre_number)
		VALUES ($1, '{UNEB}', '{UCE,UACE}', false, $2)`, s.school, fmt.Sprintf("S%d", s.school))
}

func (s world) page(t *testing.T) map[string]any {
	t.Helper()
	code, out := s.Call(s.head, http.MethodGet, path(s.school, ""), nil)
	if code != http.StatusOK {
		t.Fatalf("profile page: %d %v", code, out)
	}
	return out
}

func form(page map[string]any) map[string]any { return page["form"].(map[string]any) }

func strs(v any) []string {
	out := []string{}
	for _, x := range v.([]any) {
		out = append(out, x.(string))
	}
	return out
}

func TestTheProfilePageShowsTheListedProfileToTheSchoolsLeadersOnly(t *testing.T) {
	s := setup(t)
	listed(t, s)

	if code, _ := s.Call(s.teacher, http.MethodGet, path(s.school, ""), nil); code != http.StatusForbidden {
		t.Errorf("a subject teacher got %d, want 403", code)
	}
	page := s.page(t)
	f := form(page)
	for key, want := range map[string]any{"type": "Secondary School", "ownership": "Private", "established": "2012",
		"registration": "PSS/3421/2012", "country": "Uganda", "district": "Wakiso", "town": "Entebbe",
		"address": "Plot 45, Airport Road, Entebbe", "external": false} {
		if f[key] != want {
			t.Errorf("form %s = %v, want %v", key, f[key], want)
		}
	}
	if name := scalar[string](t, s.World, `SELECT name FROM institutions_institution WHERE id = $1`, s.school); f["name"] != name {
		t.Errorf("name %v, want the school's %q", f["name"], name)
	}
	adm := f["admissions"].(map[string]any)
	if adm["opens"] != "15 Oct 2026" || adm["deadline"] != "20 Dec 2026" || adm["fee_min"] != float64(1400000) {
		t.Errorf("admissions %v", adm)
	}
	if got := strs(page["done"]); !slices.Equal(got, []string{"basic", "academics", "performance", "admissions", "facilities", "exams", "contact"}) {
		t.Errorf("done %v: every part but branding (no logo)", got)
	}
	perf := page["performance"].(map[string]any)
	if perf["pass_rate"] != float64(96) || perf["exam"] != "UCE" || perf["verified"] != true {
		t.Errorf("performance %v", perf)
	}
	if page["policy_accepted"] != true || page["listed"] != true || page["published_at"] != nil {
		t.Errorf("policy %v listed %v published %v", page["policy_accepted"], page["listed"], page["published_at"])
	}
	if g := strs(page["gallery"]); len(g) != 2 || g[0] != "/api/v1/site/assets/school-network/campus-a.jpg" {
		t.Errorf("gallery %v", g)
	}
	if page["stay"] != "Day & Boarding" {
		t.Errorf("stay %v", page["stay"])
	}
	if page["crest_url"] != "/api/v1/site/assets/school-network/crest.png" {
		t.Errorf("crest %v", page["crest_url"])
	}
	centre := page["exam_centre"].(map[string]any)
	if !slices.Equal(strs(centre["boards"]), []string{"UNEB"}) || centre["verified"] != true {
		t.Errorf("exam centre %v", centre)
	}
	if !slices.Contains(strs(page["options"].(map[string]any)["districts"]), "Wakiso") {
		t.Errorf("districts %v", page["options"])
	}
}

func TestSavingKeepsADraftAndLeavesTheListingAlone(t *testing.T) {
	s := setup(t)
	listed(t, s)
	f := form(s.page(t))
	f["town"] = "Kampala"
	f["description"] = "Too short."
	f["curricula"] = []string{"IB"}

	code, out := s.Call(s.head, http.MethodPut, path(s.school, ""), f)
	if code != http.StatusOK {
		t.Fatalf("save: %d %v", code, out)
	}
	if got := form(out)["town"]; got != "Kampala" {
		t.Errorf("draft town %v", got)
	}
	if !slices.Equal(strs(form(out)["curricula"]), []string{"UNEB"}) {
		t.Errorf("curricula %v: only Maple changes them", form(out)["curricula"])
	}
	if out["draft_saved_at"] == nil {
		t.Error("no draft time")
	}
	if slices.Contains(strs(out["done"]), "basic") {
		t.Error("a too-short description still counts as done")
	}
	if town := scalar[string](t, s.World, `SELECT town FROM network_profiles WHERE school_id = $1`, s.school); town != "Entebbe" {
		t.Errorf("the listing changed to %q before publishing", town)
	}
	if got := form(s.page(t))["town"]; got != "Kampala" {
		t.Errorf("reloaded draft town %v", got)
	}
}

func TestPublishingChecksTheProfileThenUpdatesTheListing(t *testing.T) {
	s := setup(t)
	listed(t, s)
	f := form(s.page(t))
	f["description"] = "Too short."
	if code, out := s.Call(s.head, http.MethodPost, path(s.school, "publish/"), f); code != http.StatusBadRequest {
		t.Fatalf("publishing a short description: %d %v", code, out)
	}

	f = form(s.page(t))
	f["name"] = "Riverside High School " + fmt.Sprint(s.school)
	f["town"] = "Kampala"
	f["programs"] = []string{"STEM", "ICT"}
	f["external"] = true
	f["map"] = map[string]any{"lat": 0.0512, "lng": 32.4637}
	f["admissions"].(map[string]any)["deadline"] = "10 Jan 2027"
	code, out := s.Call(s.head, http.MethodPost, path(s.school, "publish/"), f)
	if code != http.StatusOK {
		t.Fatalf("publish: %d %v", code, out)
	}
	if out["published_at"] == nil || out["draft_saved_at"] != nil {
		t.Errorf("published %v, draft %v", out["published_at"], out["draft_saved_at"])
	}
	row := s.Pool.QueryRow(t.Context(), `SELECT p.town, p.programs, p.admissions_deadline::text, e.external, i.name, p.map_lat::float8
		FROM network_profiles p JOIN network_exam_centres e USING (school_id) JOIN institutions_institution i ON i.id = p.school_id
		WHERE p.school_id = $1`, s.school)
	var town, deadline, name string
	var programs []string
	var external bool
	var lat float64
	if err := row.Scan(&town, &programs, &deadline, &external, &name, &lat); err != nil {
		t.Fatal(err)
	}
	if town != "Kampala" || !slices.Equal(programs, []string{"STEM", "ICT"}) || deadline != "2027-01-10" || !external || lat != 0.0512 {
		t.Errorf("listing %s %v %s %v %v", town, programs, deadline, external, lat)
	}
	if name != f["name"] {
		t.Errorf("school name %q", name)
	}
}

func TestPublishingNeedsAListingAndThePolicies(t *testing.T) {
	s := setup(t)
	page := s.page(t)
	if page["listed"] != false {
		t.Errorf("listed %v without a network profile", page["listed"])
	}
	f := form(page)
	f["type"], f["ownership"], f["established"], f["country"], f["district"], f["town"], f["address"] =
		"Primary School", "Private", "2001", "Uganda", "Kampala", "Kampala", "Plot 1, Kampala Road"
	f["description"] = "A primary school in Kampala with small classes, strong reading and a caring staff for every child."
	if code, out := s.Call(s.head, http.MethodPost, path(s.school, "publish/"), f); code != http.StatusConflict {
		t.Errorf("publishing without a listing: %d %v", code, out)
	}

	listed(t, s)
	exec(t, s.World, `UPDATE network_profiles SET policy_accepted_at = NULL WHERE school_id = $1`, s.school)
	code, out := s.Call(s.head, http.MethodPost, path(s.school, "publish/"), form(s.page(t)))
	if code != http.StatusBadRequest || out["detail"] != "Accept the School Network policies." {
		t.Errorf("publishing without the policies: %d %v", code, out)
	}
}

func TestResultsAndPhotosWaitForMaple(t *testing.T) {
	s := setup(t)
	listed(t, s)
	photo := scalar[string](t, s.World, `INSERT INTO media_files (owner_id, content_type, size_bytes, sha256, storage_key)
		VALUES ($1, 'image/png', 10, 'x', 'test/'||gen_random_uuid()) RETURNING id::text`, s.head)
	other := scalar[string](t, s.World, `INSERT INTO media_files (owner_id, content_type, size_bytes, sha256, storage_key)
		VALUES ($1, 'image/png', 10, 'x', 'test/'||gen_random_uuid()) RETURNING id::text`, s.teacher)
	t.Cleanup(func() {
		_, _ = s.Pool.Exec(context.Background(), `DELETE FROM network_result_submissions WHERE school_id = $1`, s.school)
		_, _ = s.Pool.Exec(context.Background(), `DELETE FROM network_photo_submissions WHERE school_id = $1`, s.school)
		_, _ = s.Pool.Exec(context.Background(), `DELETE FROM media_files WHERE id = ANY($1::uuid[])`, []string{photo, other})
	})

	result := map[string]any{"exam": "UACE", "year": 2026, "pass_rate": 91, "source": "UNEB UACE 2026 results", "media": photo}
	if code, out := s.Call(s.head, http.MethodPost, path(s.school, "results/"), map[string]any{"exam": "UACE", "year": 2026, "pass_rate": 140, "source": "x", "media": photo}); code != http.StatusBadRequest {
		t.Errorf("a pass rate of 140: %d %v", code, out)
	}
	if code, out := s.Call(s.head, http.MethodPost, path(s.school, "photos/"), map[string]any{"media": other}); code != http.StatusBadRequest {
		t.Errorf("someone else's picture: %d %v", code, out)
	}
	if code, out := s.Call(s.head, http.MethodPost, path(s.school, "results/"), result); code != http.StatusCreated {
		t.Fatalf("results: %d %v", code, out)
	}
	if code, out := s.Call(s.head, http.MethodPost, path(s.school, "photos/"), map[string]any{"media": photo}); code != http.StatusCreated {
		t.Fatalf("photo: %d %v", code, out)
	}
	page := s.page(t)
	if page["pending_results"] != float64(1) || page["pending_photos"] != float64(1) {
		t.Errorf("pending results %v photos %v", page["pending_results"], page["pending_photos"])
	}
	if page["performance"].(map[string]any)["pass_rate"] != float64(96) || len(page["gallery"].([]any)) != 2 {
		t.Error("an unchecked result or photo already shows")
	}
}

func TestAYearsResultsCarryTheCohortAndTheirEvidence(t *testing.T) {
	s := setup(t)
	listed(t, s)
	upload := func(kind string) string {
		return scalar[string](t, s.World, `INSERT INTO media_files (owner_id, content_type, size_bytes, sha256, storage_key)
			VALUES ($1, $2, 10, 'x', 'test/'||gen_random_uuid()) RETURNING id::text`, s.head, kind)
	}
	pdf, zip := upload("application/pdf"), upload("application/zip")
	t.Cleanup(func() {
		_, _ = s.Pool.Exec(context.Background(), `DELETE FROM network_result_submissions WHERE school_id = $1`, s.school)
		_, _ = s.Pool.Exec(context.Background(), `DELETE FROM media_files WHERE id = ANY($1::uuid[])`, []string{pdf, zip})
	})
	body := func(change map[string]any) map[string]any {
		b := map[string]any{"exam": "UCE", "year": 2024, "source": "UNEB UCE 2024 results", "media": pdf, "evidence_name": "UCE_2024.pdf",
			"candidates": 452, "distinctions": 144, "credits": 235, "passes": 46, "mean_grade": "C4 (4.0)", "transition_pct": 91.5}
		for k, v := range change {
			b[k] = v
		}
		return b
	}
	for name, change := range map[string]map[string]any{
		"more grades than candidates":       {"passes": 200},
		"grades without their candidates":   {"candidates": nil},
		"a pass rate the grades don't make": {"pass_rate": 50},
		"over 100% going on":                {"transition_pct": 130},
		"a ZIP as evidence":                 {"media": zip},
		"neither a rate nor grades":         {"candidates": nil, "distinctions": nil, "credits": nil, "passes": nil},
	} {
		if code, out := s.Call(s.head, http.MethodPost, path(s.school, "results/"), body(change)); code != http.StatusBadRequest {
			t.Errorf("%s: %d %v", name, code, out)
		}
	}
	// Another board has no O-level bands: its candidates come with the pass rate alone.
	if code, out := s.Call(s.head, http.MethodPost, path(s.school, "results/"),
		body(map[string]any{"exam": "UACE", "distinctions": nil, "credits": nil, "passes": nil, "pass_rate": 96})); code != http.StatusCreated {
		t.Errorf("candidates with a pass rate: %d %v", code, out)
	}
	for range 2 {
		if code, out := s.Call(s.head, http.MethodPost, path(s.school, "results/"), body(nil)); code != http.StatusCreated {
			t.Fatalf("a year with a PDF: %d %v", code, out)
		}
	}
	if n := scalar[int](t, s.World, `SELECT count(*) FROM network_result_submissions WHERE school_id = $1 AND exam = 'UCE' AND decision IS NULL`, s.school); n != 1 {
		t.Errorf("sent twice, Maple has one to check, the latest: %d", n)
	}
	got := scalar[string](t, s.World, `SELECT concat_ws('|', pass_rate, candidates, mean_grade, transition_pct, evidence_name) FROM network_result_submissions
		WHERE school_id = $1 AND exam = 'UCE' AND decision IS NULL`, s.school)
	if got != "94|452|C4 (4.0)|91.5|UCE_2024.pdf" {
		t.Errorf("the year, its rate worked out from its grades: %s", got)
	}
}
