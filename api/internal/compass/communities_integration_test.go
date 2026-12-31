package compass

import (
	"net/http"
	"strings"
	"testing"
)

// The directory with institutions and programs, and two moderated communities with a group session.
var withCommunities = strings.TrimSuffix(strings.TrimSpace(withUniversities), "}") + `,
  "communities": [
    {"id": "g1", "title": "Future Health Workers", "topic": "Healthcare", "field": "Health", "members": 1240, "active_this_week": 312,
     "created": "2025-09-01", "mentor": "Sr. Ruth Nansubuga, registered nurse", "about": "Explore healthcare careers.",
     "tags": ["Nursing"], "latest": "Diploma or degree?", "photo": "cc/g1.png", "suggested": false},
    {"id": "g7", "title": "Data & AI Careers", "topic": "Technology", "field": "ICT", "members": 1120, "active_this_week": 260,
     "created": "2026-06-01", "mentor": null, "about": "Statistics and AI.", "tags": [], "latest": "", "photo": null, "suggested": true}
  ],
  "group_session": {"id": "gs1", "title": "Careers in Healthcare", "host": "Future Health Workers", "date": "2026-11-18",
    "time": "4:00 PM – 5:00 PM", "photo": "cc/group.png"}
}`

func TestALearnerSavesProgramsAndJoinsCommunities(t *testing.T) {
	w := compassWorld(t)
	writeBody(t, w, withCommunities)
	learner := w.Person("student", "", 0)
	other := w.Person("student", "", 0)

	_, got := w.Call(learner, http.MethodGet, "/api/v1/learner/careers/", nil)
	d := got["compass"].(map[string]any)
	if n := len(d["universities"].([]any)); n != 2 {
		t.Errorf("the learner's Career Compass lists the institutions: %d", n)
	}
	if p := d["careers"].([]any)[0].(map[string]any)["program_ids"].([]any); len(p) != 1 || p[0] != "klu-bns" {
		t.Errorf("a career names the programs that lead to it: %v", p)
	}
	gs := d["group_session"].(map[string]any)
	if gs["title"] != "Careers in Healthcare" || !strings.HasSuffix(gs["photo"].(string), "cc/group.png") {
		t.Errorf("the next group session, its picture served: %v", gs)
	}
	members := func(as int64) float64 {
		_, b := w.Call(as, http.MethodGet, "/api/v1/learner/careers/", nil)
		return b["compass"].(map[string]any)["communities"].([]any)[0].(map[string]any)["members"].(float64)
	}
	if m := members(learner); m != 1240 {
		t.Errorf("members before anyone joins here: %v", m)
	}

	mine := emptyMine()
	mine["saved_programs"] = []string{"klu-bns"}
	mine["saved_institutions"] = []string{"kampala-lakes-university"}
	mine["communities"] = []string{"g1"}
	if code, b := w.Call(learner, http.MethodPut, "/api/v1/learner/careers/mine/", mine); code != http.StatusOK {
		t.Fatalf("the learner saves a program and joins a community: %d %v", code, b)
	}
	_, got = w.Call(learner, http.MethodGet, "/api/v1/learner/careers/", nil)
	back := got["mine"].(map[string]any)
	if back["saved_programs"].([]any)[0] != "klu-bns" || back["communities"].([]any)[0] != "g1" || back["saved_institutions"].([]any)[0] != "kampala-lakes-university" {
		t.Errorf("read back: %v", back)
	}
	if m := members(other); m != 1241 {
		t.Errorf("a learner who joins counts as a member: %v", m)
	}
	_, theirs := w.Call(other, http.MethodGet, "/api/v1/learner/careers/", nil)
	if n := len(theirs["mine"].(map[string]any)["communities"].([]any)); n != 0 {
		t.Errorf("another learner hasn't joined: %d", n)
	}

	registered := emptyMine()
	registered["registrations"] = map[string]string{"gs1": "registered"}
	if code, b := w.Call(learner, http.MethodPut, "/api/v1/learner/careers/mine/", registered); code != http.StatusOK || b["registrations"].(map[string]any)["gs1"] != "registered" {
		t.Errorf("the learner registers for the communities' live session: %d %v", code, b)
	}
	registered["registrations"] = map[string]string{"gs2": "registered"}
	if code, _ := w.Call(learner, http.MethodPut, "/api/v1/learner/careers/mine/", registered); code != http.StatusBadRequest {
		t.Errorf("a session nobody planned = %d", code)
	}

	for field, bad := range map[string][]string{"saved_programs": {"gone"}, "communities": {"g99"}, "saved_institutions": {"no-such-place"}} {
		m := emptyMine()
		m[field] = bad
		if code, _ := w.Call(learner, http.MethodPut, "/api/v1/learner/careers/mine/", m); code != http.StatusBadRequest {
			t.Errorf("%s %v isn't in the directory: %d", field, bad, code)
		}
	}
}
