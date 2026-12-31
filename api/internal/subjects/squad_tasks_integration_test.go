package subjects

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// taskWorld is a mathematics class's study squad of two, its teacher, and a group project written for the class.
type taskWorld struct {
	discussionWorld
	mate    int64
	project int64
}

func newTaskWorld(t *testing.T) taskWorld {
	t.Helper()
	k := taskWorld{discussionWorld: newDiscussionWorld(t)}
	offering := k.scalar(`SELECT id FROM institutions_institutionsubject WHERE institution_id = $1 AND subject_id = $2`, k.school, k.maths)
	before := k.scalar(`SELECT teacher_id FROM classes_class WHERE id = $1`, k.class)
	had := k.scalar(`SELECT COALESCE(institution_subject_id, 0) FROM classes_class WHERE id = $1`, k.class)
	k.exec(`UPDATE classes_class SET institution_subject_id = $2, teacher_id = $3 WHERE id = $1`, k.class, offering, k.teacher2)
	t.Cleanup(func() {
		_, _ = k.w.Pool.Exec(context.Background(), `UPDATE classes_class SET institution_subject_id = NULLIF($2::bigint, 0), teacher_id = $3 WHERE id = $1`, k.class, had, before)
	})
	k.mate = k.classmate(t)
	k.join(k.learner, "Amina N.")
	k.join(k.mate, "Joel K.")
	k.exec(`UPDATE study_squad_members SET role = 'Analyst' WHERE squad_id = $1 AND user_id = $2`, k.squad, k.learner)
	k.exec(`UPDATE study_squad_members SET role = 'Coordinator' WHERE squad_id = $1 AND user_id = $2`, k.squad, k.mate)
	code, draft := k.staff(k.teacher2, http.MethodPost, "", k.garden("group", false))
	if code != http.StatusCreated {
		t.Fatalf("write a project = %d %v", code, draft)
	}
	k.project = num(draft["id"])
	return k
}

func (k taskWorld) squads(who int64, method, rest string, body any) (int, map[string]any) {
	return k.w.Call(who, method, "/api/v1/class-squads/"+rest, body)
}

func (k taskWorld) give(who int64) (int, map[string]any) {
	return k.squads(who, http.MethodPost, fmt.Sprintf("%d/tasks/", k.squad), map[string]any{"activity_id": k.project})
}

func (k taskWorld) remind(who, learner int64) (int, map[string]any) {
	return k.squads(who, http.MethodPost, fmt.Sprintf("%d/tasks/%d/remind/", k.squad, k.project), map[string]any{"learner_id": learner})
}

func (k taskWorld) publish(body map[string]any) (int, map[string]any) {
	return k.staff(k.teacher2, http.MethodPut, fmt.Sprintf("%d/", k.project), body)
}

// task is the squad's one piece of group work as its teacher reads it.
func (k taskWorld) task() map[string]any {
	k.t.Helper()
	code, body := k.squads(k.teacher2, http.MethodGet, "tasks/", nil)
	tasks := list(body["tasks"])
	if code != http.StatusOK || len(tasks) != 1 {
		k.t.Fatalf("the squads' group work = %d %v", code, body)
	}
	return tasks[0]
}

func (k taskWorld) events(kind string) int64 {
	return k.scalar(`SELECT count(*) FROM study_squad_events WHERE squad_id = $1 AND kind = $2`, k.squad, kind)
}

func detailOf(body map[string]any) string { return fmt.Sprint(body["detail"]) }

// A draft project may be set aside for a squad: its learners see nothing until it is published, and then the squad
// is one of the project's teams, with the responsibilities its teacher gave (Edwin, 24 December 2026: "Project-based:
// Complete collaborative projects").
func TestASquadIsGivenAClassProject(t *testing.T) {
	k := newTaskWorld(t)
	code, body := k.squads(k.teacher2, http.MethodGet, fmt.Sprintf("%d/tasks/", k.squad), nil)
	if choices := list(body["projects"]); code != http.StatusOK || len(choices) != 1 || num(choices[0]["id"]) != k.project || num(choices[0]["group_size"]) != 3 {
		t.Fatalf("the projects a squad may be given = %d %v", code, body)
	}
	for name, who := range map[string]int64{"another school's teacher": k.outsider, "a learner": k.learner, "a teacher of another class": k.teacher} {
		if code, _ := k.give(who); code != http.StatusNotFound {
			t.Errorf("%s gives the squad work = %d, want 404", name, code)
		}
	}
	if code, body := k.give(k.teacher2); code != http.StatusOK {
		t.Fatalf("give the squad a project = %d %v", code, body)
	}
	if code, _ := k.give(k.teacher2); code != http.StatusConflict {
		t.Errorf("give it twice = %d, want 409", code)
	}
	task := k.task()
	if task["status"] != "draft" || len(list(task["parts"])) != 0 || num(task["squad_id"]) != k.squad {
		t.Errorf("work that isn't published = %v", task)
	}
	if n := k.events("task_assigned") + int64(k.w.Notes(k.learner, "squad_work")); n != 0 {
		t.Errorf("a draft reached the squad %d times", n)
	}
	// While a squad has it, the project stays group work a squad of this size can do.
	small := k.garden("group", true)
	small["project"].(map[string]any)["group_size"] = 2
	alone := k.garden("individual", true)
	if code, body := k.publish(alone); code != http.StatusBadRequest || !strings.Contains(detailOf(body), "study squad") {
		t.Errorf("turning a squad's project into individual work = %d %v", code, body)
	}
	third := k.classmate(t)
	k.join(third, "Ruth A.")
	if code, body := k.publish(small); code != http.StatusBadRequest || !strings.Contains(detailOf(body), "Fractions squad") {
		t.Errorf("publishing it for groups of two while the squad has three = %d %v", code, body)
	}
	if code, body := k.publish(k.garden("group", true)); code != http.StatusOK {
		t.Fatalf("publish = %d %v", code, body)
	}
	task = k.task()
	parts := list(task["parts"])
	if task["status"] != "in_progress" || len(parts) != 3 || parts[0]["role"] != "Coordinator" || num(parts[0]["learner_id"]) != k.mate || parts[1]["role"] != "Analyst" {
		t.Fatalf("work under way = %v", task)
	}
	if k.events("task_assigned") != 1 || k.w.Notes(k.learner, "squad_work") != 1 {
		t.Errorf("the log holds %d, the learner was told %d times", k.events("task_assigned"), k.w.Notes(k.learner, "squad_work"))
	}
	if _, view := k.projectCall(k.learner, http.MethodGet, k.project, "", nil); teamOf(view)["name"] != "Fractions squad" {
		t.Errorf("the learner's project = %v", view["team"])
	}
	// Who joins the squad later is not put in work already under way.
	late := k.classmate(t)
	k.join(late, "Sam O.")
	if parts := list(k.task()["parts"]); len(parts) != 3 {
		t.Errorf("a late joiner is in the team: %v", parts)
	}
}

func TestGroupWorkFollowsTheSquadsSettings(t *testing.T) {
	k := newTaskWorld(t)
	k.exec(`UPDATE study_squads SET allow_group_work = false WHERE id = $1`, k.squad)
	if code, _ := k.give(k.teacher2); code != http.StatusConflict {
		t.Errorf("give work to a squad with group work off = %d, want 409", code)
	}
	k.exec(`UPDATE study_squads SET allow_group_work = true WHERE id = $1`, k.squad)
	code, single := k.staff(k.teacher2, http.MethodPost, "", k.garden("individual", true))
	if code != http.StatusCreated {
		t.Fatalf("write an individual project = %d %v", code, single)
	}
	if code, _ := k.squads(k.teacher2, http.MethodPost, fmt.Sprintf("%d/tasks/", k.squad), map[string]any{"activity_id": num(single["id"])}); code != http.StatusBadRequest {
		t.Errorf("give a squad an individual project = %d, want 400", code)
	}
	if code, body := k.publish(k.garden("group", true)); code != http.StatusOK {
		t.Fatalf("publish = %d %v", code, body)
	}
	k.join(k.classmate(t), "Ruth A.")
	k.join(k.classmate(t), "Sam O.")
	if code, body := k.give(k.teacher2); code != http.StatusBadRequest || !strings.Contains(detailOf(body), "at most 3") {
		t.Errorf("give four learners a project for three = %d %v", code, body)
	}
	if n := k.scalar(`SELECT count(*) FROM study_squad_projects WHERE squad_id = $1`, k.squad); n != 0 {
		t.Errorf("a refused gift left %d rows", n)
	}
}

// Each learner's own part is asked for apart from the squad's submission, and the shared report never stands in for it.
func TestATeacherRemindsWhoeverHasNotWrittenTheirPart(t *testing.T) {
	k := newTaskWorld(t)
	if code, body := k.publish(k.garden("group", true)); code != http.StatusOK {
		t.Fatalf("publish = %d %v", code, body)
	}
	if code, body := k.give(k.teacher2); code != http.StatusOK {
		t.Fatalf("give = %d %v", code, body)
	}
	part := map[string]any{"contribution": "I measured the beds.", "self_assessment": map[string]string{}}
	if code, body := k.projectCall(k.learner, http.MethodPut, k.project, "contribution/", part); code != http.StatusOK {
		t.Fatalf("write a part = %d %v", code, body)
	}
	if code, _ := k.remind(k.teacher2, k.learner); code != http.StatusConflict {
		t.Errorf("remind somebody whose part is in = %d, want 409", code)
	}
	if code, _ := k.remind(k.teacher, k.mate); code != http.StatusNotFound {
		t.Errorf("another teacher reminds = %d, want 404", code)
	}
	if code, body := k.remind(k.teacher2, k.mate); code != http.StatusOK || k.w.Notes(k.mate, "squad_work_reminder") != 1 {
		t.Fatalf("remind = %d %v", code, body)
	}
	if code, _ := k.remind(k.teacher2, k.mate); code != http.StatusConflict || k.w.Notes(k.mate, "squad_work_reminder") != 1 {
		t.Errorf("remind twice in a day = %d", code)
	}
	parts := list(k.task()["parts"])
	if parts[0]["reminded"] != true || parts[0]["contribution"] != "" || parts[1]["contribution"] != "I measured the beds." || parts[1]["reminded"] != false {
		t.Errorf("the parts = %v", parts)
	}

	// The squad hands in its report while one part is missing.
	team := k.scalar(`SELECT team_id FROM study_squad_projects WHERE squad_id = $1`, k.squad)
	k.exec(`UPDATE project_teams SET status = 'active' WHERE id = $1`, team)
	k.exec(`INSERT INTO project_milestone_work (team_id, milestone_id, evidence, status, submitted_at)
		SELECT $1, id, 'Done', 'submitted', now() FROM project_milestones WHERE activity_id = $2`, team, k.project)
	report := map[string]any{"text": strings.Repeat("The long bed fed the most learners. ", 5)}
	if code, body := k.projectCall(k.learner, http.MethodPost, k.project, "final/submit/", report); code != http.StatusOK {
		t.Fatalf("hand in = %d %v", code, body)
	}
	task := k.task()
	if task["status"] != "submitted" || !strings.HasPrefix(fmt.Sprint(task["report"]), "The long bed") || k.events("task_submitted") != 1 {
		t.Errorf("handed in = %v, %d log lines", task, k.events("task_submitted"))
	}
	if code, _ := k.projectCall(k.learner, http.MethodPut, k.project, "contribution/", map[string]any{"contribution": "I did it all.", "self_assessment": map[string]string{}}); code != http.StatusBadRequest {
		t.Errorf("change a part that was handed in = %d, want 400", code)
	}
	if code, _ := k.projectCall(k.mate, http.MethodPut, k.project, "contribution/", map[string]any{"contribution": " ", "self_assessment": map[string]string{}}); code != http.StatusBadRequest {
		t.Errorf("hand in an empty part late = %d, want 400", code)
	}
	if code, body := k.projectCall(k.mate, http.MethodPut, k.project, "contribution/", map[string]any{"contribution": "I drew the table.", "self_assessment": map[string]string{}}); code != http.StatusOK {
		t.Errorf("write a missing part late = %d %v", code, body)
	}
	if parts := list(k.task()["parts"]); parts[0]["contribution"] != "I drew the table." {
		t.Errorf("the late part = %v", parts[0])
	}
}

// Edwin, 24 December 2026, on a squad's Progress: "include messages, not time online because they could be doing
// anything else but studying. include study squad participation."
func TestASquadsProgressCountsHowEachLearnerTookPart(t *testing.T) {
	k := newTaskWorld(t)
	if code, body := k.give(k.teacher2); code != http.StatusOK {
		t.Fatalf("give the squad a project = %d %v", code, body)
	}
	tookPart := func() map[int64]string {
		t.Helper()
		code, body := k.squads(k.teacher2, http.MethodGet, fmt.Sprintf("%d/progress/", k.squad), nil)
		if code != http.StatusOK {
			t.Fatalf("read the squad's progress = %d %v", code, body)
		}
		out := map[int64]string{}
		for _, row := range list(body["learners"]) {
			out[num(row["learner_id"])] = fmt.Sprintf("%v messages, %v of %v parts", row["messages"], row["parts_done"], row["parts_given"])
		}
		return out
	}
	// Work still being written is not yet the learners' to do.
	if got := tookPart(); got[k.learner] != "0 messages, 0 of 0 parts" || got[k.mate] != "0 messages, 0 of 0 parts" {
		t.Errorf("before anything was said or published: %v", got)
	}

	if code, body := k.publish(k.garden("group", true)); code != http.StatusOK {
		t.Fatalf("publish the project = %d %v", code, body)
	}
	say := func(who int64, extra string) {
		k.exec(`INSERT INTO study_squad_messages (squad_id, sender_user_id, sender_key, body`+strings.SplitN(extra, "=", 2)[0]+`) VALUES ($1, $2, 'x', 'Profit is sales less cost.'`+strings.SplitN(extra, "=", 2)[1]+`)`, k.squad, who)
	}
	say(k.learner, "=")
	say(k.learner, "=")
	// What a teacher took down or is holding, and what staff wrote, is nobody's part.
	say(k.learner, ", removed_at=, now()")
	say(k.learner, ", held_at=, now()")
	say(k.learner, ", from_staff=, true")
	k.exec(`UPDATE project_team_members SET contribution = 'I measured the beds.' WHERE learner_id = $1 AND team_id = (SELECT team_id FROM study_squad_projects WHERE squad_id = $2)`, k.mate, k.squad)

	got := tookPart()
	if got[k.learner] != "2 messages, 0 of 1 parts" || got[k.mate] != "0 messages, 1 of 1 parts" {
		t.Errorf("how each took part: Amina %q, Joel %q", got[k.learner], got[k.mate])
	}
}

// Audit S03: one learner in two squads that are both given the same project. They work in one team; the second squad is
// refused as a whole, by name, so the teacher settles it, and nothing is left half made.
func TestALearnerInTwoSquadsHasOneTeamOnAProject(t *testing.T) {
	k := newTaskWorld(t)
	if code, body := k.publish(k.garden("group", true)); code != http.StatusOK {
		t.Fatalf("publish = %d %v", code, body)
	}
	if code, body := k.give(k.teacher2); code != http.StatusOK {
		t.Fatalf("give the first squad the project = %d %v", code, body)
	}
	other := k.scalar(`INSERT INTO study_squads (slug, name, class_id, created_by) VALUES ('second-' || $1::bigint, 'Second squad', $1::bigint, $2) RETURNING id`, k.class, k.teacher2)
	t.Cleanup(func() { k.exec(`DELETE FROM study_squads WHERE id = $1`, other) })
	k.exec(`INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name) VALUES ($1, $2, 'u1', 'Amina N.'), ($1, $3, 'u2', 'Ruth A.')`, other, k.learner, k.classmate(t))
	code, body := k.squads(k.teacher2, http.MethodPost, fmt.Sprintf("%d/tasks/", other), map[string]any{"activity_id": k.project})
	if code != http.StatusBadRequest && code != http.StatusConflict {
		t.Errorf("the same learner in two teams = %d %v, want it refused", code, body)
	}
	if n := k.scalar(`SELECT count(*) FROM project_team_members WHERE learner_id = $1`, k.learner); n != 1 {
		t.Errorf("the learner is in %d teams", n)
	}
	if n := k.scalar(`SELECT count(*) FROM study_squad_projects WHERE squad_id = $1`, other); n != 0 {
		t.Errorf("the refused squad keeps %d projects", n)
	}
	t.Log(detailOf(body))
}
