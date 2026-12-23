package signup

import (
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	askGuardianPath = "/api/v1/guardian-consent/"
	protectedPath   = "/api/v1/test/protected/"
)

var consentLink = regexp.MustCompile(`https://app\.maple\.test/consent\?token=([A-Za-z0-9_-]{43})`)

// consentEnv mounts sign-up, the guardian consent routes and one signed-in route that stands for the rest of the API.
func consentEnv(t *testing.T) env {
	e := newEnv(t)
	r := chi.NewRouter()
	h := NewHandler(NewPostgresStore(e.w.Pool), Signer{Key: []byte(strings.Repeat("s", 32))}, e.mail, "https://app.maple.test")
	h.Mount(r)
	h.MountConsent(r, e.w.Auth.RequireUser)
	e.w.Auth.Mount(r)
	r.With(e.w.Auth.RequireUser).Get(protectedPath, func(w http.ResponseWriter, _ *http.Request) {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
	})
	e.w.Router = r
	return e
}

// child signs a learner up at age 12 and activates them, returning their id.
func (e env) child(t *testing.T, name string) int64 {
	t.Helper()
	dob := time.Now().AddDate(-12, 0, 0).Format(time.DateOnly)
	code, made := e.post("/api/v1/auth/register/", map[string]any{
		"email": e.email(t, name), "full_name": "Joseph " + name, "country_code": "UG", "password": strong, "role": "student", "date_of_birth": dob,
	})
	if code != http.StatusCreated || made["guardian_status"] != "pending" {
		t.Fatalf("an under-18 learner signs up and waits for a guardian: %d %v", code, made)
	}
	id := testkit.ID(made)
	if _, err := e.w.Pool.Exec(t.Context(), `UPDATE accounts_user SET email_verified = true WHERE id = $1`, id); err != nil {
		t.Fatal(err)
	}
	return id
}

// ask has the learner ask a guardian by email and returns the token from the email Maple sent.
func (e env) ask(t *testing.T, learner int64, guardian string) string {
	t.Helper()
	code, res := e.w.Call(learner, http.MethodPost, askGuardianPath, map[string]any{"email": guardian, "message": "Please approve my Maple account."})
	if code != http.StatusCreated || res["expires_at"] == nil || res["sent_to"] == guardian || !strings.Contains(res["sent_to"].(string), "@") {
		t.Fatalf("ask a guardian: %d %v", code, res)
	}
	mails := e.mail.to(guardian)
	if len(mails) == 0 {
		t.Fatalf("the guardian gets an email")
	}
	m := consentLink.FindStringSubmatch(mails[len(mails)-1].Body)
	if m == nil || !strings.Contains(mails[len(mails)-1].Body, "Please approve my Maple account.") {
		t.Fatalf("the email carries the link and the learner's message: %s", mails[len(mails)-1].Body)
	}
	return m[1]
}

func TestAGuardianOpensAnUnder18LearnersAccount(t *testing.T) {
	e := consentEnv(t)
	learner := e.child(t, "child")
	guardian := e.email(t, "guardian")

	// Until a guardian agrees, the account reaches only who it is and the consent request.
	if code, res := e.w.Call(learner, http.MethodGet, protectedPath, nil); code != http.StatusForbidden || res["code"] != "guardian_consent_required" {
		t.Errorf("a waiting learner can't use the rest of Maple: %d %v", code, res)
	}
	if code, me := e.w.Call(learner, http.MethodGet, "/api/v1/auth/me/", nil); code != http.StatusOK || me["guardian_status"] != "pending" {
		t.Errorf("the app learns the account waits for a guardian: %d %v", code, me)
	}
	if code, res := e.w.Call(learner, http.MethodPost, askGuardianPath, map[string]any{"email": "not-an-email"}); code != http.StatusBadRequest {
		t.Errorf("a guardian needs a real email address: %d %v", code, res)
	}
	adult := e.w.Person("student", "", 0)
	if code, _ := e.w.Call(adult, http.MethodPost, askGuardianPath, map[string]any{"email": guardian}); code != http.StatusConflict {
		t.Errorf("only a learner waiting for a guardian asks one: %d", code)
	}

	token := e.ask(t, learner, guardian)
	if code, status := e.w.Call(learner, http.MethodGet, askGuardianPath, nil); code != http.StatusOK || status["status"] != "pending" || status["sent_to"] == nil {
		t.Errorf("the learner sees who was asked: %d %v", code, status)
	}

	// The guardian opens the link without signing in.
	code, view := e.w.Call(0, http.MethodGet, askGuardianPath+token+"/", nil)
	if code != http.StatusOK || view["learner"] != "Joseph" || view["age"] != float64(12) || view["status"] != "pending" || view["expires_at"] == nil {
		t.Fatalf("the guardian sees whose account it is: %d %v", code, view)
	}
	if _, leaked := view["email"]; leaked {
		t.Errorf("the link doesn't show the learner's email: %v", view)
	}
	for _, bad := range []string{"short", strings.Repeat("A", 43)} {
		if code, _ := e.w.Call(0, http.MethodGet, askGuardianPath+bad+"/", nil); code != http.StatusNotFound {
			t.Errorf("a link Maple didn't send opens nothing (%s): %d", bad, code)
		}
	}
	// The guardian chooses what the learner may do: the design's three switches, with its defaults.
	asks, _ := view["asks"].([]any)
	want := []struct {
		key string
		on  bool
	}{{"video_off", true}, {"message_teachers", true}, {"leaderboards", false}}
	if len(asks) != len(want) {
		t.Fatalf("the link lists the three switches: %v", view["asks"])
	}
	for i, w := range want {
		a := asks[i].(map[string]any)
		if a["key"] != w.key || a["on"] != w.on || a["label"] == "" {
			t.Errorf("switch %d: want %s on=%v, got %v", i, w.key, w.on, a)
		}
	}
	if code, res := e.w.Call(0, http.MethodPost, askGuardianPath+token+"/decision/", map[string]any{"agree": true, "permissions": map[string]any{"teleport": true}}); code != http.StatusBadRequest {
		t.Errorf("only the three switches can be set: %d %v", code, res)
	}

	// No name is asked (Edwin, 23 Dec 2026): the answer is kept against the address the link went to.
	code, done := e.w.Call(0, http.MethodPost, askGuardianPath+token+"/decision/", map[string]any{
		"agree": true, "permissions": map[string]any{"video_off": false, "message_teachers": false, "leaderboards": true},
	})
	if code != http.StatusOK || done["status"] != "approved" {
		t.Fatalf("the guardian agrees: %d %v", code, done)
	}
	if code, _ := e.w.Call(learner, http.MethodGet, protectedPath, nil); code != http.StatusOK {
		t.Errorf("the account opens once the guardian agrees: %d", code)
	}
	var who, decision string
	if err := e.w.Pool.QueryRow(t.Context(), `SELECT guardian_email, decision FROM guardian_consent_requests WHERE learner_id = $1`, learner).Scan(&who, &decision); err != nil || who != guardian || decision != "approved" {
		t.Errorf("Maple keeps who agreed: %q %q %v", who, decision, err)
	}
	var videoOff, messages, boards bool
	if err := e.w.Pool.QueryRow(t.Context(), `SELECT video_off, message_teachers, leaderboards FROM guardian_permissions WHERE learner_id = $1`, learner).Scan(&videoOff, &messages, &boards); err != nil || videoOff || messages || !boards {
		t.Errorf("Maple keeps what the guardian allowed: video off %v, messages %v, boards %v, %v", videoOff, messages, boards, err)
	}
	if code, _ := e.w.Call(0, http.MethodPost, askGuardianPath+token+"/decision/", map[string]any{"agree": false}); code != http.StatusGone {
		t.Errorf("a link works once: %d", code)
	}
}

func TestAGuardianCanSayNoAndALinkExpires(t *testing.T) {
	e := consentEnv(t)
	learner := e.child(t, "declined")
	token := e.ask(t, learner, e.email(t, "no"))
	if code, res := e.w.Call(0, http.MethodPost, askGuardianPath+token+"/decision/", map[string]any{"agree": false}); code != http.StatusOK || res["status"] != "declined" {
		t.Fatalf("decline: %d %v", code, res)
	}
	var kept int
	if err := e.w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM guardian_permissions WHERE learner_id = $1`, learner).Scan(&kept); err != nil || kept != 0 {
		t.Errorf("a guardian who says no allows nothing: %d %v", kept, err)
	}
	if code, _ := e.w.Call(learner, http.MethodGet, protectedPath, nil); code != http.StatusForbidden {
		t.Errorf("a declined account stays closed: %d", code)
	}

	// Asking again replaces the earlier link; an old or expired link opens nothing.
	first := e.ask(t, learner, e.email(t, "second"))
	second := e.ask(t, learner, e.email(t, "third"))
	if code, _ := e.w.Call(0, http.MethodGet, askGuardianPath+first+"/", nil); code != http.StatusGone {
		t.Errorf("a replaced link has gone: %d", code)
	}
	if _, err := e.w.Pool.Exec(t.Context(), `UPDATE guardian_consent_requests SET created_at = now() - interval '8 days', expires_at = now() - interval '1 minute' WHERE learner_id = $1 AND decided_at IS NULL AND replaced_at IS NULL`, learner); err != nil {
		t.Fatal(err)
	}
	if code, _ := e.w.Call(0, http.MethodGet, askGuardianPath+second+"/", nil); code != http.StatusGone {
		t.Errorf("an expired link has gone: %d", code)
	}
}

func TestALearnerCanAskOnlyAFewTimesADay(t *testing.T) {
	e := consentEnv(t)
	learner := e.child(t, "often")
	for i := range maxAsksADay {
		e.ask(t, learner, e.email(t, fmt.Sprintf("asked%d", i)))
	}
	if code, res := e.w.Call(learner, http.MethodPost, askGuardianPath, map[string]any{"email": e.email(t, "one-more")}); code != http.StatusTooManyRequests {
		t.Errorf("a learner can't send Maple's email to anyone, again and again: %d %v", code, res)
	}
}
