package schoolperm_test

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/idempotency"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolperm"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// setup mounts the guard in front of a handler that answers 200 to everything, so each case shows the guard alone:
// what it refuses, and what it lets through to the module's own checks.
type world struct {
	w             *testkit.World
	school, other int64
	head, bursar  int64
	otherHead     int64
	membership    int64
	ctx           context.Context
}

func setup(t *testing.T) world {
	w := testkit.New(t)
	s := world{w: w, ctx: context.Background()}
	s.school = w.School("Guard Hill")
	s.other = w.School("Guard Valley")
	s.head = w.Person("teacher", "headteacher", s.school)
	s.bursar = w.Person("teacher", "registrar", s.school)
	s.otherHead = w.Person("teacher", "headteacher", s.other)
	learner := w.Person("student", "student", s.school)
	// Runs before testkit's own cleanup, which removes the people and schools fin_staff points at.
	t.Cleanup(func() {
		if _, err := w.Pool.Exec(context.Background(), `DELETE FROM fin_staff WHERE school_id = ANY($1)`, []int64{s.school, s.other}); err != nil {
			t.Errorf("cleanup fin_staff: %v", err)
		}
	})
	if _, err := w.Pool.Exec(s.ctx, `INSERT INTO fin_staff (school_id, user_id, profile) VALUES ($1, $2, 'bursar')`, s.school, s.bursar); err != nil {
		t.Fatal(err)
	}
	if err := w.Pool.QueryRow(s.ctx, `SELECT id FROM institutions_institutionmembership WHERE user_id = $1`, learner).Scan(&s.membership); err != nil {
		t.Fatal(err)
	}
	ok := http.HandlerFunc(func(rw http.ResponseWriter, _ *http.Request) {
		httpx.WriteJSON(rw, http.StatusOK, map[string]any{"ok": true})
	})
	r := chi.NewRouter()
	w.Auth.Mount(r)
	// The same chain as cmd/maple-api: sign-in, the switches, then replay protection.
	r.With(idempotency.New(w.Pool).After(schoolperm.NewGuard(w.Pool).After(w.Auth.RequireUser))).Handle("/api/v1/*", ok)
	w.Router = r
	return s
}

func (s world) off(t *testing.T, position, permission string) {
	t.Helper()
	if err := schoolperm.SetSwitch(s.ctx, s.w.Pool, s.school, position, permission, false, s.head); err != nil {
		t.Fatal(err)
	}
}

func (s world) entries(t *testing.T, school int64) int {
	t.Helper()
	var n int
	if err := s.w.Pool.QueryRow(s.ctx, `SELECT count(*) FROM school_activity WHERE school_id = $1`, school).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestDefaultsChangeNothingAndLogWhatChanged(t *testing.T) {
	s := setup(t)
	if code, _ := s.w.Call(s.head, http.MethodPost, "/api/v1/scheduling/timetable/", map[string]any{}); code != http.StatusOK {
		t.Fatalf("a head adds a timetable slot with no switches changed: %d", code)
	}
	if code, _ := s.w.Call(s.bursar, http.MethodPost, fmt.Sprintf("/api/v1/finance/payments/?school=%d", s.school), map[string]any{}); code != http.StatusOK {
		t.Fatalf("the bursar records a payment with no switches changed: %d", code)
	}
	if code, _ := s.w.Call(s.head, http.MethodGet, "/api/v1/grading/subjects/", nil); code != http.StatusOK {
		t.Fatalf("reading marks: %d", code)
	}
	var kinds []string
	rows, err := s.w.Pool.Query(s.ctx, `SELECT kind || ':' || action FROM school_activity WHERE school_id = $1 ORDER BY seq`, s.school)
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var k string
		if err := rows.Scan(&k); err != nil {
			t.Fatal(err)
		}
		kinds = append(kinds, k)
	}
	if fmt.Sprint(kinds) != "[records:Updated the timetable payments:Recorded a payment]" {
		t.Errorf("the log keeps the two changes and not the read: %v", kinds)
	}
	if s.entries(t, s.other) != 0 {
		t.Error("another school's log gained entries")
	}
}

func TestASwitchedOffPermissionIsRefusedWhereverItIsUsed(t *testing.T) {
	s := setup(t)
	s.off(t, "bursar", "finance.payments")
	before := s.entries(t, s.school)
	code, body := s.w.Call(s.bursar, http.MethodPost, fmt.Sprintf("/api/v1/finance/payments/?school=%d", s.school), map[string]any{})
	if code != http.StatusForbidden || body["code"] != "switched_off" {
		t.Fatalf("recording a payment once the school switched it off: %d %v", code, body)
	}
	if body["detail"] != "Your school has turned off “Record and confirm student payments” for your position." {
		t.Errorf("the refusal says which switch: %v", body["detail"])
	}
	if code, _ := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/invoices/", nil); code != http.StatusOK {
		t.Errorf("other finance work still goes through: %d", code)
	}
	if s.entries(t, s.school) != before {
		t.Error("a refused request was logged as done")
	}

	deputy := s.w.Person("teacher", "deputy", s.school)
	s.off(t, "deputy", "settings.users")
	if code, _ := s.w.Call(deputy, http.MethodPatch, fmt.Sprintf("/api/v1/institution-memberships/%d/", s.membership), map[string]any{}); code != http.StatusForbidden {
		t.Errorf("changing a membership is found to be at the school and refused: %d", code)
	}
	s.off(t, "headteacher", "finance.fees_view")
	if code, _ := s.w.Call(s.head, http.MethodGet, "/api/v1/finance/invoices/", nil); code != http.StatusForbidden {
		t.Errorf("a list across the head's schools is refused when the school switched it off: %d", code)
	}
}

func TestOneSchoolsSwitchesDontReachAnother(t *testing.T) {
	s := setup(t)
	s.off(t, "headteacher", "settings.subscription")
	if code, _ := s.w.Call(s.otherHead, http.MethodPost, fmt.Sprintf("/api/v1/schools/%d/subscription/change/", s.other), map[string]any{}); code != http.StatusOK {
		t.Errorf("another school's head changes their plan: %d", code)
	}
	if code, _ := s.w.Call(s.head, http.MethodPost, fmt.Sprintf("/api/v1/schools/%d/subscription/change/", s.school), map[string]any{}); code != http.StatusForbidden {
		t.Errorf("this school's head is refused: %d", code)
	}
	if code, _ := s.w.Call(s.head, http.MethodPost, fmt.Sprintf("/api/v1/schools/%d/subscription/change/", s.other), map[string]any{}); code != http.StatusOK {
		t.Errorf("a head who holds no position at the school is left to the module's own check: %d", code)
	}
}

func TestLockedSwitchesCantBeTurnedOn(t *testing.T) {
	s := setup(t)
	if err := schoolperm.SetSwitch(s.ctx, s.w.Pool, s.school, "headteacher", "finance.payments", true, s.head); err == nil {
		t.Error("the head was given the Bursar's work")
	}
	if err := schoolperm.SetSwitch(s.ctx, s.w.Pool, s.school, "nobody", "finance.payments", false, s.head); err == nil {
		t.Error("an unknown position was saved")
	}
	if err := schoolperm.SetSwitch(s.ctx, s.w.Pool, s.school, "bursar", "finance.nothing", false, s.head); err == nil {
		t.Error("an unknown permission was saved")
	}
	if err := schoolperm.SetSwitch(s.ctx, s.w.Pool, s.school, "headteacher", "settings.users", false, s.head); !errors.Is(err, schoolperm.ErrKept) {
		t.Errorf("the Principal stopped managing the school's people: %v", err)
	}
	s.off(t, "dos", "academic.timetable")
	if err := schoolperm.SetSwitch(s.ctx, s.w.Pool, s.school, "dos", "academic.timetable", true, s.head); err != nil {
		t.Fatal(err)
	}
	off, err := schoolperm.Off(s.ctx, s.w.Pool, s.school)
	if err != nil || len(off) != 0 {
		t.Errorf("turning it back on leaves nothing switched off: %v %v", off, err)
	}
}

func TestAChangeThatNamesNoSchoolIsLoggedOnlyWhereItCanBeTold(t *testing.T) {
	s := setup(t)
	if _, err := s.w.Pool.Exec(s.ctx, `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		VALUES ('headteacher', 'active', now(), $1, $2)`, s.other, s.head); err != nil {
		t.Fatal(err)
	}
	if code, _ := s.w.Call(s.head, http.MethodPost, "/api/v1/scheduling/timetable/", map[string]any{}); code != http.StatusOK {
		t.Fatalf("timetable: %d", code)
	}
	if s.entries(t, s.school)+s.entries(t, s.other) != 0 {
		t.Error("a head of two schools had one change logged at both")
	}
}

func TestARepeatedRequestIsLoggedOnce(t *testing.T) {
	s := setup(t)
	key := map[string]string{idempotency.Header: "timetable-once"}
	for range 2 {
		if code, _ := s.w.CallWithHeaders(s.head, http.MethodPost, "/api/v1/scheduling/timetable/", map[string]any{}, key); code != http.StatusOK {
			t.Fatalf("timetable: %d", code)
		}
	}
	if n := s.entries(t, s.school); n != 1 {
		t.Errorf("a request sent twice with one key is one change: %d entries", n)
	}
}

func TestTheActivityLogIsChainedAndAppendOnly(t *testing.T) {
	s := setup(t)
	for range 3 {
		if code, _ := s.w.Call(s.head, http.MethodPost, "/api/v1/scheduling/timetable/", map[string]any{}); code != http.StatusOK {
			t.Fatalf("timetable: %d", code)
		}
	}
	if bad, err := schoolperm.VerifyChain(s.ctx, s.w.Pool, s.school); err != nil || bad != 0 {
		t.Fatalf("the chain holds: first bad entry %d, %v", bad, err)
	}
	if _, err := s.w.Pool.Exec(s.ctx, `UPDATE school_activity SET action = 'Nothing happened' WHERE school_id = $1`, s.school); err == nil {
		t.Error("an entry was changed")
	}
	if _, err := s.w.Pool.Exec(s.ctx, `DELETE FROM school_activity WHERE school_id = $1`, s.school); err == nil {
		t.Error("an entry was deleted")
	}
}

func TestAccessChangesAndInvitationsSayWhoAndWhat(t *testing.T) {
	s := setup(t)
	teacher := s.w.Person("teacher", "class_teacher", s.school)
	var membership int64
	var name string
	if err := s.w.Pool.QueryRow(s.ctx, `
		SELECT m.id, u.full_name FROM institutions_institutionmembership m JOIN accounts_user u ON u.id = m.user_id
		WHERE m.user_id = $1`, teacher).Scan(&membership, &name); err != nil {
		t.Fatal(err)
	}
	if _, err := s.w.Pool.Exec(s.ctx, `UPDATE institutions_institutionmembership SET status = 'suspended' WHERE id = $1`, membership); err != nil {
		t.Fatal(err)
	}
	if code, _ := s.w.Call(s.head, http.MethodPatch, fmt.Sprintf("/api/v1/institution-memberships/%d/", membership), map[string]any{"status": "suspended"}); code != http.StatusOK {
		t.Fatalf("changing a person's access: %d", code)
	}
	if code, _ := s.w.Call(s.head, http.MethodPost, fmt.Sprintf("/api/v1/institutions/%d/bulk_invite/", s.school), map[string]any{"emails": []string{"a@guard.test", "b@guard.test"}, "role": "subject_teacher"}); code != http.StatusOK {
		t.Fatalf("inviting: %d", code)
	}
	var details []string
	rows, err := s.w.Pool.Query(s.ctx, `SELECT detail FROM school_activity WHERE school_id = $1 ORDER BY seq`, s.school)
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var d string
		if err := rows.Scan(&d); err != nil {
			t.Fatal(err)
		}
		details = append(details, d)
	}
	want := []string{name + ": Class Teacher, suspended", "Subject Teacher: a@guard.test, b@guard.test"}
	if fmt.Sprint(details) != fmt.Sprint(want) {
		t.Errorf("the log says who and what:\n got %q\nwant %q", details, want)
	}
}
