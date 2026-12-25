package identity

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func signInAs(t *testing.T, srv http.Handler, email, password string) int {
	t.Helper()
	return do(t, srv, http.MethodPost, "/api/v1/auth/token/", "", map[string]string{"email": email, "password": password}).Code
}

// A class signs in from one school connection at the start of a lesson.
func TestAClassSharingOneConnectionCanAllSignIn(t *testing.T) {
	store, srv := newTestServer(t, false)
	learner := store.users[3]
	for i := range int64(50) {
		learner.ID, learner.Email = 100+i, fmt.Sprintf("learner%d@pilot.maple", i)
		store.users[learner.ID] = learner
	}
	for i := range 50 {
		if code := signInAs(t, srv, fmt.Sprintf("learner%d@pilot.maple", i), "PilotPass!"); code != http.StatusOK {
			t.Fatalf("learner %d of 50 was answered %d", i+1, code)
		}
	}
}

func TestGuessingOnePersonsPasswordIsStopped(t *testing.T) {
	_, srv := newTestServer(t, false)
	for i := range guessesAPerson {
		if code := signInAs(t, srv, "student.a@pilot.maple", "wrong"); code != http.StatusUnauthorized {
			t.Fatalf("guess %d was answered %d", i+1, code)
		}
	}
	// The address is the same however it is typed, and the right password found by guessing doesn't get in.
	if code := signInAs(t, srv, " Student.A@pilot.maple", "PilotPass!"); code != http.StatusTooManyRequests {
		t.Errorf("after %d wrong guesses the next was answered %d", guessesAPerson, code)
	}
	if code := signInAs(t, srv, "parent.a@pilot.maple", "PilotPass!"); code != http.StatusOK {
		t.Errorf("someone else on the same connection was answered %d", code)
	}
}

func TestGuessingAcrossManyPeopleFromOneConnectionIsStopped(t *testing.T) {
	_, srv := newTestServer(t, false)
	last := 0
	for i := range guessesAConnection + 1 {
		last = signInAs(t, srv, fmt.Sprintf("nobody%d@pilot.maple", i), "wrong")
	}
	if last != http.StatusTooManyRequests {
		t.Errorf("guess %d across different people was answered %d", guessesAConnection+1, last)
	}
}

func TestSigningInRightNeverUsesUpTheTries(t *testing.T) {
	_, srv := newTestServer(t, false)
	for i := range guessesAPerson * 2 {
		if code := signInAs(t, srv, "student.a@pilot.maple", "PilotPass!"); code != http.StatusOK {
			t.Fatalf("sign-in %d was answered %d", i+1, code)
		}
	}
}

func TestTheLimitOnSignedInPeopleCountsEachPerson(t *testing.T) {
	h := RateLimit(2, time.Minute)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) }))
	call := func(user int64) int {
		req := httptest.NewRequest(http.MethodPost, "/", nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req.WithContext(context.WithValue(req.Context(), userKey{}, User{ID: user})))
		return rec.Code
	}
	for range 2 {
		call(1)
	}
	if first, second := call(1), call(2); first != http.StatusTooManyRequests || second != http.StatusNoContent {
		t.Errorf("the third write was answered %d, and a classmate's first %d", first, second)
	}
}
