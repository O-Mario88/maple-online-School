package account

import (
	"context"
	"net/http"
	"testing"
)

// These squads have a stored goal, as the sample squads do: a squad its teacher made has no board of classmates.
func TestASquadMateWhoSwitchedOffTheLeaderboardIsLeftOffIt(t *testing.T) {
	w := accountWorld(t)
	ctx := context.Background()
	me := w.Person("student", "", 0)
	shy := w.Person("student", "", 0)
	open := w.Person("student", "", 0)
	var squad int64
	if err := w.Pool.QueryRow(ctx, `INSERT INTO study_squads (slug, name, goal_target) VALUES ('test-board-' || $1::bigint, 'Test squad', 100) RETURNING id`, me).Scan(&squad); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = w.Pool.Exec(context.Background(), `DELETE FROM study_squads WHERE id = $1`, squad) })
	for i, m := range []int64{me, shy, open} {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name, week_score, month_score)
			VALUES ($1, $2, 'm' || $3::int, 'Member', 10, 40)`, squad, m, i); err != nil {
			t.Fatal(err)
		}
	}
	for _, m := range []int64{me, shy} {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO learner_settings (account_id, squad_leaderboard) VALUES ($1, false)`, m); err != nil {
			t.Fatal(err)
		}
	}

	code, body := w.Call(me, http.MethodGet, "/api/v1/learner/squads/", nil)
	if code != http.StatusOK {
		t.Fatalf("squads: %d %v", code, body)
	}
	sq := body["squads"].([]any)[0].(map[string]any)
	scores := sq["scores"].(map[string]any)
	if _, ok := scores["m1"]; ok {
		t.Errorf("a mate who switched the leaderboard off has no points shown: %v", scores)
	}
	if scores["m0"] == nil || scores["m2"] == nil {
		t.Errorf("the learner still sees their own points, and a mate who stays on is shown: %v", scores)
	}
	if off, _ := sq["offBoard"].([]any); len(off) != 1 || off[0] != "m1" {
		t.Errorf("the mate is named as off the board: %v", sq["offBoard"])
	}
	if members, _ := sq["members"].([]any); len(members) != 3 {
		t.Errorf("they are still a member: %v", sq["members"])
	}
}

// A parent or guardian decides on /consent whether the learner appears on leaderboards (Edwin, 23 Dec 2026): when
// they said no, the learner's points stay off the board even though the learner's own switch is on.
func TestALearnerWhoseGuardianSaidNoIsLeftOffTheLeaderboard(t *testing.T) {
	w := accountWorld(t)
	ctx := context.Background()
	me := w.Person("student", "", 0)
	guarded := w.Person("student", "", 0)
	var squad int64
	if err := w.Pool.QueryRow(ctx, `INSERT INTO study_squads (slug, name, goal_target) VALUES ('test-guarded-' || $1::bigint, 'Test squad', 100) RETURNING id`, me).Scan(&squad); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = w.Pool.Exec(context.Background(), `DELETE FROM study_squads WHERE id = $1`, squad) })
	for i, m := range []int64{me, guarded} {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name, week_score, month_score)
			VALUES ($1, $2, 'g' || $3::int, 'Member', 10, 40)`, squad, m, i); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO learner_settings (account_id, squad_leaderboard) VALUES ($1, true)`, guarded); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO guardian_permissions (learner_id, video_off, message_teachers, leaderboards) VALUES ($1, true, true, false)`, guarded); err != nil {
		t.Fatal(err)
	}

	code, body := w.Call(me, http.MethodGet, "/api/v1/learner/squads/", nil)
	if code != http.StatusOK {
		t.Fatalf("squads: %d %v", code, body)
	}
	sq := body["squads"].([]any)[0].(map[string]any)
	if _, ok := sq["scores"].(map[string]any)["g1"]; ok {
		t.Errorf("the guarded mate's points aren't shown: %v", sq["scores"])
	}
	if off, _ := sq["offBoard"].([]any); len(off) != 1 || off[0] != "g1" {
		t.Errorf("the guarded mate is named as off the board: %v", sq["offBoard"])
	}
}
