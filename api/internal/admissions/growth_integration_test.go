package admissions_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

func growthPath(school int64) string { return fmt.Sprintf("/api/v1/schools/%d/growth/", school) }

// profiled gives the world's school a published School Network profile that lists no STEM programme and whose
// admissions deadline has passed, a day of profile views, a save, and figures brought forward for both terms.
func profiled(t *testing.T, s world) {
	t.Helper()
	exec(t, s.World, `INSERT INTO network_profiles (school_id, slug, town, district, curricula, levels, stay, mode, programs, facilities,
			blurb, pass_rate, pass_exam, pass_year, pass_source, admissions_deadline, fee_min_ugx, fee_max_ugx, requirements,
			apply_intake, verified_at, published_at)
		VALUES ($1, 'growth-school', 'Kampala', 'Kampala', '{UNEB}', '{O-Level}', 'Day', 'Physical', '{Sciences}', '{Library}',
			'A school on the network.', 90, 'UCE', 2025, 'UNEB UCE 2025', (now() AT TIME ZONE 'Africa/Kampala')::date - 5, 100, 200, '{Report card}',
			'Term 1, 2027', now(), now())`, s.school)
	exec(t, s.World, `UPDATE network_profiles SET established = 2010 WHERE school_id = $1`, s.school)
	exec(t, s.World, `INSERT INTO network_profile_views (school_id, day, views) VALUES ($1, (now() AT TIME ZONE 'Africa/Kampala')::date, 7)`, s.school)
	exec(t, s.World, `INSERT INTO network_profile_views (school_id, day, views)
		VALUES ($1, (date_trunc('month', (now() AT TIME ZONE 'Africa/Kampala')::date) - interval '1 day')::date, 5)`, s.school)
	exec(t, s.World, `INSERT INTO network_saves (user_id, school_id) VALUES ($1, $2)`, s.teacher, s.school)
	forward := func(page string, term int64, measure string, amount int) {
		exec(t, s.World, `INSERT INTO school_brought_forward (school_id, page, measure, term_id, amount) VALUES ($1, $2, $3, $4, $5)`,
			s.school, page, measure, term, amount)
	}
	mon := lastMonth(t, s)
	forward("admissions", s.term, "impressions", 500)
	forward("growth", s.term, "clicks", 100)
	forward("growth", s.last, "clicks", 50)
	forward("growth", s.term, "reason:pin:Location (nearby)", 30)
	forward("growth", s.term, "reason:flask:Programme interest (STEM)", 20)
	forward("growth", s.term, "reason:home:Boarding for girls", 4)
	forward("growth", s.term, "reason:hand:Sign language support", 2)
	forward("growth", s.term, "section:Fees", 3)
	forward("growth", s.term, "trend:views:"+mon, 40)
}

// lastMonth is the last whole month, the one the trend ends on while the term runs.
func lastMonth(t *testing.T, s world) string {
	t.Helper()
	var m string
	if err := s.Pool.QueryRow(t.Context(), `SELECT to_char((now() AT TIME ZONE 'Africa/Kampala')::date - interval '1 month', 'YYYY-MM')`).Scan(&m); err != nil {
		t.Fatal(err)
	}
	return m
}

func (s world) growth(t *testing.T, user int64, query string) map[string]any {
	t.Helper()
	code, out := s.Call(user, http.MethodGet, growthPath(s.school)+query, nil)
	if code != http.StatusOK {
		t.Fatalf("growth page: %d %v", code, out)
	}
	return out
}

func growthKpi(t *testing.T, page map[string]any, key string) (now, before float64) {
	t.Helper()
	k := page["kpis"].(map[string]any)[key].(map[string]any)
	return k["now"].(float64), k["before"].(float64)
}

func TestSchoolGrowthAddsItsRecordsToWhatWasBroughtForward(t *testing.T) {
	s := setup(t)
	profiled(t, s)
	page := s.growth(t, s.head, "")

	views := float64(scalar(t, s.World, `SELECT sum(views) FROM network_profile_views WHERE school_id = $1 AND day >= (now() AT TIME ZONE 'Africa/Kampala')::date - 30`, s.school))
	for key, want := range map[string][2]float64{"views": {views, 0}, "impressions": {500, 0}, "clicks": {100, 50}, "saves": {1, 0}, "likes": {0, 0}} {
		if now, before := growthKpi(t, page, key); now != want[0] || before != want[1] {
			t.Errorf("%s: %v then %v, want %v", key, now, before, want)
		}
	}
	trend := page["trend"].([]any)
	if len(trend) != 6 {
		t.Fatalf("the trend has %d months, want 6", len(trend))
	}
	last := trend[5].(map[string]any)
	if last["month"] != lastMonth(t, s) || last["views"].(float64) != 45 {
		t.Errorf("last month: %v, want %s with 45 views", last, lastMonth(t, s))
	}
	var order []string
	for _, x := range page["sections"].([]any) {
		row := x.(map[string]any)
		order = append(order, fmt.Sprintf("%s %v", row["label"], row["views"]))
	}
	if want := fmt.Sprintf("Overview %v,Fees 3,Admissions 0", views); strings.Join(order, ",") != want {
		t.Errorf("sections: %v, want %s", order, want)
	}
}

func TestSchoolGrowthNeverNamesAGroupUnderTheMinimumCohort(t *testing.T) {
	s := setup(t)
	profiled(t, s)
	reasons := s.growth(t, s.head, "")["reasons"].([]any)
	got := map[string]float64{}
	for _, r := range reasons {
		row := r.(map[string]any)
		got[row["label"].(string)] = row["count"].(float64)
	}
	want := map[string]float64{"Location (nearby)": 30, "Programme interest (STEM)": 20, "Other": 6}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("reasons: %v, want %v", got, want)
	}
	if icon := reasons[0].(map[string]any)["icon"]; icon != "pin" {
		t.Errorf("the top reason's icon: %v", icon)
	}
}

func TestSchoolGrowthInsightsComeFromTheProfileAndTheTerm(t *testing.T) {
	s := setup(t)
	profiled(t, s)
	var lines []string
	for _, i := range s.growth(t, s.head, "")["insights"].([]any) {
		row := i.(map[string]any)
		lines = append(lines, fmt.Sprintf("%v %s", row["done"], row["text"]))
	}
	want := []string{
		"true Your profile is 92% complete.",
		"true Recommendation clicks are up 100%.",
		"false Add new photos of your facilities.",
		"false Update your admissions deadlines.",
		"false Highlight your STEM programme.",
	}
	if strings.Join(lines, "\n") != strings.Join(want, "\n") {
		t.Errorf("insights:\n%s\nwant:\n%s", strings.Join(lines, "\n"), strings.Join(want, "\n"))
	}
}

func TestSchoolGrowthIsForTheSchoolsLeadersAndItsOwnTerms(t *testing.T) {
	s := setup(t)
	profiled(t, s)
	if code, _ := s.Call(s.teacher, http.MethodGet, growthPath(s.school), nil); code != http.StatusForbidden {
		t.Errorf("a teacher got %d, want 403", code)
	}
	other := s.School("Another School")
	theirs := s.Term(other)
	if code, _ := s.Call(s.head, http.MethodGet, growthPath(s.school)+fmt.Sprintf("?term=%d", theirs), nil); code != http.StatusNotFound {
		t.Errorf("another school's term got %d, want 404", code)
	}
	earlier := s.growth(t, s.head, fmt.Sprintf("?term=%d", s.last))
	if r, ok := earlier["reasons"].([]any); !ok || len(r) != 0 {
		t.Errorf("a term with no reasons: %#v, want an empty list", earlier["reasons"])
	}
	if now, before := growthKpi(t, earlier, "clicks"); now != 50 || before != 0 {
		t.Errorf("last term's clicks: %v then %v", now, before)
	}
}
