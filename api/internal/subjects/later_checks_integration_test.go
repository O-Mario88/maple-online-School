package subjects

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

// What a learner showed comes back in their plan on its day, one at a time, as an exercise; doing it well puts it off to
// the next day, and not doing well puts the topic back until it is shown (Edwin, 2 January 2027).
func TestATopicShownComesBackOnItsDay(t *testing.T) {
	aw := newActivityWorld(t)
	exercise := func(title string, topic, outcome int64) int64 {
		in := aw.fractions(true)
		in["title"], in["topic_id"], in["outcome_id"] = title, topic, outcome
		code, body := aw.staff(aw.teacher2, http.MethodPost, "exercises/", in)
		if code != http.StatusCreated {
			t.Fatalf("%s = %d %v", title, code, body)
		}
		return num(body["id"])
	}
	first, second := exercise("Fractions", aw.topics[0], aw.outcomes[0]), exercise("Water", aw.topics[1], aw.outcomes[1])
	tried := func(exercise int64, score, daysAgo int) {
		aw.exec(`INSERT INTO exercise_attempts (exercise_id, learner_id, answers, results, score, max_score, checked, submitted_at)
			VALUES ($1, $2, '{}', '[]', $3, 10, true, now() - make_interval(days => $4))`, exercise, aw.learner, score, daysAgo)
	}
	r := chi.NewRouter()
	pages := NewHandler(aw.w.Pool, library.NewPostgresStore(aw.w.Pool), aw.w.Auth.RequireUser)
	studyrecs.NewHandler(aw.w.Pool, aw.w.Auth.RequireUser, nil).WithSuggestions(pages.NextSteps).Mount(r)
	aw.w.Router = r
	// plan is each of the learner's items as "id title".
	plan := func() string {
		t.Helper()
		code, out := aw.w.Call(aw.learner, http.MethodGet, "/api/v1/learner/study-recommendations/", nil)
		if code != http.StatusOK {
			t.Fatalf("plan = %d %v", code, out)
		}
		lines := []string{}
		for _, it := range append(list(out["week"]), list(out["deferred"])...) {
			if it["source"] == "maple" {
				lines = append(lines, fmt.Sprint(it["id"], " ", it["purpose"], " ", it["resource"].(map[string]any)["title"], ": ", it["why"], " ", it["resource"].(map[string]any)["link"]))
			}
		}
		return strings.Join(lines, "\n")
	}

	tried(first, 9, 1)
	if got := plan(); strings.Contains(got, "again-") {
		t.Errorf("asked the day after: %s", got)
	}
	aw.exec(`UPDATE exercise_attempts SET submitted_at = submitted_at - interval '3 days' WHERE learner_id = $1`, aw.learner)
	tried(second, 9, 8)
	got := plan()
	if strings.Count(got, "again-topic-") != 1 || !strings.Contains(got, fmt.Sprintf("again-topic-%d retention Show it again: ", aw.topics[1])) || !strings.Contains(got, "5 questions to see that it has stayed.") {
		t.Errorf("one at a time, the longest waiting: %s", got)
	}

	if !strings.Contains(got, fmt.Sprintf("exercise=%d&again=1", second)) {
		t.Errorf("it opens on the answers given before: %s", got)
	}

	tried(second, 8, 0)
	if got := plan(); strings.Contains(got, "again-") {
		t.Errorf("a second check the same day: %s", got)
	}
	aw.exec(`UPDATE exercise_attempts SET submitted_at = submitted_at - interval '1 day' WHERE learner_id = $1`, aw.learner)
	if got := plan(); !strings.Contains(got, fmt.Sprintf("again-topic-%d ", aw.topics[0])) {
		t.Errorf("the next day, the other one: %s", got)
	}
	tried(first, 3, 0)
	if got := plan(); strings.Contains(got, "again-") || !strings.Contains(got, "Look at it again: ") || !strings.Contains(got, "but not when it came back on") {
		t.Errorf("one that slipped is back in the plan: %s", got)
	}
}
