package careercounselling_test

import (
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/careercounselling"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	basePath     = "/api/v1/learner/counselling/"
	sessionsPath = basePath + "sessions/"
)

func world(t *testing.T) *testkit.World {
	w := testkit.New(t)
	r := chi.NewRouter()
	w.Auth.Mount(r)
	careercounselling.NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	return w
}

// counsellor adds a counsellor with slots starting at each offset from now; it is removed when the test ends.
func counsellor(t *testing.T, w *testkit.World, name string, offsets ...time.Duration) (int64, []int64) {
	t.Helper()
	var id int64
	err := w.Pool.QueryRow(t.Context(), `INSERT INTO career_counsellors (name, title, about, location, languages, focus, areas, photo_key, verified_on)
		VALUES ($1, 'Career Counselor', 'Helps with careers.', 'Kampala, Uganda', '{English}', '{Healthcare}', '{health}', 'counsellors/test.jpg', '2026-09-01') RETURNING id`, name).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = w.Pool.Exec(t.Context(), `DELETE FROM career_counsellors WHERE id = $1`, id) })
	slots := make([]int64, 0, len(offsets))
	for _, off := range offsets {
		var slot int64
		if err := w.Pool.QueryRow(t.Context(), `INSERT INTO career_counselling_slots (counsellor_id, starts_at, minutes) VALUES ($1, $2, 45) RETURNING id`, id, time.Now().Add(off)).Scan(&slot); err != nil {
			t.Fatal(err)
		}
		slots = append(slots, slot)
	}
	return id, slots
}

func list(m map[string]any, key string) []any {
	xs, _ := m[key].([]any)
	return xs
}

func hasID(xs []any, id int64) bool {
	for _, x := range xs {
		if row, ok := x.(map[string]any); ok && fmt.Sprint(row["id"]) == fmt.Sprint(id) {
			return true
		}
	}
	return false
}

func TestALearnerBooksACounsellorAndCancels(t *testing.T) {
	w := world(t)
	learner := w.Person("student", "", 0)
	other := w.Person("student", "", 0)
	teacher := w.Person("teacher", "", 0)
	c, slots := counsellor(t, w, "Test Counsellor", 48*time.Hour, 72*time.Hour, -2*time.Hour)

	if code, _ := w.Call(0, http.MethodGet, basePath, nil); code != http.StatusUnauthorized {
		t.Errorf("signed out, nothing is shown: %d", code)
	}
	if code, _ := w.Call(teacher, http.MethodGet, basePath, nil); code != http.StatusForbidden {
		t.Errorf("counselling is for learners: %d", code)
	}
	code, got := w.Call(learner, http.MethodGet, basePath, nil)
	if code != http.StatusOK || !hasID(list(got, "counsellors"), c) || len(list(got, "topics")) == 0 {
		t.Fatalf("a learner sees the counsellors and the topics: %d %v", code, got)
	}
	if !hasID(list(got, "slots"), slots[0]) || !hasID(list(got, "slots"), slots[1]) || hasID(list(got, "slots"), slots[2]) {
		t.Errorf("only times still to come are offered: %v", list(got, "slots"))
	}
	for _, x := range list(got, "counsellors") {
		row := x.(map[string]any)
		if fmt.Sprint(row["id"]) != fmt.Sprint(c) {
			continue
		}
		if row["photo"] != "/api/v1/site/assets/counsellors/test.jpg" || row["verified"] != "2026-09" || row["rating"] != nil {
			t.Errorf("a counsellor shows their picture and when Maple checked them, and no made-up rating: %v", row)
		}
	}
	topic := list(got, "topics")[0]

	if code, _ := w.Call(learner, http.MethodPost, sessionsPath, map[string]any{"slot": slots[0], "topic": "Anything at all"}); code != http.StatusBadRequest {
		t.Errorf("a topic must be one of Maple's: %d", code)
	}
	if code, _ := w.Call(learner, http.MethodPost, sessionsPath, map[string]any{"slot": slots[2], "topic": topic}); code != http.StatusNotFound {
		t.Errorf("a time that has passed can't be booked: %d", code)
	}
	code, booked := w.Call(learner, http.MethodPost, sessionsPath, map[string]any{"slot": slots[0], "topic": topic})
	if code != http.StatusCreated || booked["id"] == nil || booked["topic"] != topic {
		t.Fatalf("a learner books a free time: %d %v", code, booked)
	}
	if code, res := w.Call(other, http.MethodPost, sessionsPath, map[string]any{"slot": slots[0], "topic": topic}); code != http.StatusConflict || res["code"] != "taken" {
		t.Errorf("a booked time is no longer free: %d %v", code, res)
	}
	if code, res := w.Call(learner, http.MethodPost, sessionsPath, map[string]any{"slot": slots[1], "topic": topic}); code != http.StatusConflict || res["code"] != "one_upcoming" {
		t.Errorf("a learner has one session coming at a time: %d %v", code, res)
	}
	_, after := w.Call(learner, http.MethodGet, basePath, nil)
	if hasID(list(after, "slots"), slots[0]) || len(list(after, "sessions")) != 1 {
		t.Errorf("the booked time leaves the free times and joins the learner's sessions: %v", after)
	}
	_, theirs := w.Call(other, http.MethodGet, basePath, nil)
	if len(list(theirs, "sessions")) != 0 {
		t.Errorf("a learner sees only their own sessions: %v", theirs)
	}

	session := fmt.Sprintf("%s%v/", sessionsPath, booked["id"])
	if code, _ := w.Call(other, http.MethodGet, session, nil); code != http.StatusNotFound {
		t.Errorf("another learner can't open the session: %d", code)
	}
	code, early := w.Call(learner, http.MethodGet, session, nil)
	if code != http.StatusOK || early["state"] != "early" || early["join_url"] != nil {
		t.Errorf("two days ahead the room isn't open and has no link yet: %d %v", code, early)
	}
	if who, _ := early["counsellor"].(map[string]any); who["name"] != "Test Counsellor" {
		t.Errorf("the session names its counsellor: %v", early)
	}
	if code, _ := w.Call(other, http.MethodDelete, session, nil); code != http.StatusNotFound {
		t.Errorf("another learner can't cancel it: %d", code)
	}
	if code, _ := w.Call(learner, http.MethodDelete, session, nil); code != http.StatusNoContent {
		t.Fatalf("the learner cancels it: %d", code)
	}
	if code, _ := w.Call(learner, http.MethodGet, session, nil); code != http.StatusNotFound {
		t.Errorf("a cancelled session is gone: %d", code)
	}
	if code, _ := w.Call(other, http.MethodPost, sessionsPath, map[string]any{"slot": slots[0], "topic": topic}); code != http.StatusCreated {
		t.Errorf("a cancelled time is free again: %d", code)
	}
}

var room = regexp.MustCompile(`^https://meet\.jit\.si/maple-[a-z0-9]{20}$`)

func TestTheRoomOpensTenMinutesBeforeTheSession(t *testing.T) {
	w := world(t)
	learner := w.Person("student", "", 0)
	_, slots := counsellor(t, w, "Soon Counsellor", 5*time.Minute)
	_, got := w.Call(learner, http.MethodGet, basePath, nil)
	topic := list(got, "topics")[0]
	_, booked := w.Call(learner, http.MethodPost, sessionsPath, map[string]any{"slot": slots[0], "topic": topic})
	session := fmt.Sprintf("%s%v/", sessionsPath, booked["id"])

	code, open := w.Call(learner, http.MethodGet, session, nil)
	if code != http.StatusOK || open["state"] != "open" || !room.MatchString(fmt.Sprint(open["join_url"])) {
		t.Fatalf("five minutes ahead the room is open, with its private link: %d %v", code, open)
	}
	if code, _ := w.Call(learner, http.MethodDelete, session, nil); code != http.StatusNoContent {
		t.Errorf("a session not yet started can still be cancelled: %d", code)
	}

	// Once a session has ended, the link is gone.
	_, later := counsellor(t, w, "Past Counsellor", 3*time.Minute)
	_, again := w.Call(learner, http.MethodPost, sessionsPath, map[string]any{"slot": later[0], "topic": topic})
	if _, err := w.Pool.Exec(t.Context(), `UPDATE career_counselling_slots SET starts_at = now() - interval '2 hours' WHERE id = $1`, later[0]); err != nil {
		t.Fatal(err)
	}
	code, ended := w.Call(learner, http.MethodGet, fmt.Sprintf("%s%v/", sessionsPath, again["id"]), nil)
	if code != http.StatusOK || ended["state"] != "ended" || ended["join_url"] != nil {
		t.Errorf("after the session the room is closed: %d %v", code, ended)
	}
	if strings.Contains(fmt.Sprint(ended), "maple-") {
		t.Errorf("an ended session doesn't give out its room: %v", ended)
	}
}

func TestALearnerMovesTheirSessionToAnotherTime(t *testing.T) {
	w := world(t)
	learner := w.Person("student", "", 0)
	other := w.Person("student", "", 0)
	_, slots := counsellor(t, w, "Move Counsellor", 48*time.Hour, 72*time.Hour, 96*time.Hour)
	_, got := w.Call(learner, http.MethodGet, basePath, nil)
	topic := list(got, "topics")[1]
	_, first := w.Call(learner, http.MethodPost, sessionsPath, map[string]any{"slot": slots[0], "topic": topic})
	w.Call(other, http.MethodPost, sessionsPath, map[string]any{"slot": slots[2], "topic": topic})

	if code, _ := w.Call(other, http.MethodPost, sessionsPath, map[string]any{"slot": slots[1], "topic": topic, "replaces": first["id"]}); code != http.StatusNotFound {
		t.Errorf("a learner can't move someone else's session: %d", code)
	}
	if code, res := w.Call(learner, http.MethodPost, sessionsPath, map[string]any{"slot": slots[2], "topic": topic, "replaces": first["id"]}); code != http.StatusConflict || res["code"] != "taken" {
		t.Errorf("moving to a taken time fails: %d %v", code, res)
	}
	if code, _ := w.Call(learner, http.MethodGet, fmt.Sprintf("%s%v/", sessionsPath, first["id"]), nil); code != http.StatusOK {
		t.Errorf("a move that fails keeps the session: %d", code)
	}
	code, moved := w.Call(learner, http.MethodPost, sessionsPath, map[string]any{"slot": slots[1], "topic": topic, "replaces": first["id"]})
	if code != http.StatusCreated || moved["topic"] != topic {
		t.Fatalf("a learner moves their session: %d %v", code, moved)
	}
	_, after := w.Call(learner, http.MethodGet, basePath, nil)
	if len(list(after, "sessions")) != 1 || !hasID(list(after, "slots"), slots[0]) {
		t.Errorf("the old time is free again and the learner has one session: %v", after)
	}
}
