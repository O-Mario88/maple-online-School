package signup

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"
)

// visit makes a journey as the app reports one and removes it after the test.
func (e env) visit(t *testing.T) string {
	t.Helper()
	id := fmt.Sprintf("00000000-0000-4000-9000-%012x", time.Now().UnixNano()&0xffffffffffff)
	if _, err := e.w.Pool.Exec(t.Context(), `INSERT INTO signup_journeys (id) VALUES ($1)`, id); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = e.w.Pool.Exec(context.Background(), `DELETE FROM signup_journeys WHERE id = $1`, id)
	})
	return id
}

func (e env) journey(t *testing.T, id string) (step string, user *int64, completed bool) {
	t.Helper()
	if err := e.w.Pool.QueryRow(t.Context(), `SELECT step, user_id, completed_at IS NOT NULL FROM signup_journeys WHERE id = $1`, id).Scan(&step, &user, &completed); err != nil {
		t.Fatal(err)
	}
	return step, user, completed
}

func TestAnAccountFinishesTheVisitItCameFrom(t *testing.T) {
	e := newEnv(t)
	visit, addr := e.visit(t), e.email(t, "visitor")
	body := map[string]any{"email": addr, "full_name": "New Visitor", "country_code": "UG", "password": strong, "role": "teacher", "journey": visit}
	if code, res := e.post("/api/v1/auth/register/", body); code != http.StatusCreated {
		t.Fatalf("register: %d %v", code, res)
	}
	if step, user, completed := e.journey(t, visit); step != "email_verification" || user == nil || completed {
		t.Errorf("the visit waits for the address: %q %v %v", step, user, completed)
	}
	token := tokenFrom(t, e.mail.to(addr)[0])
	if code, res := e.post("/api/v1/auth/activate/", map[string]any{"token": token}); code != http.StatusOK {
		t.Fatalf("activate: %d %v", code, res)
	}
	if step, _, completed := e.journey(t, visit); step != "" || !completed {
		t.Errorf("confirming the address finishes it: %q %v", step, completed)
	}
	body["email"], body["journey"] = e.email(t, "odd"), "not a visit"
	if code, res := e.post("/api/v1/auth/register/", body); code != http.StatusCreated {
		t.Errorf("an id the app didn't make never stops a sign-up: %d %v", code, res)
	}
}

func TestAnUnder18LearnersVisitWaitsForTheGuardian(t *testing.T) {
	e := consentEnv(t)
	visit, addr := e.visit(t), e.email(t, "young")
	dob := time.Now().AddDate(-12, 0, 0).Format(time.DateOnly)
	code, made := e.post("/api/v1/auth/register/", map[string]any{"email": addr, "full_name": "Joseph Young", "country_code": "UG", "password": strong, "role": "student", "date_of_birth": dob, "journey": visit})
	if code != http.StatusCreated {
		t.Fatalf("register: %d %v", code, made)
	}
	if code, res := e.post("/api/v1/auth/activate/", map[string]any{"token": tokenFrom(t, e.mail.to(addr)[0])}); code != http.StatusOK {
		t.Fatalf("activate: %d %v", code, res)
	}
	if step, _, completed := e.journey(t, visit); step != "guardian_consent" || completed {
		t.Errorf("the visit waits for the guardian: %q %v", step, completed)
	}
	token := e.ask(t, int64(made["id"].(float64)), e.email(t, "guardian"))
	if code, res := e.w.Call(0, http.MethodPost, askGuardianPath+token+"/decision/", map[string]any{"agree": true, "guardian_name": "Grace Nakato"}); code != http.StatusOK {
		t.Fatalf("agree: %d %v", code, res)
	}
	if step, _, completed := e.journey(t, visit); step != "" || !completed {
		t.Errorf("the guardian's yes finishes it: %q %v", step, completed)
	}
}
