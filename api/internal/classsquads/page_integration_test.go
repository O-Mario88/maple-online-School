package classsquads

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/reminders"
	"github.com/O-Mario88/maple-online-School/api/internal/squadweek"
)

// squadOf is the squad as one of its learners reads it.
func (r runWorld) squadOf(learner int64) map[string]any {
	r.t.Helper()
	_, body := r.w.Call(learner, http.MethodGet, "/api/v1/learner/squads/", nil)
	for _, x := range body["squads"].([]any) {
		if s := x.(map[string]any); s["id"] == r.madeSlug {
			return s
		}
	}
	r.t.Fatal("the learner reads no squad")
	return nil
}

func (r runWorld) changes(learner int64, path string, body any) (int, map[string]any) {
	return r.w.Call(learner, http.MethodPut, "/api/v1/learner/squads/"+r.madeSlug+"/"+path, body)
}

// Finding F-60: a reaction was only drawn on the screen of whoever gave it.
func TestAReactionReachesTheWholeSquad(t *testing.T) {
	r := newRoom(t)
	message := r.puts(r.joel, map[string]any{"body": "Transport is a cost too."})
	react := func(who int64, emoji string, on bool) (int, map[string]any) {
		return r.changes(who, "messages/"+message+"/reactions/", map[string]any{"emoji": emoji, "on": on})
	}
	for range 2 {
		if code, body := react(r.amina, "👍", true); code != http.StatusOK || fmt.Sprint(body["reactions"]) != "map[👍:1]" {
			t.Fatalf("react = %d %v", code, body)
		}
	}
	if m := r.readRoom(r.joel)[message]; fmt.Sprint(m["reactions"], m["reacted"]) != "map[👍:1] []" {
		t.Errorf("Joel reads %v by %v", m["reactions"], m["reacted"])
	}
	if m := r.readRoom(r.amina)[message]; fmt.Sprint(m["reacted"]) != "[👍]" {
		t.Errorf("Amina's own = %v", m["reacted"])
	}
	if code, _ := react(r.amina, "💩", true); code != http.StatusBadRequest {
		t.Errorf("a reaction the page does not offer = %d", code)
	}
	if code, _ := react(r.outsider, "👍", true); code != http.StatusForbidden {
		t.Errorf("somebody outside the squad = %d", code)
	}
	if _, body := react(r.amina, "👍", false); fmt.Sprint(body["reactions"], body["reacted"]) != "map[] []" {
		t.Errorf("taken back = %v", body)
	}
}

// Finding F-62: the page's switches changed nothing.
func TestALearnersNoticesFollowTheirSwitches(t *testing.T) {
	r := newRoom(t)
	if got := fmt.Sprint(r.squadOf(r.amina)["notices"]); got != "map[chat:true goal:false sessions:true]" {
		t.Errorf("the switches begin as %v", got)
	}
	r.puts(r.joel, map[string]any{"body": "First"})
	r.puts(r.joel, map[string]any{"body": "Second"})
	if n, own := r.w.Notes(r.amina, "squad_chat"), r.w.Notes(r.joel, "squad_chat"); n != 1 || own != 0 {
		t.Errorf("two messages told Amina %d times and their writer %d times", n, own)
	}
	r.exec(`UPDATE inbox_notifications SET read_at = now() WHERE user_id = $1`, r.amina)
	if code, body := r.changes(r.amina, "notices/", map[string]any{"chat": false, "sessions": false}); code != http.StatusOK || body["chat"] != false || body["goal"] != false {
		t.Fatalf("switch off = %d %v", code, body)
	}
	r.puts(r.joel, map[string]any{"body": "Third"})
	if n := r.w.Notes(r.amina, "squad_chat"); n != 1 {
		t.Errorf("with the switch off Amina was told %d times", n)
	}

	planned := r.plan(r.session(time.Now().Add(48*time.Hour), ""))
	item := fmt.Sprintf("squad:%v", planned["id"])
	r.after(`DELETE FROM learner_reminders WHERE item = $1`, item)
	if code, body := r.w.Call(r.amina, http.MethodPost, "/api/v1/reminders/", map[string]any{"item": item}); code != http.StatusCreated {
		t.Fatalf("remind me = %d %v", code, body)
	}
	if got := r.squadOf(r.amina)["notices"].(map[string]any)["sessions"]; got != true {
		t.Error("asking for a reminder left the squad's reminders off")
	}
	r.changes(r.amina, "notices/", map[string]any{"sessions": false})
	r.exec(`UPDATE learner_reminders SET send_at = now() - interval '1 minute' WHERE item = $1`, item)
	if _, err := reminders.NewPostgresStore(r.w.Pool).Deliver(context.Background(), time.Now()); err != nil {
		t.Fatal(err)
	}
	if n := r.w.Notes(r.amina, "reminder"); n != 0 {
		t.Errorf("with the switch off Amina was reminded %d times", n)
	}
}

// Audit 7A.1: "Open the exact task". Group work the teacher gave was nowhere on the learner's squad page.
func TestGroupWorkIsListedForThoseWhoHaveAPartInIt(t *testing.T) {
	r := newRoom(t)
	project, _ := r.check("Market stall", "independent", "open")
	r.exec(`UPDATE learning_activities SET kind = 'project' WHERE id = $1`, project)
	team := r.row(`INSERT INTO project_teams (activity_id, status) VALUES ($1, 'active') RETURNING id`, project)
	attempt := r.row(`INSERT INTO activity_attempts (activity_id, learner_id) VALUES ($1, $2) RETURNING id`, project, r.amina)
	r.exec(`INSERT INTO project_team_members (team_id, learner_id, attempt_id) VALUES ($1, $2, $3)`, team, r.amina, attempt)
	r.exec(`INSERT INTO study_squad_projects (squad_id, activity_id, team_id) VALUES ($1, $2, $3)`, r.made, project, team)

	tasks := r.squadOf(r.amina)["tasks"].([]any)
	if len(tasks) != 1 || tasks[0].(map[string]any)["title"] != "Market stall" || tasks[0].(map[string]any)["link"] != fmt.Sprintf("/learn/subjects/class-%d?tab=projects&project=%d", r.class, project) {
		t.Errorf("Amina's tasks = %v", tasks)
	}
	if tasks := r.squadOf(r.joel)["tasks"].([]any); len(tasks) != 0 {
		t.Errorf("Joel has no part in it and reads %v", tasks)
	}
}

// Finding F-62: "Goal, streak, week and month scores are seeded numbers: nothing computes them."
func TestASquadsWeekIsWorkedOutFromItsLearnersPractice(t *testing.T) {
	r := newRoom(t)
	exercise := r.row(`INSERT INTO exercises (title, curriculum_version_id, class_level_id, subject_id, topic_id, difficulty, origin, status, published_at)
		SELECT 'Profit practice', (SELECT min(id) FROM curriculum_curriculumversion), t.class_level_id, t.subject_id, t.id, 'standard', 'maple', 'published', now()
		  FROM curriculum_topic t WHERE t.id = $1 RETURNING id`, r.topic)
	r.after(`DELETE FROM exercises WHERE id = $1`, exercise)
	try := func(who int64, results string) {
		r.exec(`INSERT INTO exercise_attempts (exercise_id, learner_id, answers, results, score, max_score, checked) VALUES ($1, $2, '{}', $3, 1, 3, true)`, exercise, who, results)
	}
	try(r.amina, `{"1": {"correct": true}, "2": {"correct": false}, "3": {"correct": null}}`)
	try(r.amina, `{"1": {"correct": true}, "2": {"correct": true}}`)
	try(r.joel, `{"1": {"correct": true}}`)

	s := r.squadOf(r.amina)
	goal, streak := s["goal"].(map[string]any), s["streak"].(map[string]any)
	members := len(s["members"].([]any))
	if goal["done"] != 3.0 || goal["mine"] != 2.0 || goal["target"] != float64(10*members) || goal["label"] != fmt.Sprintf("Solve %d practice questions together", 10*members) {
		t.Errorf("the week's goal = %v", goal)
	}
	if left, _ := goal["daysLeft"].(float64); left < 1 || left > 7 {
		t.Errorf("days left = %v", goal["daysLeft"])
	}
	if streak["days"] != 1.0 || len(streak["week"].([]any)) != 7 {
		t.Errorf("the streak = %v", streak)
	}
	// The board ranks the squad's learners by the questions they got right (Edwin, 25 Dec 2026).
	amina, joel := fmt.Sprintf("u%d", r.amina), fmt.Sprintf("u%d", r.joel)
	scores := s["scores"].(map[string]any)
	if len(scores) != members || fmt.Sprint(scores[amina]) != "map[month:2 week:2]" || fmt.Sprint(scores[joel]) != "map[month:1 week:1]" {
		t.Errorf("Amina is sent the scores %v of %d learners", scores, members)
	}
	if off := s["offBoard"].([]any); len(off) != 0 {
		t.Errorf("off the board: %v", off)
	}
	// A learner who switched the board off is a member still, and their count is not sent to the others.
	r.exec(`INSERT INTO learner_settings (account_id, squad_leaderboard) VALUES ($1, false) ON CONFLICT (account_id) DO UPDATE SET squad_leaderboard = false`, r.joel)
	s = r.squadOf(r.amina)
	if scores := s["scores"].(map[string]any); scores[joel] != nil || len(scores) != members-1 {
		t.Errorf("Joel asked to be left off the board: %v", scores)
	}
	if off := s["offBoard"].([]any); len(off) != 1 || off[0] != joel {
		t.Errorf("off the board: %v", off)
	}
	if own := r.squadOf(r.joel)["scores"].(map[string]any)[joel]; fmt.Sprint(own) != "map[month:1 week:1]" {
		t.Errorf("Joel still sees their own count: %v", own)
	}
	if a := s["activity"].(map[string]any); a["questions"] != 3.0 {
		t.Errorf("the week's activity = %v", a)
	}

	// On Sunday evening those who asked are told, once.
	r.changes(r.amina, "notices/", map[string]any{"goal": true})
	now := time.Now().In(schoolday.Zone)
	sunday := time.Date(now.Year(), now.Month(), now.Day()+(7-int(now.Weekday()))%7, 18, 5, 0, 0, schoolday.Zone)
	before := r.w.Notes(r.amina, "study")
	for _, at := range []time.Time{sunday.Add(-time.Hour), sunday, sunday.Add(time.Minute)} {
		if _, err := squadweek.Tell(context.Background(), r.w.Pool, at); err != nil {
			t.Fatal(err)
		}
	}
	if n := r.w.Notes(r.amina, "study") - before; n != 1 {
		t.Errorf("Amina was told of the week %d times", n)
	}
}
