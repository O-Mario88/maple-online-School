package counselling

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	mine  = "/api/v1/counselling/"
	guide = "/api/v1/counselling/guide/"
)

func setupWorld(t *testing.T) *testkit.World {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	return w
}

func list(page map[string]any, key string) []map[string]any {
	var out []map[string]any
	items, _ := page[key].([]any)
	for _, i := range items {
		out = append(out, i.(map[string]any))
	}
	return out
}

func day(offset int) string { return time.Now().AddDate(0, 0, offset).Format(time.DateOnly) }

type school struct {
	id, head, counsellor, teacher, learner, classmate, parent, outsider int64
}

func newSchool(t *testing.T, w *testkit.World) school {
	s := school{id: w.School("Counselling School")}
	w.Term(s.id)
	s.head = w.Person("institution", "headteacher", s.id)
	s.counsellor = w.Person("teacher", "counselor", s.id)
	s.teacher = w.Person("teacher", "class_teacher", s.id)
	s.learner = w.Person("student", "student", s.id)
	s.classmate = w.Person("student", "student", s.id)
	s.parent = w.Person("parent", "parent", s.id)
	w.LinkParent(s.parent, s.learner, "approved")
	s.outsider = w.Person("student", "student", w.School("Elsewhere"))
	return s
}

func session(s school, learners []int64, extra map[string]any) map[string]any {
	body := map[string]any{
		"school_id": s.id, "held_on": day(0), "style": "individual", "area": "psychosocial", "learner_ids": learners,
		"notes_agreed": true, "notes": "Spoke about missing home since the move.", "plan": "Join the Drama Club; write one worry down each evening.",
		"referral": "", "follow_up_on": day(7),
	}
	for k, v := range extra {
		body[k] = v
	}
	return body
}

// Every member of staff opens the guide to guidance and counselling, in Maple's words with the books' pages; a
// learner and a parent never do (docs/curriculum-ncdc.md section 14, N8c).
func TestStaffReadTheGuideAndLearnersAndParentsDoNot(t *testing.T) {
	w := setupWorld(t)
	s := newSchool(t, w)
	for name, user := range map[string]int64{"a counsellor": s.counsellor, "a teacher": s.teacher, "a head": s.head} {
		code, page := w.Call(user, http.MethodGet, guide, nil)
		if code != http.StatusOK || len(list(page, "sections")) < 8 {
			t.Errorf("%s reads the guide: %d %v", name, code, page["title"])
		}
		for _, sec := range list(page, "sections") {
			if sec["pages"] == "" || len(sec["points"].([]any)) == 0 {
				t.Errorf("every section names its pages and holds points: %v", sec)
			}
		}
	}
	for name, user := range map[string]int64{"a learner": s.learner, "a parent": s.parent} {
		if code, _ := w.Call(user, http.MethodGet, guide, nil); code != http.StatusForbidden {
			t.Errorf("%s may not read the guide: %d", name, code)
		}
	}
}

// A counsellor records a session that only they can read; a teacher counsels once the school names them, and even
// then reads only their own sessions. Learners, parents and school leaders never read a session.
func TestACounsellorKeepsASessionNoOneElseCanRead(t *testing.T) {
	w := setupWorld(t)
	s := newSchool(t, w)

	code, page := w.Call(s.counsellor, http.MethodGet, mine, nil)
	if code != http.StatusOK || len(list(page, "schools")) != 1 || len(list(list(page, "schools")[0], "learners")) != 2 {
		t.Fatalf("a counsellor counsels at their school and may pick its learners: %d %v", code, page)
	}
	if _, page := w.Call(s.teacher, http.MethodGet, mine, nil); len(list(page, "schools")) != 0 {
		t.Fatalf("a teacher the school has not named counsels nowhere: %v", page)
	}

	refused := map[string]map[string]any{
		"notes without the learner's agreement": session(s, []int64{s.learner}, map[string]any{"notes_agreed": false}),
		"an individual session with two":        session(s, []int64{s.learner, s.classmate}, nil),
		"a group session with one":              session(s, []int64{s.learner}, map[string]any{"style": "group"}),
		"another school's learner":              session(s, []int64{s.outsider}, nil),
		"an area outside the three":             session(s, []int64{s.learner}, map[string]any{"area": "discipline"}),
		"a follow-up before the session":        session(s, []int64{s.learner}, map[string]any{"follow_up_on": day(-1)}),
		"no learner":                            session(s, []int64{}, nil),
	}
	for name, body := range refused {
		if code, b := w.Call(s.counsellor, http.MethodPost, mine, body); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", name, code, b)
		}
	}
	if code, _ := w.Call(s.teacher, http.MethodPost, mine, session(s, []int64{s.learner}, nil)); code != http.StatusForbidden {
		t.Errorf("a teacher the school has not named may not record a session: %d", code)
	}

	code, page = w.Call(s.counsellor, http.MethodPost, mine, session(s, []int64{s.learner}, nil))
	sessions := list(page, "sessions")
	if code != http.StatusCreated || len(sessions) != 1 || sessions[0]["notes"] != "Spoke about missing home since the move." {
		t.Fatalf("the counsellor records the session: %d %v", code, page)
	}
	id := int64(sessions[0]["id"].(float64))
	one := fmt.Sprintf("%s%d/", mine, id)

	// The head names the teacher to counsel; the teacher counsels, but reads only their own sessions.
	named := fmt.Sprintf("/api/v1/schools/%d/counselling/counsellors/", s.id)
	if code, b := w.Call(s.teacher, http.MethodPost, named, map[string]any{"user_id": s.teacher}); code != http.StatusForbidden {
		t.Errorf("a teacher may not name themselves: %d %v", code, b)
	}
	if code, b := w.Call(s.head, http.MethodPost, named, map[string]any{"user_id": s.learner}); code != http.StatusBadRequest {
		t.Errorf("a learner cannot be named to counsel: %d %v", code, b)
	}
	if code, b := w.Call(s.head, http.MethodPost, named, map[string]any{"user_id": s.teacher}); code != http.StatusOK {
		t.Fatalf("the head names the teacher: %d %v", code, b)
	}
	// The teacher is told once, with the way in, and their account says they counsel (acceptance audit A68).
	if code, _ := w.Call(s.head, http.MethodPost, named, map[string]any{"user_id": s.teacher}); code != http.StatusOK || w.Notes(s.teacher, "counselling") != 1 {
		t.Errorf("naming the teacher again tells them again: %d, %d notes", code, w.Notes(s.teacher, "counselling"))
	}
	for name, want := range map[string]struct {
		user     int64
		counsels bool
	}{"the counsellor": {s.counsellor, true}, "the named teacher": {s.teacher, true}, "the head": {s.head, false}, "a learner": {s.learner, false}} {
		held, err := identity.NewPostgresStore(w.Pool).Memberships(context.Background(), want.user)
		if err != nil || len(held) == 0 || held[0].Counsels != want.counsels {
			t.Errorf("%s counsels: %+v %v", name, held, err)
		}
	}
	if code, b := w.Call(s.teacher, http.MethodPost, mine, session(s, []int64{s.learner, s.classmate}, map[string]any{"style": "group", "area": "academic", "notes_agreed": false, "notes": ""})); code != http.StatusCreated {
		t.Fatalf("a named teacher records a group session: %d %v", code, b)
	}

	for name, user := range map[string]int64{"another counsellor": s.teacher, "the head": s.head} {
		_, page := w.Call(user, http.MethodGet, mine, nil)
		for _, other := range list(page, "sessions") {
			if int64(other["id"].(float64)) == id {
				t.Errorf("%s may not list the counsellor's session", name)
			}
		}
		if code, _ := w.Call(user, http.MethodPut, one, map[string]any{"plan": "Changed", "referral": "", "follow_up_on": nil, "closed": false}); code != http.StatusNotFound {
			t.Errorf("%s may not change the counsellor's session: %d", name, code)
		}
	}
	for name, user := range map[string]int64{"the learner": s.learner, "their parent": s.parent} {
		if code, _ := w.Call(user, http.MethodGet, mine, nil); code != http.StatusForbidden {
			t.Errorf("%s may not reach the counselling record: %d", name, code)
		}
	}

	// A leader sees how many sessions were held and which follow-ups are due, never what was said or with whom.
	summary := fmt.Sprintf("/api/v1/schools/%d/counselling/", s.id)
	for name, user := range map[string]int64{"a teacher": s.teacher, "the counsellor": s.counsellor, "a learner": s.learner} {
		if code, _ := w.Call(user, http.MethodGet, summary, nil); code != http.StatusForbidden {
			t.Errorf("%s may not read the school's counselling summary: %d", name, code)
		}
	}
	code, page = w.Call(s.head, http.MethodGet, summary, nil)
	if code != http.StatusOK || page["sessions"] != float64(2) || page["psychosocial"] != float64(1) || page["academic"] != float64(1) || page["group"] != float64(1) {
		t.Fatalf("the head reads the counts: %d %v", code, page)
	}
	due := list(page, "follow_ups")
	if len(due) != 2 {
		t.Fatalf("both follow-ups are due within the week: %v", due)
	}
	raw, _ := json.Marshal(page)
	for _, secret := range []string{"missing home", "Drama Club", fmt.Sprintf(`"%d"`, s.learner), "learner"} {
		if strings.Contains(string(raw), secret) {
			t.Errorf("the summary never holds %q: %s", secret, raw)
		}
	}
	if counsellors := list(page, "counsellors"); len(counsellors) != 2 {
		t.Errorf("the counsellor by role and the named teacher: %v", counsellors)
	}

	// The counsellor closes the session after the follow-up; it no longer shows as due.
	code, page = w.Call(s.counsellor, http.MethodPut, one, map[string]any{"plan": "Keep going with the club.", "referral": "", "follow_up_on": nil, "closed": true})
	if code != http.StatusOK || list(page, "sessions")[0]["closed_at"] == nil {
		t.Fatalf("the counsellor closes the session: %d %v", code, page)
	}
	if _, page := w.Call(s.head, http.MethodGet, summary, nil); len(list(page, "follow_ups")) != 1 {
		t.Errorf("a closed session's follow-up is no longer due: %v", page["follow_ups"])
	}

	// Taking the teacher off the counsellors leaves their sessions with them, unread by anyone else.
	if code, _ := w.Call(s.head, http.MethodDelete, fmt.Sprintf("%s%d/", named, s.teacher), nil); code != http.StatusOK {
		t.Fatalf("the head takes the teacher off: %d", code)
	}
	if _, page := w.Call(s.teacher, http.MethodGet, mine, nil); len(list(page, "schools")) != 0 || len(list(page, "sessions")) != 1 {
		t.Errorf("the teacher no longer counsels but keeps reading their own session: %v", page)
	}
}
