package family

import (
	"context"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Fault A74: a parent's switches were saved and nothing read them, so a marked assignment still told a parent who had
// switched marks off. Money, attendance and safety have no switch and are always told.
func TestAParentIsToldOnlyWhatTheirSwitchesAllow(t *testing.T) {
	f := newFamilies(t)
	ctx, q := context.Background(), dbgen.New(f.w.Pool)
	second := f.w.Person("parent", "", 0)
	f.w.LinkParent(f.parent, f.kid2, "approved")
	f.w.LinkParent(second, f.kid2, "approved")
	save := func(change map[string]any) {
		t.Helper()
		prefs := map[string]any{"photos": true, "names": true, "contact": true, "digest": true, "announcements": true, "reminders": true, "grades": true, "messages": true}
		for k, v := range change {
			prefs[k] = v
		}
		if code, body := f.w.Call(f.parent, http.MethodPut, settingsPrefix+"preferences/", prefs); code != http.StatusOK {
			t.Fatalf("save the switches = %d %v", code, body)
		}
	}
	optedIn := func() bool {
		t.Helper()
		var on bool
		if err := f.w.Pool.QueryRow(ctx, `SELECT whatsapp_opt_in FROM accounts_user WHERE id = $1`, f.parent).Scan(&on); err != nil {
			t.Fatal(err)
		}
		return on
	}
	// switchOf is the switch each kind of notice falls under; "" is none.
	switchOf := map[string]string{"grade": "grades", "report_card": "grades", "year_certificate": "grades", "assignment": "reminders",
		"message": "messages", "invoice": "", "fee_reminder": "", "attendance": "", "family_link": ""}
	for kind, key := range switchOf {
		tell := func() {
			t.Helper()
			note := inbox.Note{Kind: kind, Title: "About " + kind}
			if err := inbox.NotifyParents(ctx, q, f.kid2, note); err != nil {
				t.Fatal(err)
			}
			if err := inbox.NotifyFamily(ctx, q, f.kid2, note); err != nil {
				t.Fatal(err)
			}
		}
		save(map[string]any{"grades": key == "grades", "reminders": key == "reminders", "messages": key == "messages", "announcements": false})
		tell()
		if n := f.w.Notes(f.parent, kind); n != 2 {
			t.Errorf("%s with its switch on: told %d times, want 2", kind, n)
		}
		if key == "" {
			continue
		}
		save(map[string]any{key: false})
		tell()
		if n := f.w.Notes(f.parent, kind); n != 2 {
			t.Errorf("%s with its switch off: told %d times in all, want still 2", kind, n)
		}
		if n := f.w.Notes(second, kind); n != 4 {
			t.Errorf("the other parent was told of %s %d times, want 4", kind, n)
		}
	}

	// What a teacher writes in the notice itself is kept for a parent who takes no messages, without ringing the bell.
	save(map[string]any{"messages": false})
	if err := inbox.NotifyParents(ctx, q, f.kid2, inbox.Note{Kind: "teacher_message", Title: "From the teacher", Body: "Please come on Friday."}); err != nil {
		t.Fatal(err)
	}
	var kept, unread int
	if err := f.w.Pool.QueryRow(ctx, `SELECT count(*), count(*) FILTER (WHERE read_at IS NULL) FROM inbox_notifications WHERE user_id = $1 AND kind = 'teacher_message'`, f.parent).
		Scan(&kept, &unread); err != nil || kept != 1 || unread != 0 {
		t.Errorf("the teacher's words: %d kept, %d unread, %v; want one, read", kept, unread, err)
	}

	save(nil)
	if !optedIn() {
		t.Error("the Sunday digest is on and nothing says so on the account")
	}
	save(map[string]any{"contact": false})
	if optedIn() {
		t.Error("a parent who doesn't allow contact would still be sent the digest by WhatsApp")
	}
}
