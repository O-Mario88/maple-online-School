package classsquads

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

// runWorld is a making world with one squad made by the class's teacher, as they fill the form in.
type runWorld struct {
	makingWorld
	made     int64
	madeSlug string
}

func newRunWorld(t *testing.T) runWorld {
	t.Helper()
	r := runWorld{makingWorld: newMakingWorld(t)}
	code, squad := r.make(r.teacher, r.wanted("Business Arithmetic", r.amina, r.joel))
	if code != http.StatusCreated {
		t.Fatalf("the teacher makes a squad = %d %v", code, squad)
	}
	r.made, r.madeSlug = int64(squad["id"].(float64)), squad["slug"].(string)
	return r
}

func (r runWorld) at(parts ...any) string {
	return fmt.Sprintf("/api/v1/class-squads/%d/", r.made) + fmt.Sprint(parts...)
}

func (r runWorld) post(who int64, body any, parts ...any) (int, map[string]any) {
	return r.w.Call(who, http.MethodPost, r.at(parts...), body)
}

func (r runWorld) says(learner int64, text string) (int, map[string]any) {
	return r.w.Call(learner, http.MethodPost, "/api/v1/learner/squads/"+r.madeSlug+"/messages/", map[string]any{"body": text})
}

func (r runWorld) read(who int64) map[string]any {
	r.t.Helper()
	code, body := r.w.Call(who, http.MethodGet, r.at(), nil)
	if code != http.StatusOK {
		r.t.Fatalf("read the squad = %d %v", code, body)
	}
	return body
}

// openChat does what the set-up asks and opens the chat.
func (r runWorld) openChat() {
	r.t.Helper()
	if code, body := r.post(r.teacher, nil, "moderate/"); code != http.StatusOK {
		r.t.Fatalf("the teacher takes the moderator's place = %d %v", code, body)
	}
	if code, body := r.post(r.teacher, map[string]any{"chat": "open"}, "chat/"); code != http.StatusOK {
		r.t.Fatalf("the teacher opens the chat = %d %v", code, body)
	}
}

func (r runWorld) events(kind string) (int, string) {
	r.t.Helper()
	var n int
	var reason string
	if err := r.w.Pool.QueryRow(context.Background(), `SELECT count(*)::int, COALESCE(max(reason), '') FROM study_squad_events WHERE squad_id = $1 AND kind = $2`,
		r.made, kind).Scan(&n, &reason); err != nil {
		r.t.Fatal(err)
	}
	return n, reason
}

func (r runWorld) exec(sql string, args ...any) {
	r.t.Helper()
	if _, err := r.w.Pool.Exec(context.Background(), sql, args...); err != nil {
		r.t.Fatal(err)
	}
}

// Edwin, 24 December 2026: "Squad chat should remain closed by default until the teacher completes the required setup."
func TestASquadsChatOpensOnlyOnceItsSetupIsDone(t *testing.T) {
	r := newRunWorld(t)
	squad := r.read(r.teacher)
	setup, _ := squad["setup"].(map[string]any)
	if squad["chat"] != "closed" || setup["class_active"] != true || setup["learners_verified"] != true || setup["rules_set"] != true ||
		setup["reporting"] != true || setup["server_moderation"] != true || setup["permissions"] != true || setup["moderator"] != "" {
		t.Fatalf("a new squad = chat %v setup %v, want closed with only the moderator missing", squad["chat"], setup)
	}
	if code, body := r.says(r.amina, "Hello"); code != http.StatusForbidden || body["code"] != "chat_closed" {
		t.Errorf("a learner writes before the chat opens = %d %v, want 403", code, body)
	}
	if code, body := r.post(r.teacher, map[string]any{"chat": "open"}, "chat/"); code != http.StatusConflict || !strings.Contains(said(body), "moderator") {
		t.Errorf("opening without a moderator = %d %v, want 409 naming what is missing", code, body)
	}

	r.openChat()
	if code, body := r.says(r.amina, "Transport counts as a cost too"); code != http.StatusCreated {
		t.Errorf("a member writes in an open chat = %d %v", code, body)
	}

	// Pausing needs a reason, which stays with the moderators; the squad still reads.
	if code, _ := r.post(r.teacher, map[string]any{"chat": "paused"}, "chat/"); code != http.StatusBadRequest {
		t.Errorf("pausing without a reason = %d, want 400", code)
	}
	if code, body := r.post(r.head, map[string]any{"chat": "paused", "reason": "Two learners are arguing."}, "chat/"); code != http.StatusOK {
		t.Fatalf("the headteacher pauses = %d %v", code, body)
	}
	if code, body := r.says(r.joel, "Hello"); code != http.StatusForbidden || !strings.Contains(said(body), "paused") {
		t.Errorf("a learner writes in a paused chat = %d %v, want 403 saying so", code, body)
	}
	if n, reason := r.events("chat_paused"); n != 1 || reason != "Two learners are arguing." {
		t.Errorf("the squad's log holds %d pauses (%q)", n, reason)
	}
	if n, detail := r.logged(t, "Paused a study squad's chat"); n != 1 || strings.Contains(detail, "arguing") {
		t.Errorf("the school's log holds %d entries (%q), want one without the reason", n, detail)
	}
	if code, _ := r.post(r.head, map[string]any{"chat": "open"}, "chat/"); code != http.StatusNotFound {
		t.Errorf("the headteacher opens a chat = %d, want 404: the teacher does", code)
	}

	// The people who look after the squad read its log, with the reason; a learner is sent none of it.
	if _, err := r.w.Pool.Exec(context.Background(), `UPDATE accounts_user SET photo_key = 'people/kato.jpg' WHERE id = $1`, r.head); err != nil {
		t.Fatal(err)
	}
	_, log := r.w.Call(r.teacher, http.MethodGet, "/api/v1/class-squads/log/", nil)
	events, _ := log["events"].([]any)
	if len(events) == 0 || events[0].(map[string]any)["kind"] != "chat_paused" || events[0].(map[string]any)["reason"] != "Two learners are arguing." ||
		events[0].(map[string]any)["photo"] != "/api/v1/site/assets/people/kato.jpg" || events[0].(map[string]any)["class_id"] != float64(r.class) ||
		events[0].(map[string]any)["from_chat"] != "open" || events[0].(map[string]any)["squad"] != "Business Arithmetic" {
		t.Errorf("the log = %v, want the pause first", events)
	}
	if _, log := r.w.Call(r.amina, http.MethodGet, "/api/v1/class-squads/log/", nil); len(log["events"].([]any)) != 0 {
		t.Errorf("a learner reads the log: %v", log)
	}
}

func TestTheChatNeedsAnActiveClassAndItsOwnModerator(t *testing.T) {
	r := newRunWorld(t)
	r.openChat()
	refused := func(what string) {
		t.Helper()
		if code, body := r.says(r.amina, "Hello"); code != http.StatusForbidden || body["code"] != "chat_closed" {
			t.Errorf("%s: a learner writes = %d %v, want 403", what, code, body)
		}
	}
	r.exec(`UPDATE classes_class SET ends_on = current_date - 2 WHERE id = $1`, r.class)
	refused("the class has ended")
	r.exec(`UPDATE classes_class SET ends_on = NULL WHERE id = $1`, r.class)
	r.exec(`UPDATE study_squads SET starts_on = NULL, ends_on = current_date - 2 WHERE id = $1`, r.made)
	refused("the squad's last day has passed")
	r.exec(`UPDATE study_squads SET ends_on = NULL WHERE id = $1`, r.made)

	// Another teacher takes the class: the first no longer looks after its squads, so nobody moderates the chat.
	next := r.w.Person("teacher", "subject_teacher", r.school)
	r.exec(`UPDATE classes_class SET teacher_id = $2 WHERE id = $1`, r.class, next)
	refused("the moderator has left the class")
	if setup := r.read(next)["setup"].(map[string]any); setup["moderator"] != "" {
		t.Errorf("the setup names %v, want no moderator", setup["moderator"])
	}
	r.exec(`UPDATE classes_class SET teacher_id = $2 WHERE id = $1`, r.class, r.teacher)
	if code, body := r.says(r.amina, "Hello"); code != http.StatusCreated {
		t.Errorf("with everything in place = %d %v, want 201", code, body)
	}
}

func TestATeacherRunsTheMembersOfASquad(t *testing.T) {
	r := newRunWorld(t)
	r.openChat()

	if code, body := r.post(r.teacher, map[string]any{"role": "Analyst"}, "members/", r.joel, "/role/"); code != http.StatusOK {
		t.Errorf("giving a role = %d %v", code, body)
	}
	told := r.w.Notes(r.joel, "study")
	r.post(r.teacher, map[string]any{"role": "Analyst"}, "members/", r.joel, "/role/")
	r.post(r.teacher, map[string]any{"role": "Coordinator"}, "members/", r.joel, "/role/")
	if n := r.w.Notes(r.joel, "study") - told; n != 1 {
		t.Errorf("the same role again and then a new one told the learner %d times, want once", n)
	}
	_, seen := r.w.Call(r.joel, http.MethodGet, "/api/v1/learner/squads/", nil)
	if !strings.Contains(fmt.Sprint(seen), "Coordinator") {
		t.Errorf("no page of the learner's shows their role: %v", seen)
	}
	if code, _ := r.post(r.teacher, map[string]any{"role": "Boss"}, "members/", r.joel, "/role/"); code != http.StatusBadRequest {
		t.Errorf("a role nobody has = %d, want 400", code)
	}
	if code, _ := r.post(r.teacher, map[string]any{"role": "Analyst"}, "members/", r.ruth, "/role/"); code != http.StatusNotFound {
		t.Errorf("a role for a learner outside the squad = %d, want 404", code)
	}

	if code, body := r.post(r.teacher, map[string]any{"days": 3}, "members/", r.joel, "/mute/"); code != http.StatusOK {
		t.Fatalf("muting = %d %v", code, body)
	}
	if code, body := r.says(r.joel, "Hello"); code != http.StatusForbidden || !strings.Contains(said(body), "until") {
		t.Errorf("a muted learner writes = %d %v, want 403 saying until when", code, body)
	}
	if code, _ := r.says(r.amina, "Hello"); code != http.StatusCreated {
		t.Errorf("the others still write = %d", code)
	}
	joel := byID(r.read(r.teacher)["members"], "learner_id", r.joel)
	// Three whole days after today, so a day's mute given in the evening is still a day.
	last := time.Now().In(eastAfrica).AddDate(0, 0, 3).Format(time.DateOnly)
	if joel["role"] != "Coordinator" || joel["muted_until"] != last {
		t.Errorf("the member = %v, want the Coordinator muted until %s", joel, last)
	}
	if code, _ := r.post(r.teacher, map[string]any{"days": 2}, "members/", r.joel, "/mute/"); code != http.StatusBadRequest {
		t.Errorf("muting for two days = %d, want 400", code)
	}
	if code, _ := r.post(r.teacher, map[string]any{"days": 0}, "members/", r.joel, "/mute/"); code != http.StatusOK {
		t.Errorf("letting them write again = %d", code)
	}
	if code, _ := r.says(r.joel, "Hello"); code != http.StatusCreated {
		t.Errorf("and they write = %d", code)
	}
	// A mute that has run out stops nobody.
	r.exec(`UPDATE study_squad_members SET muted_until = current_date - 2 WHERE squad_id = $1 AND user_id = $2`, r.made, r.joel)
	if code, _ := r.says(r.joel, "Hello"); code != http.StatusCreated {
		t.Errorf("after the mute = %d", code)
	}
}

// Edwin's mockups of 24 December 2026 put one learner in several squads of a class.
func TestALearnerIsInSeveralSquadsAndMovesBetweenThem(t *testing.T) {
	r := newRunWorld(t)
	code, second := r.make(r.teacher, r.wanted("Algebra Lab", r.joel, r.ruth))
	if code != http.StatusCreated {
		t.Fatalf("a learner in a second squad = %d %v, want 201", code, second)
	}
	other := int64(second["id"].(float64))
	if code, body := r.post(r.teacher, map[string]any{"to": other}, "members/", r.amina, "/move/"); code != http.StatusOK {
		t.Fatalf("moving a learner = %d %v", code, body)
	}
	if gone := byID(r.read(r.teacher)["members"], "learner_id", r.amina); gone["removed"] == nil {
		t.Errorf("the learner is still in the first squad: %v", gone)
	}
	_, there := r.w.Call(r.teacher, http.MethodGet, fmt.Sprintf("/api/v1/class-squads/%d/", other), nil)
	if byID(there["members"], "learner_id", r.amina) == nil {
		t.Errorf("the learner is not in the second: %v", there["members"])
	}
	// Adding them again puts them back.
	if code, body := r.post(r.teacher, map[string]any{"learner_ids": []int64{r.amina}}, "members/"); code != http.StatusOK || byID(body["members"], "learner_id", r.amina)["removed"] != nil {
		t.Errorf("adding a learner who was taken out = %d %v", code, body)
	}
	if n, _ := r.events("member_added"); n != 1 {
		t.Errorf("the log holds %d members added, want 1", n)
	}
	elsewhere := newRunWorld(t)
	if code, _ := r.post(r.teacher, map[string]any{"to": elsewhere.made}, "members/", r.amina, "/move/"); code != http.StatusBadRequest {
		t.Errorf("moving a learner to another class's squad = %d, want 400", code)
	}

	// A move to a squad that is full moves nobody.
	r.exec(`UPDATE study_squads SET max_members = 3 WHERE id = $1`, other)
	r.exec(`UPDATE study_squad_members SET removed_at = NULL WHERE squad_id = $1`, other)
	extra := r.w.Person("student", "student", r.school)
	r.w.Enrol(r.class, extra)
	if code, _ := r.post(r.teacher, map[string]any{"learner_ids": []int64{extra}}, "members/"); code != http.StatusOK {
		t.Fatal("add a fourth learner")
	}
	if code, body := r.post(r.teacher, map[string]any{"to": other}, "members/", extra, "/move/"); code != http.StatusConflict {
		t.Errorf("moving to a full squad = %d %v, want 409", code, body)
	}
	if still := byID(r.read(r.teacher)["members"], "learner_id", extra); still["removed"] != nil {
		t.Error("the learner was taken out of the first squad although the second is full")
	}
}

func (r runWorld) settings() map[string]any {
	return map[string]any{"name": "Market Maths", "description": "", "objective": "Compare two offers.", "max_members": 6,
		"starts_on": "2026-12-14", "ends_on": "2099-01-29", "co_moderator_id": nil, "rules": "Be kind.",
		"allow_files": true, "allow_video": false, "allow_group_work": true}
}

func TestASquadHoldsNoMoreThanItsMaximum(t *testing.T) {
	r := newRunWorld(t)
	set := r.settings()
	set["max_members"] = 2
	if code, body := r.w.Call(r.teacher, http.MethodPut, r.at("settings/"), set); code != http.StatusOK {
		t.Fatalf("saving the settings = %d %v", code, body)
	}
	if code, body := r.post(r.teacher, map[string]any{"learner_ids": []int64{r.ruth}}, "members/"); code != http.StatusConflict || !strings.Contains(said(body), "2 learners") {
		t.Errorf("one learner too many = %d %v, want 409", code, body)
	}
	// Nor by putting back one who was taken out, once another has their place.
	if code, _ := r.post(r.teacher, map[string]any{"reason": "In another squad."}, "members/", r.joel, "/remove/"); code != http.StatusOK {
		t.Fatalf("taking a learner out = %d", code)
	}
	if code, body := r.post(r.teacher, map[string]any{"learner_ids": []int64{r.ruth}}, "members/"); code != http.StatusOK {
		t.Fatalf("their place is taken = %d %v", code, body)
	}
	if code, body := r.post(r.teacher, nil, "members/", r.joel, "/restore/"); code != http.StatusConflict || !strings.Contains(said(body), "2 learners") {
		t.Errorf("putting a learner back in a full squad = %d %v, want 409", code, body)
	}
}

func TestSettingsAreTheTeachersAndAreChecked(t *testing.T) {
	r := newRunWorld(t)
	colleague := r.w.Person("teacher", "subject_teacher", r.school)
	stranger := r.w.Person("teacher", "", 0)
	put := func(who int64, change map[string]any) (int, map[string]any) {
		set := r.settings()
		for k, v := range change {
			set[k] = v
		}
		return r.w.Call(who, http.MethodPut, r.at("settings/"), set)
	}
	for name, change := range map[string]map[string]any{
		"no name":                     {"name": " "},
		"no objective":                {"objective": ""},
		"no rules":                    {"rules": " "},
		"too few places":              {"max_members": 1},
		"too many places":             {"max_members": 13},
		"an end before the start":     {"ends_on": "2026-12-01"},
		"no start":                    {"starts_on": ""},
		"a co-moderator from outside": {"co_moderator_id": stranger},
		"contact details in a name":   {"name": "Call 0772 123 456"},
	} {
		if code, body := put(r.teacher, change); code != http.StatusBadRequest || said(body) == "" {
			t.Errorf("%s = %d %v, want 400 with the reason", name, code, body)
		}
	}
	for name, who := range map[string]int64{"the headteacher": r.head, "a learner": r.amina, "a colleague": colleague} {
		if code, _ := put(who, nil); code != http.StatusNotFound {
			t.Errorf("%s changes the settings = %d, want 404", name, code)
		}
	}

	code, saved := put(r.teacher, map[string]any{"co_moderator_id": colleague})
	set, _ := saved["settings"].(map[string]any)
	if code != http.StatusOK || saved["name"] != "Market Maths" || set["objective"] != "Compare two offers." || set["ends_on"] != "2099-01-29" ||
		set["co_moderator_id"] != float64(colleague) || set["allow_files"] != true || set["max_members"] != float64(6) {
		t.Fatalf("the settings = %d %v", code, saved)
	}
	if n, _ := r.events("settings_changed"); n != 1 {
		t.Errorf("the log holds %d changes, want 1", n)
	}
	// The co-moderator helps moderate: they read the squad and pause it, and do not run it.
	r.openChat()
	if code, body := r.post(colleague, map[string]any{"chat": "paused", "reason": "Off the topic."}, "chat/"); code != http.StatusOK {
		t.Errorf("the co-moderator pauses the chat = %d %v", code, body)
	}
	if code, _ := r.post(colleague, map[string]any{"chat": "open"}, "chat/"); code != http.StatusNotFound {
		t.Errorf("and opens it = %d, want 404: the teacher opens a chat", code)
	}
	if code, _ := r.post(colleague, map[string]any{"reason": "Done."}, "end/"); code != http.StatusNotFound {
		t.Errorf("and ends the squad = %d, want 404", code)
	}
	r.exec(`UPDATE institutions_institutionmembership SET status = 'inactive' WHERE user_id = $1`, colleague)
	if code, _ := r.w.Call(colleague, http.MethodGet, r.at(), nil); code != http.StatusNotFound {
		t.Errorf("a co-moderator who left the school reads the squad = %d, want 404", code)
	}
}

func TestASquadThatEndsIsKeptAndNoLongerSeen(t *testing.T) {
	r := newRunWorld(t)
	r.openChat()
	if code, _ := r.post(r.teacher, map[string]any{"reason": " "}, "end/"); code != http.StatusBadRequest {
		t.Errorf("ending without a reason = %d, want 400", code)
	}
	if code, body := r.post(r.teacher, map[string]any{"reason": "The term is over."}, "end/"); code != http.StatusOK {
		t.Fatalf("ending = %d %v", code, body)
	}
	_, mine := r.w.Call(r.amina, http.MethodGet, "/api/v1/learner/squads/", nil)
	for _, key := range []string{"squads", "discover"} {
		for _, one := range mine[key].([]any) {
			if one.(map[string]any)["id"] == r.madeSlug {
				t.Errorf("the learner's %s still hold the ended squad", key)
			}
		}
	}
	if code, _ := r.says(r.amina, "Hello"); code != http.StatusForbidden {
		t.Errorf("writing in it = %d, want 403", code)
	}
	_, list := r.w.Call(r.teacher, http.MethodGet, "/api/v1/class-squads/", nil)
	if byID(list["squads"], "id", r.made) != nil {
		t.Error("the teacher's list still holds the ended squad")
	}
	if n, reason := r.events("squad_ended"); n != 1 || reason != "The term is over." {
		t.Errorf("the log holds %d ends (%q)", n, reason)
	}
	_, log := r.w.Call(r.teacher, http.MethodGet, "/api/v1/class-squads/log/", nil)
	if first := log["events"].([]any)[0].(map[string]any); first["kind"] != "squad_ended" || first["squad_ended"] != true {
		t.Errorf("the log's latest = %v, want the end of the squad", first)
	}
	if code, _ := r.post(r.teacher, map[string]any{"chat": "open"}, "chat/"); code != http.StatusNotFound {
		t.Errorf("opening an ended squad's chat = %d, want 404", code)
	}
	if code, body := r.make(r.teacher, r.wanted("Business Arithmetic", r.amina, r.joel)); code != http.StatusCreated {
		t.Errorf("a new squad with the ended one's name = %d %v", code, body)
	}
}

func TestANewSquadHasAPurposeFromTheClasssCurriculum(t *testing.T) {
	r := newRunWorld(t)
	var elsewhere int64
	if err := r.w.Pool.QueryRow(context.Background(), `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id)
		SELECT 'Elsewhere', 1, t.class_level_id, s.id FROM curriculum_topic t JOIN curriculum_subject s ON s.id <> t.subject_id
		 WHERE t.id = $1 ORDER BY s.id LIMIT 1 RETURNING id`, r.topic).Scan(&elsewhere); err != nil {
		t.Fatalf("a topic of another subject: %v", err)
	}
	t.Cleanup(func() {
		_, _ = r.w.Pool.Exec(context.Background(), `DELETE FROM curriculum_topic WHERE id = $1`, elsewhere)
	})
	for name, change := range map[string]map[string]any{
		"no topic":                   {"topic_id": 0},
		"another subject's topic":    {"topic_id": elsewhere},
		"no outcome":                 {"outcome_ids": []int64{}},
		"an outcome of no topic":     {"outcome_ids": []int64{r.outcomes[0], 987654321}},
		"no objective":               {"objective": ""},
		"one learner":                {"learner_ids": []int64{r.amina}},
		"more learners than allowed": {"max_members": 2, "learner_ids": []int64{r.amina, r.joel, r.ruth}},
	} {
		body := r.wanted("Another squad", r.amina, r.joel)
		for k, v := range change {
			body[k] = v
		}
		if code, refused := r.make(r.teacher, body); code != http.StatusBadRequest || said(refused) == "" {
			t.Errorf("%s = %d %v, want 400 with the reason", name, code, refused)
		}
	}
	if code, body := r.make(r.teacher, r.wanted("business arithmetic", r.amina, r.joel)); code != http.StatusConflict {
		t.Errorf("a name the class already has = %d %v, want 409", code, body)
	}
	squad := r.read(r.teacher)
	topic, _ := squad["topic"].(map[string]any)
	outcomes, _ := squad["outcomes"].([]any)
	if topic["name"] != "Profit and loss" || len(outcomes) != 2 || outcomes[0] != "Work out a profit" {
		t.Errorf("the squad studies %v towards %v", topic, outcomes)
	}

	// What a squad is made from: the class's learners and topics, its colleagues, and the rules it used last.
	code, roster := r.w.Call(r.teacher, http.MethodGet, fmt.Sprintf("/api/v1/class-squads/roster/?class=%d", r.class), nil)
	if code != http.StatusOK || byID(roster["topics"], "id", r.topic) == nil || byID(roster["learners"], "learner_id", r.ruth) == nil ||
		byID(roster["learners"], "learner_id", r.outsider) != nil || byID(roster["co_moderators"], "id", r.head) == nil ||
		byID(roster["co_moderators"], "id", r.teacher) != nil || roster["rules"] != "Be kind." {
		t.Errorf("the roster = %d %v", code, roster)
	}
	if code, _ := r.w.Call(r.head, http.MethodGet, fmt.Sprintf("/api/v1/class-squads/roster/?class=%d", r.class), nil); code != http.StatusNotFound {
		t.Errorf("the headteacher reads the roster = %d, want 404", code)
	}
}

// Grouping a class makes every squad, or none.
func TestGroupingAClassMakesEverySquadOrNone(t *testing.T) {
	r := newRunWorld(t)
	groups := func(names ...string) map[string]any {
		out := []map[string]any{}
		for i, n := range names {
			out = append(out, map[string]any{"name": n, "topic_id": r.topic, "learner_ids": [][]int64{{r.amina, r.joel}, {r.ruth, r.joel}}[i%2]})
		}
		return map[string]any{"class_id": r.class, "max_members": 4, "groups": out}
	}
	const path = "/api/v1/class-squads/groups/"
	if code, body := r.w.Call(r.teacher, http.MethodPost, path, groups("One", "one")); code != http.StatusConflict {
		t.Errorf("two groups of one name = %d %v, want 409", code, body)
	}
	if code, _ := r.w.Call(r.head, http.MethodPost, path, groups("One", "Two")); code != http.StatusNotFound {
		t.Errorf("the headteacher groups the class = %d, want 404", code)
	}
	code, body := r.w.Call(r.teacher, http.MethodPost, path, groups("One", "Two"))
	if made, _ := body["squad_ids"].([]any); code != http.StatusCreated || len(made) != 2 {
		t.Fatalf("two groups = %d %v, want both made", code, body)
	}
	var n, outcomes int
	if err := r.w.Pool.QueryRow(context.Background(), `SELECT count(DISTINCT s.id)::int, count(o.competency_id)::int FROM study_squads s
		LEFT JOIN study_squad_outcomes o ON o.squad_id = s.id WHERE s.class_id = $1 AND lower(s.name) = 'one'`, r.class).Scan(&n, &outcomes); err != nil {
		t.Fatal(err)
	}
	if n != 1 || outcomes != 2 {
		t.Errorf("squads called One = %d with %d outcomes, want only the last request's with the topic's two", n, outcomes)
	}
}
