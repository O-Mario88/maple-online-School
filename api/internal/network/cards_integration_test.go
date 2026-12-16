package network

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

const (
	prefsURL = "/api/v1/network/prefs/"
	plansURL = "/api/v1/network/plans/"
	// kampala is the centre the migration stores for Kampala district.
	kampalaLat, kampalaLng = 0.3136, 32.5811
)

// school finds one school's card in a directory page.
func school(page map[string]any, id int64) map[string]any {
	for _, s := range results(page) {
		if s["id"] == float64(id) {
			return s
		}
	}
	return nil
}

func TestCardsShowTheCampusPhotoCrestReviewsAndDistanceFromTheLearnersArea(t *testing.T) {
	w := newWorld(t)
	learner := w.Person("student", "", 0)
	district := "Cards " + token()
	pictured := listed(w, "Pictured", profile{district: district})
	plain := listed(w, "Plain", profile{district: district})
	// 0.1 degrees north of Kampala's centre is about 11 km.
	mustExec(t, w, `UPDATE network_profiles SET gallery = '{network/campus.png,network/hall.png}', crest = 'network/crest.png',
		reviews_before = 10, rating_points_before = 47, map_lat = $2, map_lng = $3, tags = '{UNEB,STEM}' WHERE school_id = $1`,
		pictured, kampalaLat+0.1, kampalaLng)

	_, page := w.Call(learner, http.MethodGet, listPath(map[string]string{"district": district}), nil)
	got := school(page, pictured)
	if got == nil || got["photo"] != site.AssetURL("network/campus.png") || got["crest"] != site.AssetURL("network/crest.png") {
		t.Fatalf("the card shows the first gallery photo and the crest: %v", got)
	}
	if fmt.Sprint(got["tags"]) != "[UNEB STEM]" {
		t.Fatalf("the card shows the chips the school chose: %v", got["tags"])
	}
	if got["rating"] != 4.7 || got["reviews"] != float64(10) {
		t.Fatalf("the rating is the reviews' average to one place: %v %v", got["rating"], got["reviews"])
	}
	if got["km"] != nil {
		t.Fatalf("with no area chosen there is no distance: %v", got["km"])
	}
	bare := school(page, plain)
	if bare["photo"] != nil || bare["crest"] != nil || bare["rating"] != nil || bare["reviews"] != float64(0) || fmt.Sprint(bare["tags"]) != "[]" {
		t.Fatalf("a school without pictures or reviews shows none: %v", bare)
	}

	if code, _ := w.Call(learner, http.MethodPut, prefsURL, map[string]any{"district": "Kampala", "subjects": []string{}}); code != http.StatusOK {
		t.Fatalf("choosing an area: %d", code)
	}
	_, page = w.Call(learner, http.MethodGet, listPath(map[string]string{"district": district}), nil)
	if km := school(page, pictured)["km"]; km != float64(11) {
		t.Fatalf("the distance is counted from the chosen area's centre: %v", km)
	}
	if km := school(page, plain)["km"]; km != nil {
		t.Fatalf("a school without a map location has no distance: %v", km)
	}
	_, one := w.Call(learner, http.MethodGet, schoolPath(pictured, ""), nil)
	if one["km"] != float64(11) || one["photo"] != site.AssetURL("network/campus.png") {
		t.Fatalf("the profile shows the same card details: %v", one)
	}

	other := w.Person("student", "", 0)
	_, page = w.Call(other, http.MethodGet, listPath(map[string]string{"district": district}), nil)
	if km := school(page, pictured)["km"]; km != nil {
		t.Fatalf("another learner's area is their own: %v", km)
	}
}

func TestMatchingChoicesAreTheLearnersOwnAndChecked(t *testing.T) {
	w := newWorld(t)
	learner := w.Person("student", "", 0)
	other := w.Person("student", "", 0)

	code, empty := w.Call(learner, http.MethodGet, prefsURL, nil)
	if code != http.StatusOK || empty["district"] != nil || empty["stay"] != nil || fmt.Sprint(empty["subjects"]) != "[]" {
		t.Fatalf("nothing is chosen at first: %d %v", code, empty)
	}
	chosen := map[string]any{"district": "Kampala", "curriculum": "UNEB", "level": "A-Level", "stay": "Day & Boarding", "subjects": []string{"STEM"}}
	if code, _ := w.Call(learner, http.MethodPut, prefsURL, chosen); code != http.StatusOK {
		t.Fatalf("saving choices: %d", code)
	}
	_, got := w.Call(learner, http.MethodGet, prefsURL, nil)
	if got["district"] != "Kampala" || got["curriculum"] != "UNEB" || got["level"] != "A-Level" || got["stay"] != "Day & Boarding" || fmt.Sprint(got["subjects"]) != "[STEM]" {
		t.Fatalf("the choices come back: %v", got)
	}
	if _, theirs := w.Call(other, http.MethodGet, prefsURL, nil); theirs["district"] != nil {
		t.Fatalf("another learner never sees them: %v", theirs)
	}

	if code, _ := w.Call(learner, http.MethodPut, prefsURL, map[string]any{"subjects": []string{}}); code != http.StatusOK {
		t.Fatalf("clearing: %d", code)
	}
	if _, cleared := w.Call(learner, http.MethodGet, prefsURL, nil); cleared["district"] != nil || cleared["stay"] != nil {
		t.Fatalf("cleared choices are gone: %v", cleared)
	}

	long := make([]string, 13)
	for i := range long {
		long[i] = fmt.Sprintf("S%d", i)
	}
	for name, body := range map[string]map[string]any{
		"an unknown stay":   {"stay": "Weekly", "subjects": []string{}},
		"too many subjects": {"subjects": long},
		"a long district":   {"district": fmt.Sprintf("%0121d", 0), "subjects": []string{}},
	} {
		if code, _ := w.Call(learner, http.MethodPut, prefsURL, body); code != http.StatusBadRequest {
			t.Errorf("%s: want 400, got %d", name, code)
		}
	}
}

func TestPlansAreTheSchoolPlansOnSaleAtTodaysVersion(t *testing.T) {
	w := newWorld(t)
	learner := w.Person("student", "", 0)
	tag := token()
	var ids []string
	for n, name := range []string{"Launch", "Growth", "Retired"} {
		id := fmt.Sprintf("n%s-%d", tag, n)
		ids = append(ids, id)
		mustExec(t, w, `INSERT INTO access_plans (id, payer, name, monthly_minor, per_school, position, popular, active)
			VALUES ($1, 'school', $2, 1000, true, $3, $4, $5)`, id, "Maple "+name, -100+n, name == "Growth", name != "Retired")
		mustExec(t, w, `INSERT INTO school_plan_versions (plan_id, version, price_term_minor, learners, live_sessions, storage_gb, streaming_gb, effective)
			VALUES ($1, '2026-01', $2, 300, 10, 10, 10, '2026-01-01'), ($1, '2026-02', $3, 300, 10, 10, 10, '2026-02-01')`,
			id, int64(n+1)*1_000_000, int64(n+1)*1_100_000)
	}
	t.Cleanup(func() {
		ctx := context.Background()
		for _, q := range []string{`DELETE FROM school_plan_versions WHERE plan_id = ANY($1)`, `DELETE FROM access_plans WHERE id = ANY($1)`} {
			if _, err := w.Pool.Exec(ctx, q, ids); err != nil {
				t.Errorf("cleanup plans: %v", err)
			}
		}
	})

	code, body := w.Call(learner, http.MethodGet, plansURL, nil)
	plans, _ := body["plans"].([]any)
	if code != http.StatusOK || len(plans) < 2 {
		t.Fatalf("plans: %d %v", code, body)
	}
	first, second := plans[0].(map[string]any), plans[1].(map[string]any)
	if first["id"] != ids[0] || first["name"] != "Maple Launch" || first["price_term_ugx"] != float64(1_100_000) || first["popular"] != false {
		t.Fatalf("the first plan at its latest version: %v", first)
	}
	if second["id"] != ids[1] || second["popular"] != true {
		t.Fatalf("the popular plan: %v", second)
	}
	for _, p := range plans {
		if p.(map[string]any)["id"] == ids[2] {
			t.Fatalf("a plan no longer on sale is left out")
		}
	}
}

func TestOnlyASchoolMapleIsFeaturingNowIsMarkedFeatured(t *testing.T) {
	w := newWorld(t)
	learner := w.Person("student", "", 0)
	district := "Featured " + token()
	now := listed(w, "Now", profile{district: district})
	ended := listed(w, "Ended", profile{district: district})
	never := listed(w, "Never", profile{district: district})
	mustExec(t, w, `UPDATE network_profiles SET featured_until = now() + interval '7 days' WHERE school_id = $1`, now)
	mustExec(t, w, `UPDATE network_profiles SET featured_until = now() - interval '1 day' WHERE school_id = $1`, ended)

	_, page := w.Call(learner, http.MethodGet, listPath(map[string]string{"district": district}), nil)
	for id, want := range map[int64]bool{now: true, ended: false, never: false} {
		if got := school(page, id); got == nil || got["featured"] != want {
			t.Errorf("school %d featured should be %v: %v", id, want, got)
		}
	}
	_, one := w.Call(learner, http.MethodGet, fmt.Sprintf("/api/v1/network/schools/%d/", now), nil)
	if one["featured"] != true {
		t.Errorf("the profile says so too: %v", one["featured"])
	}
}

func TestTheProfileShowsTheSchoolsTypeTeachersAndEveryPhoto(t *testing.T) {
	w := newWorld(t)
	learner := w.Person("student", "", 0)
	district := "Profile " + token()
	full := listed(w, "Full", profile{district: district})
	plain := listed(w, "Plain", profile{district: district})
	mustExec(t, w, `UPDATE network_profiles SET school_type = 'Secondary School', teachers = 25,
		gallery = '{network/campus.png,network/robotics.png}' WHERE school_id = $1`, full)

	_, one := w.Call(learner, http.MethodGet, schoolPath(full, ""), nil)
	if one["kind"] != "Secondary School" || one["teachers"] != float64(25) {
		t.Fatalf("the profile shows the school's type and the teachers it published: %v %v", one["kind"], one["teachers"])
	}
	if fmt.Sprint(one["photos"]) != fmt.Sprint([]string{site.AssetURL("network/campus.png"), site.AssetURL("network/robotics.png")}) {
		t.Fatalf("the profile shows every photo, the campus first: %v", one["photos"])
	}
	_, bare := w.Call(learner, http.MethodGet, schoolPath(plain, ""), nil)
	if bare["kind"] != nil || bare["teachers"] != float64(0) || fmt.Sprint(bare["photos"]) != "[]" {
		t.Fatalf("a school that published none of these shows none: %v %v %v", bare["kind"], bare["teachers"], bare["photos"])
	}
}
