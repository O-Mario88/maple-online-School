package tutoring

import (
	"context"
	"net/http"
	"strconv"
	"testing"
	"time"
)

// A teacher creates a tutoring session the way they schedule a live class: a group at a time they choose, with a
// price and seats. The learners they add are invited and pay to confirm their place; while the session is open,
// other learners register for the seats left from the teacher's page. Only the teacher's own learners can be added.
func TestATeacherCreatesATutoringSessionThatLearnersJoin(t *testing.T) {
	w, _, store := newPaidWorld(t)
	ctx := context.Background()
	tutor := openTutor(t, w)
	taught := w.Person("student", "", 0)
	stranger := w.Person("student", "", 0)
	walkIn := w.Person("student", "", 0)
	// The teacher tutored this learner before, so they are the teacher's learner.
	if _, err := w.Pool.Exec(ctx, `INSERT INTO tutor_bookings (learner_id, tutor_id, subject, starts_at, minutes, price_minor, currency,
		status, idempotency_key, kind) VALUES ($1, $2, 'Mathematics', now() - interval '7 days', 50, 25000, 'UGX', 'done', 'before', 'slot')`,
		taught, tutor); err != nil {
		t.Fatal(err)
	}

	_, mine := w.Call(tutor, http.MethodGet, "/api/v1/tutoring/sessions/learners/", nil)
	learners, _ := mine["results"].([]any)
	if len(learners) != 1 || learners[0].(map[string]any)["id"] != float64(taught) || learners[0].(map[string]any)["detail"] != "Tutoring" {
		t.Fatalf("the teacher's learners to add: %v", mine)
	}

	now := time.Now().In(kampala)
	at := time.Date(now.Year(), now.Month(), now.Day()+1, 16, 0, 0, 0, kampala) // outside the 9–12 hours
	session := func(learner int64) map[string]any {
		return map[string]any{"title": "Fractions clinic", "mode": "group", "starts_at": at.UTC().Format(time.RFC3339),
			"minutes": 60, "seats": 4, "price_minor": 15000, "open": true, "learners": []int64{learner}}
	}

	if code, _ := w.Call(taught, http.MethodPost, "/api/v1/tutoring/sessions/", session(taught)); code != http.StatusForbidden {
		t.Errorf("a learner can't create one: %d", code)
	}
	if code, res := w.Call(tutor, http.MethodPost, "/api/v1/tutoring/sessions/", session(stranger)); code != http.StatusBadRequest {
		t.Errorf("only the teacher's own learners can be added: %d %v", code, res)
	}
	code, s := w.Call(tutor, http.MethodPost, "/api/v1/tutoring/sessions/", session(taught))
	if code != http.StatusCreated || s["title"] != "Fractions clinic" || s["seats"] != float64(4) || s["seats_left"] != float64(3) {
		t.Fatalf("the session, one seat held by the invited learner: %d %v", code, s)
	}
	if w.Notes(taught, "tutoring") != 1 {
		t.Error("the invited learner is told")
	}
	if code, _ := w.Call(tutor, http.MethodPost, "/api/v1/tutoring/sessions/", session(taught)); code != http.StatusConflict {
		t.Errorf("a second session at the same time clashes: %d", code)
	}

	days, err := OpenDays(ctx, w.Pool, tutor, now, 5)
	if err != nil {
		t.Fatal(err)
	}
	var offered *OpenTime
	for i, x := range days[0].Times {
		if x.StartsAt.Equal(at) {
			offered = &days[0].Times[i]
		}
	}
	if offered == nil || offered.One || offered.GroupSeatsLeft != 3 || offered.Time != "4:00 PM" ||
		offered.Session == nil || *offered.Session != (SessionOffer{Title: "Fractions clinic", PriceMinor: 15000, Minutes: 60}) {
		t.Fatalf("the open session is offered on the teacher's page with its seats left: %+v", days[0].Times)
	}

	code, joined := bookTime(w, walkIn, tutor, "group", at, "walk-in")
	if code != http.StatusAccepted || joined["price_minor"] != float64(15000) || joined["minutes"] != float64(60) || joined["subject"] != "Fractions clinic" {
		t.Fatalf("a learner registers from the page at the session's price and length: %d %v", code, joined)
	}

	_, list := w.Call(taught, http.MethodGet, "/api/v1/tutoring/bookings/", nil)
	var invite map[string]any
	for _, x := range list["results"].([]any) {
		if b := x.(map[string]any); b["status"] == "invited" {
			invite = b
		}
	}
	if invite == nil || invite["price_minor"] != float64(15000) || invite["subject"] != "Fractions clinic" {
		t.Fatalf("the invited learner sees the session waiting for their payment: %v", list)
	}
	id := strconv.FormatInt(int64(invite["id"].(float64)), 10)
	code, paying := w.Call(taught, http.MethodPost, "/api/v1/tutoring/bookings/"+id+"/pay/", momo)
	if code != http.StatusAccepted || paying["status"] != "awaiting_payment" {
		t.Fatalf("the invited learner pays: %d %v", code, paying)
	}
	if err := store.Confirm(ctx, "sandbox", reference(t, w, invite["id"]), true, 15000, "UGX", ""); err != nil {
		t.Fatal(err)
	}
	_, list = w.Call(taught, http.MethodGet, "/api/v1/tutoring/bookings/", nil)
	for _, x := range list["results"].([]any) {
		if b := x.(map[string]any); b["id"] == invite["id"] && b["status"] != "booked" {
			t.Errorf("paid, the place is booked: %v", b)
		}
	}
}
