package account

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// squadWith makes a squad with the given members and returns its slug and id.
func squadWith(t *testing.T, w *testkit.World, members ...int64) (string, int64) {
	t.Helper()
	ctx := context.Background()
	var id int64
	var slug string
	if err := w.Pool.QueryRow(ctx, `INSERT INTO study_squads (slug, name) VALUES ('test-safe-' || $1::bigint, 'Test squad')
		RETURNING id, slug`, members[0]).Scan(&id, &slug); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = w.Pool.Exec(context.Background(), `DELETE FROM study_squads WHERE id = $1`, id) })
	for i, m := range members {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name)
			VALUES ($1, $2, 'm' || $3::int, 'Member')`, id, m, i); err != nil {
			t.Fatal(err)
		}
	}
	return slug, id
}

// A message carries the moment it was sent, and its time reads as Uganda's clock wherever the server runs.
func TestASquadMessageSaysWhenItWasSent(t *testing.T) {
	w := accountWorld(t)
	me := w.Person("student", "", 0)
	slug, squad, _ := classSquadWith(t, w, me)
	code, sent := w.Call(me, http.MethodPost, "/api/v1/learner/squads/"+slug+"/messages/", map[string]any{"body": "A costs less."})
	if code != http.StatusCreated {
		t.Fatalf("send: %d %v", code, sent)
	}
	at, err := time.Parse(time.RFC3339, fmt.Sprint(sent["sent"]))
	if err != nil {
		t.Fatalf("the stored message says when it was sent: %v", sent)
	}
	if want := at.In(time.FixedZone("EAT", 3*60*60)).Format("3:04 PM"); sent["time"] != want {
		t.Errorf("its time is %v, want %s", sent["time"], want)
	}
	yesterday := at.Add(-24 * time.Hour)
	if _, err := w.Pool.Exec(context.Background(), `UPDATE study_squad_messages SET created_at = $2 WHERE squad_id = $1`, squad, yesterday); err != nil {
		t.Fatal(err)
	}
	_, page := w.Call(me, http.MethodGet, "/api/v1/learner/squads/", nil)
	chat := page["squads"].([]any)[0].(map[string]any)["chat"].([]any)
	got := chat[0].(map[string]any)
	if day, err := time.Parse(time.RFC3339, fmt.Sprint(got["sent"])); err != nil || !day.Equal(yesterday.Truncate(time.Second)) {
		t.Errorf("the page is given the day of a message: %v", got)
	}
}

// The academic workflow audit of 24 December posted a phone number, an email address, an outside link, an unkind
// message and one of 3,000 characters to a squad and each was stored: the safety check ran only in the app.
func TestTheServerHoldsBackAnUnsafeSquadMessage(t *testing.T) {
	w := accountWorld(t)
	ctx := context.Background()
	me := w.Person("student", "", 0)
	slug, squad, _ := classSquadWith(t, w, me)
	path := "/api/v1/learner/squads/" + slug + "/messages/"

	for name, text := range map[string]string{
		"a phone number":    "call me on 0772 123 456",
		"an email address":  "write to me at daniel@example.com",
		"an unkind message": "you are stupid",
		"a long message":    strings.Repeat("a", 3000),
	} {
		code, body := w.Call(me, http.MethodPost, path, map[string]any{"body": text})
		if code != http.StatusBadRequest || body["code"] != "held_back" || body["detail"] == "" {
			t.Errorf("%s is held back with its reason: %d %v", name, code, body)
		}
	}
	var stored, counted int
	if err := w.Pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM study_squad_messages WHERE squad_id = $1),
		(SELECT messages_count FROM study_squads WHERE id = $1)`, squad).Scan(&stored, &counted); err != nil {
		t.Fatal(err)
	}
	if stored != 0 || counted != 0 {
		t.Errorf("nothing held back is stored or counted: %d stored, %d counted", stored, counted)
	}
	// A link is stored for a moderator to look at, and is no message of the squad's until they keep it.
	if code, body := w.Call(me, http.MethodPost, path, map[string]any{"body": "see https://example.com/answers"}); code != http.StatusCreated || body["held"] != true {
		t.Errorf("an outside link waits for a moderator: %d %v", code, body)
	}
	if err := w.Pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM study_squad_messages WHERE squad_id = $1 AND held_at IS NOT NULL),
		(SELECT messages_count FROM study_squads WHERE id = $1)`, squad).Scan(&stored, &counted); err != nil {
		t.Fatal(err)
	}
	if stored != 1 || counted != 0 {
		t.Errorf("a held link is kept and not counted: %d kept, %d counted", stored, counted)
	}

	for _, text := range []string{"0.125 - 0.0625 - 0.03125 = 0.03125", "At 120 cards A = 20,000 + 120 x 500 = 80,000 and B = 90,000."} {
		code, body := w.Call(me, http.MethodPost, path, map[string]any{"body": "  " + text + "  "})
		if code != http.StatusCreated || body["text"] != text {
			t.Errorf("arithmetic is stored as written, trimmed: %d %v", code, body)
		}
	}
}
