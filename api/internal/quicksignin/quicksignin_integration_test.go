package quicksignin_test

import (
	"fmt"
	"net/http"
	"regexp"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/quicksignin"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	sessionsPath = "/api/v1/auth/qr-sessions/"
	approvePath  = "/api/v1/auth/qr-sessions/approve/"
	badgePath    = "/api/v1/auth/badge/"
)

func world(t *testing.T) *testkit.World {
	w := testkit.New(t)
	r := chi.NewRouter()
	w.Auth.Mount(r)
	quicksignin.NewHandler(w.Pool, w.Tokens, w.Auth.RequireUser).Mount(r)
	w.Router = r
	return w
}

var shownCode = regexp.MustCompile(`^MPL-[A-Z2-9]{4}$`)

func TestASharedComputerSignsInWhenAPhoneApproves(t *testing.T) {
	w := world(t)
	learner := w.Person("student", "", 0)

	code, made := w.Call(0, http.MethodPost, sessionsPath, nil)
	if code != http.StatusCreated || !shownCode.MatchString(fmt.Sprint(made["code"])) || made["poll"] == nil || made["expires_at"] == nil {
		t.Fatalf("a computer gets a code to show and a secret to ask with: %d %v", code, made)
	}
	poll := sessionsPath + made["poll"].(string) + "/"
	if code, res := w.Call(0, http.MethodGet, poll, nil); code != http.StatusAccepted || res["status"] != "pending" {
		t.Errorf("until a phone approves, the computer waits: %d %v", code, res)
	}
	if code, _ := w.Call(0, http.MethodPost, approvePath, map[string]any{"code": made["code"]}); code != http.StatusUnauthorized {
		t.Errorf("only a signed-in phone approves: %d", code)
	}
	if code, _ := w.Call(learner, http.MethodPost, approvePath, map[string]any{"code": "MPL-ZZZZ"}); code != http.StatusNotFound {
		t.Errorf("a code no computer shows approves nothing: %d", code)
	}
	if code, res := w.Call(learner, http.MethodPost, approvePath, map[string]any{"code": " mpl-" + made["code"].(string)[4:] + " "}); code != http.StatusOK || res["status"] != "approved" {
		t.Fatalf("the phone approves the code it read, however it was typed: %d %v", code, res)
	}
	code, signedIn := w.Call(0, http.MethodGet, poll, nil)
	if code != http.StatusOK || signedIn["access"] == nil || signedIn["refresh"] == nil {
		t.Fatalf("the computer is signed in as the phone's user: %d %v", code, signedIn)
	}
	if code, _ := w.Call(0, http.MethodGet, poll, nil); code != http.StatusGone {
		t.Errorf("the tokens are handed over once: %d", code)
	}
	if code, _ := w.Call(learner, http.MethodPost, approvePath, map[string]any{"code": made["code"]}); code != http.StatusGone {
		t.Errorf("a used code can't be approved again: %d", code)
	}
	if code, _ := w.Call(0, http.MethodGet, sessionsPath+"not-a-secret/", nil); code != http.StatusNotFound {
		t.Errorf("an unknown secret opens nothing: %d", code)
	}

	// A code lasts 90 seconds.
	_, late := w.Call(0, http.MethodPost, sessionsPath, nil)
	if _, err := w.Pool.Exec(t.Context(), `UPDATE qr_sign_ins SET created_at = now() - interval '5 minutes', expires_at = now() - interval '1 minute' WHERE code = $1`, late["code"]); err != nil {
		t.Fatal(err)
	}
	if code, _ := w.Call(learner, http.MethodPost, approvePath, map[string]any{"code": late["code"]}); code != http.StatusGone {
		t.Errorf("an expired code can't be approved: %d", code)
	}
	if code, _ := w.Call(0, http.MethodGet, sessionsPath+late["poll"].(string)+"/", nil); code != http.StatusGone {
		t.Errorf("an expired code signs nobody in: %d", code)
	}
}

func TestALearnerSignsInWithTheirSchoolBadge(t *testing.T) {
	w := world(t)
	school := w.School("Badge Primary")
	other := w.School("Another Primary")
	head := w.Person("teacher", "headteacher", school)
	stranger := w.Person("teacher", "headteacher", other)
	learner := w.Person("student", "student", school)
	issue := fmt.Sprintf("/api/v1/schools/%d/learners/%d/badge/", school, learner)

	if code, _ := w.Call(stranger, http.MethodPost, issue, nil); code != http.StatusForbidden {
		t.Errorf("another school's staff can't make this school's badges: %d", code)
	}
	if code, _ := w.Call(learner, http.MethodPost, issue, nil); code != http.StatusForbidden {
		t.Errorf("a learner can't make a badge: %d", code)
	}
	outsider := w.Person("student", "", 0)
	if code, _ := w.Call(head, http.MethodPost, fmt.Sprintf("/api/v1/schools/%d/learners/%d/badge/", school, outsider), nil); code != http.StatusNotFound {
		t.Errorf("a school makes badges only for its own learners: %d", code)
	}
	code, badge := w.Call(head, http.MethodPost, issue, nil)
	if code != http.StatusCreated || !regexp.MustCompile(`^[A-Z2-9]{12}$`).MatchString(fmt.Sprint(badge["badge"])) || !regexp.MustCompile(`^\d{4}$`).MatchString(fmt.Sprint(badge["pin"])) {
		t.Fatalf("the school gets the badge's code and PIN once: %d %v", code, badge)
	}
	var codeHash, pinHash string
	if err := w.Pool.QueryRow(t.Context(), `SELECT encode(code_hash, 'hex'), pin_hash FROM learner_badges WHERE learner_id = $1`, learner).Scan(&codeHash, &pinHash); err != nil {
		t.Fatal(err)
	}
	if codeHash == badge["badge"] || pinHash == badge["pin"] || len(pinHash) < 20 {
		t.Errorf("only hashes of the code and PIN are kept")
	}

	signIn := func(code, pin string) (int, map[string]any) {
		return w.Call(0, http.MethodPost, badgePath, map[string]any{"badge": code, "pin": pin})
	}
	if code, res := signIn(badge["badge"].(string), badge["pin"].(string)); code != http.StatusOK || res["access"] == nil {
		t.Fatalf("the badge and its PIN sign the learner in: %d %v", code, res)
	}
	wrong := "0000"
	if badge["pin"] == wrong {
		wrong = "1111"
	}
	for range 5 {
		if code, _ := signIn(badge["badge"].(string), wrong); code != http.StatusUnauthorized {
			t.Errorf("a wrong PIN signs nobody in: %d", code)
		}
	}
	if code, res := signIn(badge["badge"].(string), badge["pin"].(string)); code != http.StatusLocked {
		t.Errorf("after five wrong PINs the badge rests for a while, even with the right one: %d %v", code, res)
	}

	// A new badge replaces the old one, and staff can take a badge away.
	_, again := w.Call(head, http.MethodPost, issue, nil)
	if code, _ := signIn(badge["badge"].(string), badge["pin"].(string)); code != http.StatusUnauthorized {
		t.Errorf("an old badge stops working: %d", code)
	}
	if code, _ := signIn(again["badge"].(string), again["pin"].(string)); code != http.StatusOK {
		t.Errorf("the new badge works: %d", code)
	}
	if code, _ := w.Call(head, http.MethodDelete, issue, nil); code != http.StatusNoContent {
		t.Errorf("staff take a badge away: %d", code)
	}
	if code, _ := signIn(again["badge"].(string), again["pin"].(string)); code != http.StatusUnauthorized {
		t.Errorf("a badge taken away signs nobody in: %d", code)
	}
	if code, _ := signIn("short", "12"); code != http.StatusUnauthorized {
		t.Errorf("a badge Maple never made signs nobody in: %d", code)
	}
}
