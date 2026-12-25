package account

import (
	"context"
	"net/http"
	"strconv"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// classSquadWith makes the study squad of a new class at a new school, with the given learners enrolled in the
// class and members of the squad. It returns the squad's slug and id and the class.
func classSquadWith(t *testing.T, w *testkit.World, members ...int64) (string, int64, int64) {
	t.Helper()
	school := w.School("Squad School")
	class := w.Class(school, w.Person("teacher", "teacher", school))
	for _, m := range members {
		w.Enrol(class, m)
	}
	slug, squad := squadWith(t, w, members...)
	if _, err := w.Pool.Exec(context.Background(), `UPDATE study_squads SET class_id = $2 WHERE id = $1`, squad, class); err != nil {
		t.Fatal(err)
	}
	w.OpenSquadChat(squad)
	return slug, squad, class
}

// setPlace sets a learner's place in a class: active, withdrawn and so on.
func setPlace(t *testing.T, w *testkit.World, class, learner int64, status string) {
	t.Helper()
	if _, err := w.Pool.Exec(context.Background(), `UPDATE classes_classenrollment SET status = $3
		WHERE enrolled_class_id = $1 AND student_id = $2`, class, learner, status); err != nil {
		t.Fatal(err)
	}
}

func squadNamed(body map[string]any, slug string) map[string]any {
	list, _ := body["squads"].([]any)
	for _, s := range list {
		if sq, _ := s.(map[string]any); sq["id"] == slug {
			return sq
		}
	}
	return nil
}

// The academic workflow audit of 24 December withdrew a learner from a class: they went on reading the class's
// squad and writing in it, because the squad only asked whether they had once joined.
func TestALearnerWhoLeftTheClassIsOutOfItsSquad(t *testing.T) {
	w := accountWorld(t)
	ctx := context.Background()
	stays := w.Person("student", "", 0)
	leaves := w.Person("student", "", 0)
	slug, squad, class := classSquadWith(t, w, stays, leaves)
	messages := "/api/v1/learner/squads/" + slug + "/messages/"
	var task int64
	if err := w.Pool.QueryRow(ctx, `INSERT INTO study_squad_tasks (squad_id, ref_key, title) VALUES ($1, 't1', 'Revise') RETURNING id`,
		squad).Scan(&task); err != nil {
		t.Fatal(err)
	}
	if code, body := w.Call(leaves, http.MethodPost, messages, map[string]any{"body": "Before I left"}); code != http.StatusCreated {
		t.Fatalf("a member of the class writes in its squad: %d %v", code, body)
	}

	setPlace(t, w, class, leaves, "withdrawn")

	code, body := w.Call(leaves, http.MethodGet, "/api/v1/learner/squads/", nil)
	if code != http.StatusOK || squadNamed(body, slug) != nil {
		t.Errorf("a learner who left the class no longer reads its squad: %d %v", code, body["squads"])
	}
	if code, body := w.Call(leaves, http.MethodPost, messages, map[string]any{"body": "Still here"}); code != http.StatusForbidden {
		t.Errorf("nor writes in it: %d %v", code, body)
	}
	if code, body := w.Call(leaves, http.MethodPatch, "/api/v1/learner/squads/"+slug+"/tasks/"+strconv.FormatInt(task, 10)+"/", map[string]any{"done": true}); code != http.StatusForbidden {
		t.Errorf("nor ticks its tasks: %d %v", code, body)
	}
	var stored int
	if err := w.Pool.QueryRow(ctx, `SELECT count(*) FROM study_squad_messages WHERE squad_id = $1`, squad).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if stored != 1 {
		t.Errorf("only the message written as a member is stored: %d", stored)
	}

	code, body = w.Call(stays, http.MethodGet, "/api/v1/learner/squads/", nil)
	sq := squadNamed(body, slug)
	if code != http.StatusOK || sq == nil {
		t.Fatalf("a learner still in the class reads the squad: %d %v", code, body)
	}
	if members, _ := sq["members"].([]any); len(members) != 1 || members[0] != "m0" {
		t.Errorf("the one who left is no longer listed as a member: %v", sq["members"])
	}
	if scores, _ := sq["scores"].(map[string]any); scores["m1"] != nil {
		t.Errorf("nor on the leaderboard: %v", scores)
	}
	chat, _ := sq["chat"].([]any)
	people, _ := body["people"].(map[string]any)
	if len(chat) != 1 || people["m1"] == nil {
		t.Errorf("what they wrote as a member stays, under their name: %v %v", chat, people)
	}

	setPlace(t, w, class, leaves, "active")
	if code, body := w.Call(leaves, http.MethodGet, "/api/v1/learner/squads/", nil); code != http.StatusOK || squadNamed(body, slug) == nil {
		t.Errorf("back in the class, the learner is back in its squad: %d %v", code, body["squads"])
	}
}

// A squad that belongs to no class has nobody to look after it: its member reads it, and its chat is closed.
func TestASquadWithNoClassIsReadButNotWrittenIn(t *testing.T) {
	w := accountWorld(t)
	me := w.Person("student", "", 0)
	slug, squad := squadWith(t, w, me)
	if code, body := w.Call(me, http.MethodGet, "/api/v1/learner/squads/", nil); code != http.StatusOK || squadNamed(body, slug) == nil {
		t.Errorf("the member reads it: %d %v", code, body["squads"])
	}
	code, body := w.Call(me, http.MethodPost, "/api/v1/learner/squads/"+slug+"/messages/", map[string]any{"body": "Hello"})
	if code != http.StatusForbidden || body["code"] != "chat_closed" || body["detail"] == "" {
		t.Errorf("its chat is closed, with the reason: %d %v", code, body)
	}
	if n := squadMessages(t, w, squad); n != 0 {
		t.Errorf("nothing is stored: %d", n)
	}
}

// Until a teacher can look after a squad on a screen, the API is started with squad chat off (decision 6 of the
// academic workflow audit): a member of a class squad is told so, and nothing they send is stored.
func TestSquadChatIsClosedUntilItIsSwitchedOn(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	me := w.Person("student", "", 0)
	slug, squad, _ := classSquadWith(t, w, me)

	code, body := w.Call(me, http.MethodPost, "/api/v1/learner/squads/"+slug+"/messages/", map[string]any{"body": "Hello"})
	if code != http.StatusForbidden || body["code"] != "chat_closed" || body["detail"] == "" {
		t.Errorf("the chat is closed, with the reason: %d %v", code, body)
	}
	if n := squadMessages(t, w, squad); n != 0 {
		t.Errorf("nothing is stored: %d", n)
	}
	if code, body := w.Call(me, http.MethodGet, "/api/v1/learner/squads/", nil); code != http.StatusOK || squadNamed(body, slug) == nil {
		t.Errorf("the member still reads the squad: %d %v", code, body["squads"])
	}
	outsider := w.Person("student", "", 0)
	if code, body := w.Call(outsider, http.MethodPost, "/api/v1/learner/squads/"+slug+"/messages/", map[string]any{"body": "Hello"}); code != http.StatusForbidden || body["code"] != "forbidden" {
		t.Errorf("someone outside the squad is told only that they are not in it: %d %v", code, body)
	}
}

// squadMessages counts the messages stored in a squad.
func squadMessages(t *testing.T, w *testkit.World, squad int64) int {
	t.Helper()
	var n int
	if err := w.Pool.QueryRow(context.Background(), `SELECT count(*) FROM study_squad_messages WHERE squad_id = $1`, squad).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}
