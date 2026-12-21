package network

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const prospectusURL = "/api/v1/network/prospectus/"

// gradedResult records a year's verified UCE result, with its grades when there are any.
func gradedResult(t *testing.T, w *testkit.World, school, admin int64, year, rate int, grades ...any) {
	t.Helper()
	ctx := context.Background()
	if len(grades) == 0 {
		grades = []any{nil, nil, nil, nil}
	}
	var file string
	if err := w.Pool.QueryRow(ctx, `INSERT INTO media_files (owner_id, content_type, size_bytes, sha256, storage_key)
		VALUES ($1, 'image/png', 1, repeat('0', 64), $2) RETURNING id::text`, admin, fmt.Sprintf("prospectus-%d-%d", school, year)).Scan(&file); err != nil {
		t.Fatalf("evidence: %v", err)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO network_result_submissions (school_id, exam, year, pass_rate, source, evidence, decision, decided_by, decided_at,
		  candidates, distinctions, credits, passes) VALUES ($1, 'UCE', $2, $3, 'UNEB', $4, 'approved', $5, now(), $6, $7, $8, $9)`,
		append([]any{school, year, rate, file, admin}, grades...)...); err != nil {
		t.Fatalf("result: %v", err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM network_result_submissions WHERE evidence = $1`, file)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM media_files WHERE id = $1`, file)
	})
}

func slugOf(t *testing.T, w *testkit.World, school int64) string {
	t.Helper()
	var slug string
	if err := w.Pool.QueryRow(context.Background(), `SELECT slug FROM network_profiles WHERE school_id = $1`, school).Scan(&slug); err != nil {
		t.Fatalf("slug: %v", err)
	}
	return slug
}

func TestASchoolsProspectusShowsWhatItRecordedAndMapleVerified(t *testing.T) {
	w := newDiscoveryWorld(t)
	learner, admin := w.Person("student", "", 0), w.Person("admin", "", 0)
	school := listed(w, "Prospectus College", profile{district: "Kampala", stay: "Boarding", levels: []string{"O-Level", "A-Level"}, passRate: 98})
	ctx := context.Background()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := w.Pool.Exec(ctx, sql, args...); err != nil {
			t.Fatalf("%s: %v", sql[:40], err)
		}
	}
	exec(`UPDATE network_profiles SET tagline = 'Learning by the lake', cover = 'media/cover.jpg', learners = 1240, learners_before = 1161,
		teachers = 87, teachers_before = 83, learning_resources = 3612, sports = '{Football}', clubs = '{Debate}', fees_year = 2027,
		fees_include = 'tuition and meals', fees_verified_at = now() WHERE school_id = $1`, school)
	exec(`INSERT INTO network_exam_centres (school_id, boards, exams, external, verified_at, centre_number)
		VALUES ($1, '{UNEB}', '{UCE}', true, now(), $2)`, school, fmt.Sprintf("P%d", school))
	exec(`INSERT INTO exam_sitting_centres (school_id, code, name, kind, hall, capacity, verified_at) VALUES ($1, $2, 'Prospectus College', 'main', 'Main Hall', 300, now())`,
		school, fmt.Sprintf("PM%d", school))
	exec(`INSERT INTO network_projects (school_id, title, area, position, published_at) VALUES ($1, 'Shown', 'Physics', 1, now()), ($1, 'Not ready', '', 0, NULL)`, school)
	exec(`INSERT INTO network_campus_spaces (school_id, title, position) VALUES ($1, 'Library', 2), ($1, 'Dormitories', 1)`, school)
	exec(`INSERT INTO network_fee_lines (school_id, label, amount_ugx, position) VALUES ($1, 'Boarding (S.1 – S.4)', 7200000, 1)`, school)
	gradedResult(t, w, school, admin, 2024, 94, 452, 145, 226, 54)
	gradedResult(t, w, school, admin, 2023, 91)
	// The profile itself shows 2025's rate, with no grades; those of the approved submission still explain it.
	gradedResult(t, w, school, admin, 2025, 98, 476, 171, 243, 52)

	code, p := w.Call(learner, http.MethodGet, prospectusURL+slugOf(t, w, school)+"/", nil)
	if code != http.StatusOK {
		t.Fatalf("prospectus: %d %v", code, p)
	}
	if p["tagline"] != "Learning by the lake" || p["cover"] == nil || p["learning_resources"] != 3612.0 || p["saved"] != false {
		t.Errorf("its own words, picture and resources: %v", p)
	}
	if l := p["learners"].(map[string]any); l["count"] != 1240.0 || l["change_pct"] != 6.8 {
		t.Errorf("its learners and their growth since last year: %v", l)
	}
	if c := p["exam_centre"].(map[string]any); c["number"] != fmt.Sprintf("P%d", school) || c["venue"].(map[string]any)["hall"] != "Main Hall" {
		t.Errorf("the verified centre and where candidates sit: %v", c)
	}
	res := p["results"].(map[string]any)
	years := res["years"].([]any)
	if res["exam"] != "UCE" || len(years) != 3 {
		t.Fatalf("its verified years: %v", res)
	}
	if y := years[1].(map[string]any); y["year"] != 2024.0 || y["candidates"] != 452.0 || y["distinctions"] != 145.0 {
		t.Errorf("the grades behind the rate, oldest year first: %v", y)
	}
	if y := years[0].(map[string]any); y["rate"] != 91.0 || y["candidates"] != nil {
		t.Errorf("a rate sent without grades stays a rate: %v", y)
	}
	if y := years[2].(map[string]any); y["rate"] != 98.0 || y["candidates"] != 476.0 || y["passes"] != 52.0 {
		t.Errorf("the profile's own year keeps the grades sent for it: %v", y)
	}
	if got := p["projects"].([]any); len(got) != 1 || got[0].(map[string]any)["title"] != "Shown" {
		t.Errorf("only published projects: %v", got)
	}
	if got := p["campus"].([]any); len(got) != 2 || got[0].(map[string]any)["title"] != "Dormitories" {
		t.Errorf("its campus in its own order: %v", got)
	}
	if f := p["fees"].(map[string]any); f["year"] != 2027.0 || f["verified"] != true || len(f["lines"].([]any)) != 1 {
		t.Errorf("its fees for the year: %v", f)
	}
	var views int
	if err := w.Pool.QueryRow(ctx, `SELECT COALESCE(sum(views), 0) FROM network_profile_views WHERE school_id = $1`, school).Scan(&views); err != nil || views != 1 {
		t.Errorf("a learner's visit is counted for the school: %d %v", views, err)
	}
}

func TestAProspectusSaysNothingForWhatIsMissingAndHidesUnlistedSchools(t *testing.T) {
	w := newDiscoveryWorld(t)
	learner := w.Person("student", "", 0)
	bare := listed(w, "Bare", profile{district: "Kampala"})
	hidden := listed(w, "Hidden", profile{district: "Kampala", unpublished: true})
	code, p := w.Call(learner, http.MethodGet, prospectusURL+slugOf(t, w, bare)+"/", nil)
	if code != http.StatusOK {
		t.Fatalf("prospectus: %d %v", code, p)
	}
	if p["results"] != nil || p["exam_centre"] != nil || p["cover"] != nil || p["learning_resources"] != nil {
		t.Errorf("nothing recorded is null, never invented: %v", p)
	}
	if fmt.Sprint(p["projects"], p["campus"], p["sports"], p["fees"].(map[string]any)["lines"]) != "[] [] [] []" {
		t.Errorf("empty lists stay lists: %v", p)
	}
	for _, slug := range []string{slugOf(t, w, hidden), "no-such-school"} {
		if code, _ := w.Call(learner, http.MethodGet, prospectusURL+slug+"/", nil); code != http.StatusNotFound {
			t.Errorf("%s isn't listed: %d", slug, code)
		}
	}
	if code, _ := w.Call(0, http.MethodGet, prospectusURL+slugOf(t, w, bare)+"/", nil); code != http.StatusUnauthorized {
		t.Errorf("only signed-in people read it: %d", code)
	}
}

func TestGrowthIsWorkedOutOnlyFromTwoCounts(t *testing.T) {
	last := 83
	if c := People(87, &last); c == nil || *c.ChangePct != 4.8 {
		t.Errorf("87 after 83 is 4.8%% more: %+v", c)
	}
	if c := People(87, nil); c == nil || c.ChangePct != nil {
		t.Errorf("no growth without last year's count: %+v", c)
	}
	if People(0, &last) != nil {
		t.Error("a school that recorded nobody says nothing")
	}
}
