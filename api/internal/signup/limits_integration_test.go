package signup

import (
	"fmt"
	"net/http"
	"testing"
)

// Enough people to pass the limits a single person needs; each password is slow to store on purpose.
const classJoining = 25

// A school's computer room shares one address, so a class joining together is not one person trying again and again.
func TestAClassSharingOneConnectionCanJoinTogether(t *testing.T) {
	e := newEnv(t)
	for i := range classJoining {
		address := e.email(t, fmt.Sprintf("class-%d", i))
		code, body := e.post("/api/v1/auth/register/", map[string]any{
			"email": address, "full_name": "A Learner", "country_code": "UG", "password": "Harvest-Moon-42", "role": "teacher"})
		if code != http.StatusCreated {
			t.Fatalf("person %d of %d joining was answered %d %v", i+1, classJoining, code, body)
		}
		if code, body := e.post("/api/v1/auth/activate/", map[string]any{"token": tokenFrom(t, e.mail.to(address)[0])}); code != http.StatusOK {
			t.Fatalf("person %d of %d activating was answered %d %v", i+1, classJoining, code, body)
		}
	}
}

// Anyone may type anyone's address, so one address is sent only a few links. The answer never says so.
func TestOneAddressIsSentOnlyAFewLinks(t *testing.T) {
	e := newEnv(t)
	address := e.email(t, "pestered")
	if code, body := e.post("/api/v1/auth/register/", map[string]any{
		"email": address, "full_name": "Pestered", "country_code": "UG", "password": "Harvest-Moon-42", "role": "teacher"}); code != http.StatusCreated {
		t.Fatalf("register: %d %v", code, body)
	}
	before := len(e.mail.to(address))
	for range linksAnAddress + 3 {
		if code, _ := e.post("/api/v1/auth/forgot-password/", map[string]any{"email": " " + address}); code != http.StatusOK {
			t.Fatalf("asking again was answered %d", code)
		}
	}
	if sent := len(e.mail.to(address)) - before; sent != linksAnAddress {
		t.Errorf("%d links sent, want %d", sent, linksAnAddress)
	}
}
