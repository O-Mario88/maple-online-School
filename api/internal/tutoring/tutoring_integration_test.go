package tutoring

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const room = "https://meet.google.com/abc-defg-hij"

func newWorld(t *testing.T) (*testkit.World, *dbgen.Queries) {
	w := testkit.New(t)
	signer := media.NewSigner([]byte("media-test-key-media-test-key-1234"), time.Hour)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool), media.NewPhotoLinks(w.Pool, signer), w.Auth.RequireUser).Mount(r)
	w.Router = r
	// Runs before testkit removes the people (cleanups run last-first).
	t.Cleanup(func() {
		ctx := context.Background()
		people := `(SELECT id FROM accounts_user WHERE email LIKE '%@testkit.test')`
		for _, q := range []string{
			`DELETE FROM tutor_reviews WHERE booking_id IN (SELECT id FROM tutor_bookings WHERE learner_id IN ` + people + `)`,
			`DELETE FROM tutor_bookings WHERE learner_id IN ` + people,
			`DELETE FROM tutor_profiles WHERE user_id IN ` + people,
			`DELETE FROM wallet_entries WHERE user_id IN ` + people,
		} {
			_, _ = w.Pool.Exec(ctx, q)
		}
	})
	return w, dbgen.New(w.Pool)
}

func tutorFor(t *testing.T, w *testkit.World, q *dbgen.Queries, subject string) int64 {
	t.Helper()
	tutor := w.Person("teacher", "", 0)
	err := q.UpsertTutorProfile(context.Background(), dbgen.UpsertTutorProfileParams{
		UserID: tutor, Subject: subject, Short: "Math", Levels: "Primary – O-Level", PriceMinor: 8000, Currency: "UGX",
		SessionMinutes: 15, MeetingLink: room, Available: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	return tutor
}

func book(w *testkit.World, learner, tutor int64, key string) (int, map[string]any) {
	return w.CallWithHeaders(learner, http.MethodPost, "/api/v1/tutoring/bookings/", map[string]any{"tutor": tutor}, map[string]string{"Idempotency-Key": key})
}

func TestALearnerBooksARescueFromTheirWallet(t *testing.T) {
	w, q := newWorld(t)
	tutor := tutorFor(t, w, q, "Mathematics")
	learner := w.Person("student", "", 0)

	_, list := w.Call(learner, http.MethodGet, "/api/v1/tutoring/tutors/", nil)
	var found map[string]any
	for _, x := range list["results"].([]any) {
		if row := x.(map[string]any); row["id"] == float64(tutor) {
			found = row
		}
	}
	if found == nil || found["price_minor"] != float64(8000) || found["minutes"] != float64(15) || found["reviews"] != float64(0) {
		t.Fatalf("the tutor is listed with price and length: %v", found)
	}

	if code, res := book(w, learner, tutor, "k1"); code != http.StatusPaymentRequired {
		t.Errorf("an empty wallet can't pay: %d %v", code, res)
	}
	if err := q.AddWalletEntry(context.Background(), dbgen.AddWalletEntryParams{UserID: learner, AmountMinor: 42000, Currency: "UGX", Kind: "topup", Reference: "TEST"}); err != nil {
		t.Fatal(err)
	}
	code, b := book(w, learner, tutor, "k2")
	if code != http.StatusCreated || b["subject"] != "Mathematics" || b["minutes"] != float64(15) || b["price_minor"] != float64(8000) || b["meeting_link"] != room {
		t.Fatalf("book a rescue: %d %v", code, b)
	}
	starts, _ := time.Parse(time.RFC3339, b["starts_at"].(string))
	if time.Since(starts) > time.Minute || time.Until(starts) > time.Minute {
		t.Errorf("a rescue starts now: %v", starts)
	}
	if code, again := book(w, learner, tutor, "k2"); code != http.StatusOK || again["id"] != b["id"] {
		t.Errorf("the same tap again returns the same booking: %d %v", code, again)
	}
	_, wallet := w.Call(learner, http.MethodGet, "/api/v1/wallet/", nil)
	if wallet["balance_minor"] != float64(34000) {
		t.Errorf("charged once: %v", wallet)
	}
	if w.Notes(tutor, "tutoring") != 1 {
		t.Error("the tutor hears about the booking")
	}
	if code, _ := book(w, tutor, tutor, "k3"); code != http.StatusForbidden {
		t.Errorf("only learners book a rescue: %d", code)
	}
	if code, _ := book(w, learner, learner, "k4"); code != http.StatusNotFound {
		t.Errorf("someone who isn't a tutor can't be booked: %d", code)
	}
	if code, _ := w.Call(learner, http.MethodPost, "/api/v1/tutoring/bookings/", map[string]any{"tutor": tutor}); code != http.StatusBadRequest {
		t.Errorf("a booking needs an Idempotency-Key: %d", code)
	}
	for who, user := range map[string]int64{"learner": learner, "tutor": tutor} {
		if _, mine := w.Call(user, http.MethodGet, "/api/v1/tutoring/bookings/", nil); len(mine["results"].([]any)) != 1 {
			t.Errorf("the %s sees the booking: %v", who, mine)
		}
	}
}

func TestATutorsRatingComesFromReviews(t *testing.T) {
	w, q := newWorld(t)
	tutor := tutorFor(t, w, q, "Science")
	ctx := context.Background()
	for i, rating := range []int32{5, 4} {
		learner := w.Person("student", "", 0)
		id, err := q.CreateBooking(ctx, dbgen.CreateBookingParams{LearnerID: learner, TutorID: tutor, Subject: "Science",
			StartsAt: pgtype.Timestamptz{Time: time.Now().Add(-time.Hour), Valid: true}, Minutes: 15, PriceMinor: 8000, Currency: "UGX", IdempotencyKey: "r" + strconv.Itoa(i)})
		if err != nil {
			t.Fatal(err)
		}
		if err := q.AddReview(ctx, dbgen.AddReviewParams{BookingID: id, Rating: rating}); err != nil {
			t.Fatal(err)
		}
	}
	_, list := w.Call(tutor, http.MethodGet, "/api/v1/tutoring/tutors/?subject=Science", nil)
	for _, x := range list["results"].([]any) {
		if row := x.(map[string]any); row["id"] == float64(tutor) {
			if row["rating"] != 4.5 || row["reviews"] != float64(2) {
				t.Errorf("4.5 from two reviews: %v", row)
			}
			return
		}
	}
	t.Errorf("the tutor is listed for Science: %v", list)
}

func TestAParentBooksATutorForTheirChildAndTheTutorSchedulesIt(t *testing.T) {
	w, q := newWorld(t)
	ctx := context.Background()
	tutor := tutorFor(t, w, q, "Mathematics")
	child := w.Person("student", "", 0)
	parent := w.Person("parent", "", 0)
	request := func(key string) (int64, error) {
		return RequestSession(ctx, q, SessionRequest{Payer: parent, Learner: child, Tutor: tutor, Key: key})
	}
	balance := func() float64 {
		_, wallet := w.Call(parent, http.MethodGet, "/api/v1/wallet/", nil)
		return wallet["balance_minor"].(float64)
	}

	var short Shortfall
	if _, err := request("r1"); !errors.As(err, &short) || short.Balance != 0 || short.Price != 8000 {
		t.Fatalf("an empty wallet can't pay: %v", err)
	}
	if err := q.AddWalletEntry(ctx, dbgen.AddWalletEntryParams{UserID: parent, AmountMinor: 20000, Currency: "UGX", Kind: "topup", Reference: "TEST"}); err != nil {
		t.Fatal(err)
	}
	first, err := request("r2")
	if err != nil {
		t.Fatal(err)
	}
	if again, err := request("r2"); err != nil || again != first {
		t.Errorf("the same request twice books once: %d %v", again, err)
	}
	if balance() != 12000 {
		t.Errorf("the parent's wallet pays, once: %v", balance())
	}
	if n := w.Notes(tutor, "tutoring_request"); n != 1 {
		t.Errorf("the tutor is asked to set a time: %d", n)
	}
	for _, who := range []int64{parent, child, tutor} {
		_, list := w.Call(who, http.MethodGet, "/api/v1/tutoring/bookings/", nil)
		found := false
		for _, x := range list["results"].([]any) {
			if b := x.(map[string]any); b["id"] == float64(first) {
				found = b["status"] == "requested" && b["starts_at"] == nil
			}
		}
		if !found {
			t.Errorf("%d sees the request, waiting for a time: %v", who, list)
		}
	}

	path := "/api/v1/tutoring/bookings/" + strconv.FormatInt(first, 10)
	when := time.Now().Add(48 * time.Hour).UTC().Truncate(time.Minute)
	if code, _ := w.Call(parent, http.MethodPost, path+"/schedule/", map[string]any{"starts_at": when}); code != http.StatusNotFound {
		t.Errorf("only the tutor schedules: %d", code)
	}
	if code, _ := w.Call(tutor, http.MethodPost, path+"/schedule/", map[string]any{"starts_at": time.Now().Add(-time.Hour)}); code != http.StatusBadRequest {
		t.Errorf("not in the past: %d", code)
	}
	code, b := w.Call(tutor, http.MethodPost, path+"/schedule/", map[string]any{"starts_at": when})
	got, _ := time.Parse(time.RFC3339, fmt.Sprint(b["starts_at"]))
	if code != http.StatusOK || b["status"] != "booked" || !got.Equal(when) {
		t.Fatalf("the tutor sets the time: %d %v", code, b)
	}
	if code, _ := w.Call(tutor, http.MethodPost, path+"/schedule/", map[string]any{"starts_at": when}); code != http.StatusConflict {
		t.Errorf("a scheduled session isn't scheduled again: %d", code)
	}
	for _, who := range []int64{parent, child} {
		if n := w.Notes(who, "tutoring"); n != 1 {
			t.Errorf("%d is told the time: %d", who, n)
		}
	}

	// A declined request is cancelled and the parent refunded in full.
	second, err := request("r3")
	if err != nil || balance() != 4000 {
		t.Fatalf("a second request: %v %v", err, balance())
	}
	if code, b := w.Call(tutor, http.MethodPost, "/api/v1/tutoring/bookings/"+strconv.FormatInt(second, 10)+"/decline/", nil); code != http.StatusOK || b["status"] != "cancelled" {
		t.Fatalf("the tutor declines: %d %v", code, b)
	}
	if balance() != 12000 {
		t.Errorf("refunded in full: %v", balance())
	}
}
