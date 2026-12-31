package subjects

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/mastery"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

// setWorld is a class of two whose teacher sets a school exercise on two outcomes of one topic: the first four
// questions practise comparing fractions, the written one explaining it.
type setWorld struct {
	activityWorld
	mate, explains, exercise int64
	questions                []string
}

func newSetWorld(t *testing.T) setWorld {
	t.Helper()
	sw := setWorld{activityWorld: newActivityWorld(t)}
	sw.mate = sw.classmate(t)
	sw.explains = sw.scalar(`INSERT INTO curriculum_topiccompetency (description, code, curriculum_version_id, topic_id)
		VALUES ('Finds a fraction of an amount', 'F3', $1, $2) RETURNING id`, sw.version, sw.topics[0])
	in := sw.fractions(true)
	in["questions"].([]any)[2].(map[string]any)["outcome_id"] = sw.explains
	code, made := sw.staff(sw.teacher2, http.MethodPost, "exercises/", in)
	if code != http.StatusCreated {
		t.Fatalf("exercise = %d %v", code, made)
	}
	sw.exercise = num(made["id"])
	for _, q := range list(made["questions"]) {
		sw.questions = append(sw.questions, fmt.Sprint(num(q["id"])))
	}
	t.Cleanup(func() { sw.exec(`DELETE FROM study_recommendations WHERE author_id = $1`, sw.teacher) })
	r := chi.NewRouter()
	pages := NewHandler(sw.w.Pool, library.NewPostgresStore(sw.w.Pool), sw.w.Auth.RequireUser)
	pages.Mount(r)
	studyrecs.NewHandler(sw.w.Pool, sw.w.Auth.RequireUser, nil).WithSuggestions(pages.NextSteps).Mount(r)
	mastery.NewHandler(sw.w.Pool, mastery.NewClient("http://127.0.0.1:1"), sw.w.Auth.RequireUser).Mount(r)
	sw.w.Router = r
	return sw
}

func (sw setWorld) body(purpose string, to map[string]any) map[string]any {
	in := map[string]any{"subject": "Mathematics", "skill": "Fractions", "goal": "Compare fractions and find a fraction of an amount",
		"criterion": "The exercise is tried", "purpose": purpose, "required": true, "competency_id": sw.outcomes[0],
		"resource": map[string]any{"kind": "exercise", "ref": fmt.Sprintf("exercise:%d", sw.exercise)}, "effort_minutes": 20, "due_on": "2027-01-15"}
	for k, v := range to {
		in[k] = v
	}
	return in
}

func (sw setWorld) set(key string, in map[string]any) (int, map[string]any) {
	return sw.w.CallWithHeaders(sw.teacher, http.MethodPost, "/api/v1/teacher/study-recommendations/", in, map[string]string{"Idempotency-Key": key})
}

// try answers with the calculation wrong, and the written answer checked as right.
func (sw setWorld) try(t *testing.T, learner int64, amount int) {
	t.Helper()
	path := fmt.Sprintf("/api/v1/learner/subjects/class-%d/exercises/%d/attempts/", sw.class, sw.exercise)
	q := sw.questions
	answers := map[string]any{q[0]: map[string]any{"choice": 1}, q[1]: map[string]any{"text": "1/2"}, q[2]: map[string]any{"number": amount},
		q[3]: map[string]any{"matches": []string{"0.25", "0.5", "0.75"}}, q[4]: map[string]any{"text": "10/15 is more than 9/15."}}
	if code, body := sw.w.Call(learner, http.MethodPost, path, map[string]any{"answers": answers}); code != http.StatusOK {
		t.Fatalf("try = %d %v", code, body)
	}
	if code, body := sw.w.Call(learner, http.MethodPut, path+"latest/self-check/", map[string]any{"checks": map[string]string{q[4]: "got_it"}}); code != http.StatusOK {
		t.Fatalf("self-check = %d %v", code, body)
	}
}

func (sw setWorld) outcomesOf(t *testing.T, rec int64) map[string]any {
	t.Helper()
	code, out := sw.w.Call(sw.teacher, http.MethodGet, fmt.Sprintf("/api/v1/teacher/study-recommendations/%d/outcomes/", rec), nil)
	if code != http.StatusOK {
		t.Fatalf("outcomes = %d %v", code, out)
	}
	return out
}

func (sw setWorld) standing(t *testing.T, rec, learner int64) map[string]any {
	t.Helper()
	for _, l := range list(sw.outcomesOf(t, rec)["learners"]) {
		if num(l["learner"]) == learner {
			return l
		}
	}
	t.Fatalf("learner %d isn't in the study", learner)
	return nil
}

func (sw setWorld) planTitle(t *testing.T, learner int64) string {
	t.Helper()
	code, plan := sw.w.Call(learner, http.MethodGet, "/api/v1/learner/study-recommendations/", nil)
	if code != http.StatusOK {
		t.Fatalf("plan = %d %v", code, plan)
	}
	next, _ := plan["next_action"].(map[string]any)
	if next == nil || next["source"] != "teacher" {
		return ""
	}
	return fmt.Sprint(next["resource"].(map[string]any)["title"], " by ", next["due_on"])
}

// A teacher sets an exercise for a whole class, a squad or chosen learners, with a day to finish it (audit F-23).
// Trying it is what finishes it, never the learner's word, and the teacher reads how each outcome went.
func TestAnExerciseIsSetForAClassWithADueDateAndFinishedByTryingIt(t *testing.T) {
	sw := newSetWorld(t)
	class := map[string]any{"class_id": sw.class}
	code, preview := sw.w.Call(sw.teacher, http.MethodPost, "/api/v1/teacher/study-recommendations/preview/", sw.body("consolidation", class))
	if code != http.StatusOK || len(list(preview["eligible"])) != 2 {
		t.Fatalf("preview = %d %v", code, preview)
	}
	code, set := sw.set("set-class", sw.body("consolidation", class))
	if code != http.StatusCreated || num(set["recipients"]) != 2 {
		t.Fatalf("set = %d %v", code, set)
	}
	rec := num(set["id"])
	if got := sw.planTitle(t, sw.mate); got != "Comparing fractions by 2027-01-15" {
		t.Errorf("a classmate's next action = %q", got)
	}

	// Saying it is finished doesn't finish it: Maple sees whether it was tried.
	event := fmt.Sprintf("/api/v1/learner/study-recommendations/%d/events/", rec)
	if code, body := sw.w.Call(sw.learner, http.MethodPost, event, map[string]any{"event_id": "said", "kind": "finished"}); code != http.StatusCreated {
		t.Fatalf("finished = %d %v", code, body)
	}
	if got := sw.standing(t, rec, sw.learner); got["state"] != "started" || got["exercise"].(map[string]any)["first_percent"] != nil {
		t.Errorf("said to be finished, never tried: %v", got)
	}

	sw.try(t, sw.learner, 200)
	sw.try(t, sw.learner, 450)
	got := sw.standing(t, rec, sw.learner)
	tries := got["exercise"].(map[string]any)
	if got["state"] != "attempted" || num(tries["tries"]) != 2 || num(tries["first_percent"]) != 75 || num(tries["best_percent"]) != 100 {
		t.Errorf("after two tries: %v", got)
	}
	if got := sw.planTitle(t, sw.learner); got != "" {
		t.Errorf("a tried exercise is still the next thing to do: %q", got)
	}
	// The first try is what each outcome is read from: the later one was made with the answers seen.
	read := map[int64]string{}
	for _, o := range list(sw.outcomesOf(t, rec)["exercise_outcomes"]) {
		read[num(o["outcome_id"])] = fmt.Sprint(num(o["tried"]), " ", num(o["secure"]), " ", num(o["developing"]), " ", num(o["gap"]), " ", o["class_wide"])
	}
	if len(read) != 2 || read[sw.outcomes[0]] != "1 1 0 0 false" || read[sw.explains] != "1 0 0 1 false" {
		t.Errorf("by outcome (tried, secure, developing, gap): %v", read)
	}
}

func TestWhoAnExerciseCanBeSetFor(t *testing.T) {
	sw := newSetWorld(t)
	squad := sw.scalar(`INSERT INTO study_squads (slug, name, class_id) VALUES ('set-squad-' || $1::bigint, 'Fractions squad', $1) RETURNING id`, sw.class)
	t.Cleanup(func() { sw.exec(`DELETE FROM study_squads WHERE id = $1`, squad) })
	sw.exec(`INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name, avatar_asset, sort_order)
		VALUES ($1, $2, 'u' || $2::bigint, 'Member', '', 1)`, squad, sw.mate)
	others := sw.w.Class(sw.school, sw.teacher2)

	for name, tc := range map[string]struct {
		to   map[string]any
		want int
	}{
		"one squad":                  {map[string]any{"squad_id": squad}, http.StatusCreated},
		"nobody":                     {map[string]any{}, http.StatusBadRequest},
		"a class and chosen people":  {map[string]any{"class_id": sw.class, "learners": []int64{sw.learner}}, http.StatusBadRequest},
		"another teacher's class":    {map[string]any{"class_id": others}, http.StatusBadRequest},
		"a class that doesn't exist": {map[string]any{"class_id": 999999999}, http.StatusBadRequest},
	} {
		code, body := sw.set("who-"+name, sw.body("consolidation", tc.to))
		if code != tc.want || (code == http.StatusCreated && num(body["recipients"]) != 1) {
			t.Errorf("%s = %d %v", name, code, body)
		}
	}
	if got := sw.planTitle(t, sw.learner); got != "" {
		t.Errorf("a learner outside the squad was given it: %q", got)
	}
}

// A diagnostic shows where a learner starts. It is their first try or nothing, it is never held against them, and what
// it shows is what Maple suggests next.
func TestADiagnosticShowsWhereALearnerStartsAndCountsForNothing(t *testing.T) {
	sw := newSetWorld(t)
	class := map[string]any{"class_id": sw.class}
	book := sw.body("diagnostic", class)
	book["resource"] = map[string]any{"kind": "squad", "ref": "squad:1"}
	if code, body := sw.set("not-an-exercise", book); code != http.StatusBadRequest {
		t.Errorf("a diagnostic that isn't an exercise = %d %v", code, body)
	}
	sw.try(t, sw.mate, 450)
	code, set := sw.set("diagnose", sw.body("diagnostic", class))
	excluded := list(set["excluded"])
	if code != http.StatusCreated || num(set["recipients"]) != 1 || len(excluded) != 1 || num(excluded[0]["learner"]) != sw.mate {
		t.Fatalf("a learner who has seen the answers can't be diagnosed with it: %d %v", code, set)
	}
	sw.try(t, sw.learner, 200)
	sw.try(t, sw.learner, 450)
	rows := sw.scalar(`SELECT count(*) FROM exercise_attempts WHERE learner_id = $1 AND diagnostic`, sw.learner)
	if rows != 1 {
		t.Errorf("%d tries were kept as the diagnostic, want the first alone", rows)
	}
	if got := sw.standing(t, num(set["id"]), sw.learner); got["state"] != "attempted" {
		t.Errorf("after the diagnostic: %v", got)
	}
	// The gap it found, not the whole exercise, is what Progress names.
	gaps := func() map[int64]string {
		_, page := sw.progress(sw.learner)
		out := map[int64]string{}
		for _, rec := range list(page["recommendations"]) {
			if o, _ := rec["outcome"].(map[string]any); o != nil {
				out[num(o["id"])] = fmt.Sprint(rec["reason"])
			}
		}
		return out
	}
	if got := gaps(); len(got) != 0 {
		t.Errorf("the second try closed the gap the first showed: %v", got)
	}
	// Another round of the same exercise can still be set, now to practise.
	if code, body := sw.set("practise", sw.body("consolidation", map[string]any{"learners": []int64{sw.learner}})); code != http.StatusCreated {
		t.Errorf("setting it again to practise = %d %v", code, body)
	}
}

// An exercise on two outcomes says which of them is the gap.
func TestAGapInAnExerciseIsReadByTheOutcomeOfItsQuestions(t *testing.T) {
	sw := newSetWorld(t)
	in := sw.fractions(true)
	in["questions"].([]any)[0].(map[string]any)["outcome_id"] = sw.outcomes[1]
	if code, body := sw.staff(sw.teacher2, http.MethodPost, "exercises/", in); code != http.StatusBadRequest {
		t.Errorf("a question on another topic's outcome = %d %v", code, body)
	}
	sw.try(t, sw.learner, 200)
	_, page := sw.progress(sw.learner)
	got := map[int64]string{}
	for _, rec := range list(page["recommendations"]) {
		if o, _ := rec["outcome"].(map[string]any); o != nil {
			got[num(o["id"])] = fmt.Sprint(rec["reason"])
		}
	}
	if len(got) != 1 || got[sw.explains] != "practice_gap" {
		t.Errorf("recommended = %v, want only the outcome of the question they missed", got)
	}
}
