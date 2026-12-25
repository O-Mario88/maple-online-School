package network

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	discoverURL = "/api/v1/network/discover/"
	compareURL  = "/api/v1/network/compare/"
	sponsorURL  = "/api/v1/network/sponsored/"
)

func newDiscoveryWorld(t *testing.T) *testkit.World {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewDiscovery(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	return w
}

func schoolIDs(t *testing.T, list any) []int64 {
	t.Helper()
	out := []int64{}
	for _, s := range list.([]any) {
		out = append(out, int64(s.(map[string]any)["school"].(float64)))
	}
	return out
}

func TestDiscoveryRanksByVerifiedEvidenceAndKeepsSponsorsApart(t *testing.T) {
	w := newDiscoveryWorld(t)
	learner := w.Person("student", "", 0)
	admin := w.Person("admin", "", 0)
	district := "Discovery " + token()
	strong := listed(w, "Strong", profile{district: district, passRate: 90, scholarships: true})
	weak := listed(w, "Weak", profile{district: district, passRate: 50})
	unknown := listed(w, "Unknown", profile{district: district})
	listed(w, "Unverified", profile{district: district, passRate: 99, unverified: true})

	sponsor := map[string]any{"school": unknown, "starts_on": time.Now().AddDate(0, 0, -1).Format(time.DateOnly),
		"ends_on": time.Now().AddDate(0, 0, 30).Format(time.DateOnly)}
	if code, _ := w.Call(learner, http.MethodPut, sponsorURL, sponsor); code != http.StatusForbidden {
		t.Errorf("only Maple's administrators place sponsors: %d", code)
	}
	if code, res := w.Call(admin, http.MethodPut, sponsorURL, sponsor); code != http.StatusOK {
		t.Fatalf("sponsor: %d %v", code, res)
	}

	code, page := w.Call(learner, http.MethodGet, discoverURL+"?district="+url.QueryEscape(district), nil)
	if code != http.StatusOK {
		t.Fatalf("discover: %d %v", code, page)
	}
	got := schoolIDs(t, page["results"])
	if fmt.Sprint(got) != fmt.Sprint([]int64{strong, weak, unknown}) {
		t.Fatalf("ranked by verified evidence, sponsorship ignored, unverified left out: %v", got)
	}
	top := page["results"].([]any)[0].(map[string]any)
	if len(top["parts"].([]any)) != 10 || top["score"] == nil || top["evidenced"] == nil {
		t.Errorf("every result explains its score: %v", top)
	}
	if page["method"] == nil {
		t.Errorf("the method and weights are published with the results")
	}
	sponsored := page["sponsored"].([]any)
	if len(sponsored) != 1 {
		t.Fatalf("sponsored placements are listed apart: %v", sponsored)
	}
	s := sponsored[0].(map[string]any)
	if int64(s["school"].(float64)) != unknown || s["label"] != "Sponsored" {
		t.Errorf("a sponsored school is labelled: %v", s)
	}
	organic := page["results"].([]any)[2].(map[string]any)
	if s["score"] != organic["score"] {
		t.Errorf("sponsorship never changes the score: %v vs %v", s["score"], organic["score"])
	}
}

func TestCompareShowsTheSameBreakdownSideBySide(t *testing.T) {
	w := newDiscoveryWorld(t)
	learner := w.Person("student", "", 0)
	district := "Compare " + token()
	a := listed(w, "A", profile{district: district, passRate: 70})
	b := listed(w, "B", profile{district: district, passRate: 60})
	hidden := listed(w, "Hidden", profile{district: district, unpublished: true})

	code, res := w.Call(learner, http.MethodGet, fmt.Sprintf("%s?ids=%d,%d&district=%s", compareURL, b, a, url.QueryEscape(district)), nil)
	if code != http.StatusOK {
		t.Fatalf("compare: %d %v", code, res)
	}
	if got := schoolIDs(t, res["results"]); fmt.Sprint(got) != fmt.Sprint([]int64{b, a}) {
		t.Errorf("in the order asked: %v", got)
	}
	first := res["results"].([]any)[0].(map[string]any)
	for _, k := range []string{"fees", "pass", "stay", "levels", "exam_centre", "parts"} {
		if _, ok := first[k]; !ok {
			t.Errorf("compare shows %s: %v", k, first)
		}
	}
	if fmt.Sprint(first["sports"], first["projects"]) != "[] []" || first["teachers"] != nil {
		t.Errorf("nothing recorded is said as nothing, not guessed: %v", first)
	}
	if code, _ := w.Call(learner, http.MethodGet, fmt.Sprintf("%s?ids=%d", compareURL, a), nil); code != http.StatusBadRequest {
		t.Errorf("compare needs two to four schools: %d", code)
	}
	if code, _ := w.Call(learner, http.MethodGet, fmt.Sprintf("%s?ids=%d,%d,%d,%d,%d", compareURL, a, b, a+1, a+2, a+3), nil); code != http.StatusBadRequest {
		t.Errorf("at most four: %d", code)
	}
	if code, _ := w.Call(learner, http.MethodGet, fmt.Sprintf("%s?ids=%d,%d", compareURL, a, hidden), nil); code != http.StatusNotFound {
		t.Errorf("an unpublished school can't be compared: %d", code)
	}
}

func TestCompareShowsEachSchoolsPeopleSportsAndPublishedProjects(t *testing.T) {
	w := newDiscoveryWorld(t)
	learner := w.Person("student", "", 0)
	district := "Prospectus " + token()
	a := listed(w, "A", profile{district: district})
	b := listed(w, "B", profile{district: district})
	ctx := context.Background()
	if _, err := w.Pool.Exec(ctx, `UPDATE network_profiles SET sports = '{Football,Netball}', learners = 1240, teachers = 62,
		gallery = '{media/campus.jpg}' WHERE school_id = $1`, a); err != nil {
		t.Fatalf("prospectus: %v", err)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO network_projects (school_id, title, position, published_at) VALUES
		($1, 'Fourth', 4, now()), ($1, 'Second', 2, now()), ($1, 'First', 1, now()), ($1, 'Not ready', 0, NULL), ($1, 'Third', 3, now())`, a); err != nil {
		t.Fatalf("projects: %v", err)
	}
	code, res := w.Call(learner, http.MethodGet, fmt.Sprintf("%s?ids=%d,%d", compareURL, a, b), nil)
	if code != http.StatusOK {
		t.Fatalf("compare: %d %v", code, res)
	}
	first := res["results"].([]any)[0].(map[string]any)
	if fmt.Sprint(first["sports"]) != "[Football Netball]" || fmt.Sprint(first["projects"]) != "[First Second Third]" {
		t.Errorf("its sports, and its first three published projects in the school's order: %v %v", first["sports"], first["projects"])
	}
	if first["learners"] != 1240.0 || first["teachers"] != 62.0 || first["photo"] == nil {
		t.Errorf("its people and photo: %v", first)
	}
}
