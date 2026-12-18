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

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const room = "https://meet.google.com/abc-defg-hij"

func newWorld(t *testing.T) (*testkit.World, *dbgen.Queries) {
	w, q, _ := newPaidWorld(t)
	return w, q
}

// newPaidWorld is a world whose tutoring is paid through the sandbox provider, with the store to confirm payments.
func newPaidWorld(t *testing.T) (*testkit.World, *dbgen.Queries, *PostgresStore) {
	w := testkit.New(t)
	signer := media.NewSigner([]byte("media-test-key-media-test-key-1234"), time.Hour)
	store := NewPostgresStore(w.Pool).WithProviders(map[string]finance.Provider{
		"mtn_momo": finance.Sandbox{}, "airtel_money": finance.Sandbox{}, "card": finance.Sandbox{}})
	r := chi.NewRouter()
	NewHandler(store, media.NewPhotoLinks(w.Pool, signer), w.Auth.RequireUser).Mount(r)
	w.Router = r
	// testkit removes this world's bookings, payments, tutor profiles and wallet entries with its people; a broader
	// cleanup here would remove other packages' test data while their tests run.
	return w, dbgen.New(w.Pool), store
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

var momo = map[string]any{"method": "mtn_momo", "phone": "+256772000111"}

func book(w *testkit.World, learner, tutor int64, key string, pay map[string]any) (int, map[string]any) {
	body := map[string]any{"tutor": tutor}
	for k, v := range pay {
		body[k] = v
	}
	return w.CallWithHeaders(learner, http.MethodPost, "/api/v1/tutoring/bookings/", body, map[string]string{"Idempotency-Key": key})
}

// reference is the provider's reference for a booking's latest payment.
func reference(t *testing.T, w *testkit.World, booking any) string {
	t.Helper()
	var ref string
	if err := w.Pool.QueryRow(context.Background(), `SELECT provider_reference FROM tutoring_payments WHERE booking_id = $1 ORDER BY id DESC LIMIT 1`,
		int64(booking.(float64))).Scan(&ref); err != nil {
		t.Fatalf("the payment's reference: %v", err)
	}
	return ref
}

// A learner books a Homework Rescue and pays the tutor's price by mobile money there and then: nothing is taken
// from or held in a Maple wallet, and the session starts only once the provider confirms the payment.
func TestALearnerBooksARescuePaidByMobileMoney(t *testing.T) {
	w, q, store := newPaidWorld(t)
	ctx := context.Background()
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

	for name, pay := range map[string]map[string]any{
		"no payment method": nil,
		"an unknown method": {"method": "bitcoin", "phone": "+256772000111"},
		"no phone number":   {"method": "mtn_momo"},
	} {
		if code, res := book(w, learner, tutor, "k1", pay); code != http.StatusBadRequest {
			t.Errorf("%s: want 400, got %d %v", name, code, res)
		}
	}
	code, b := book(w, learner, tutor, "k2", momo)
	if code != http.StatusAccepted || b["status"] != "awaiting_payment" || b["starts_at"] != nil || b["price_minor"] != float64(8000) {
		t.Fatalf("a booking waits for its payment: %d %v", code, b)
	}
	if code, again := book(w, learner, tutor, "k2", momo); code != http.StatusOK || again["id"] != b["id"] {
		t.Errorf("the same tap again returns the same booking: %d %v", code, again)
	}
	var attempts int
	_ = w.Pool.QueryRow(ctx, `SELECT count(*) FROM tutoring_payments WHERE booking_id = $1`, int64(b["id"].(float64))).Scan(&attempts)
	if attempts != 1 {
		t.Errorf("charged once: %d payment attempts", attempts)
	}
	if w.Notes(tutor, "tutoring") != 0 {
		t.Error("the tutor hears nothing until it is paid")
	}

	ref := reference(t, w, b["id"])
	if err := store.Confirm(ctx, "sandbox", ref, true, 7000, "UGX", ""); !errors.Is(err, finance.ErrMismatch) {
		t.Errorf("a confirmation for the wrong amount: %v", err)
	}
	if err := store.Confirm(ctx, "sandbox", "sbx_not_ours", true, 8000, "UGX", ""); !errors.Is(err, finance.ErrNotFound) {
		t.Errorf("someone else's reference: %v", err)
	}
	for range 2 {
		if err := store.Confirm(ctx, "sandbox", ref, true, 8000, "UGX", ""); err != nil {
			t.Fatalf("confirm: %v", err)
		}
	}
	_, mine := w.Call(learner, http.MethodGet, "/api/v1/tutoring/bookings/", nil)
	paid := mine["results"].([]any)[0].(map[string]any)
	starts, _ := time.Parse(time.RFC3339, fmt.Sprint(paid["starts_at"]))
	if paid["status"] != "booked" || time.Since(starts) > time.Minute || paid["meeting_link"] != room {
		t.Errorf("once paid, the rescue starts now: %v", paid)
	}
	if w.Notes(tutor, "tutoring") != 1 {
		t.Error("the tutor hears about the paid booking, once")
	}
	_, wallet := w.Call(learner, http.MethodGet, "/api/v1/wallet/", nil)
	if wallet["balance_minor"] != float64(0) || len(wallet["entries"].([]any)) != 0 {
		t.Errorf("no money passes through a wallet: %v", wallet)
	}

	// A payment the provider refuses leaves the booking unpaid; the learner can pay again.
	_, failed := book(w, learner, tutor, "k5", momo)
	if err := store.Confirm(ctx, "sandbox", reference(t, w, failed["id"]), false, 8000, "UGX", "Not enough funds"); err != nil {
		t.Fatal(err)
	}
	path := fmt.Sprintf("/api/v1/tutoring/bookings/%d/pay/", int64(failed["id"].(float64)))
	if code, res := w.Call(tutor, http.MethodPost, path, momo); code != http.StatusNotFound {
		t.Errorf("only whoever pays for it pays again: %d %v", code, res)
	}
	if code, res := w.Call(learner, http.MethodPost, path, map[string]any{"method": "airtel_money", "phone": "+256701000111"}); code != http.StatusAccepted || res["status"] != "awaiting_payment" {
		t.Errorf("paying again: %d %v", code, res)
	}
	if code, _ := w.Call(learner, http.MethodPost, path, momo); code != http.StatusConflict {
		t.Errorf("a payment already waiting isn't started twice: %d", code)
	}

	if code, _ := book(w, tutor, tutor, "k3", momo); code != http.StatusForbidden {
		t.Errorf("only learners book a rescue: %d", code)
	}
	if code, _ := book(w, learner, learner, "k4", momo); code != http.StatusNotFound {
		t.Errorf("someone who isn't a tutor can't be booked: %d", code)
	}
	if code, _ := w.Call(learner, http.MethodPost, "/api/v1/tutoring/bookings/", map[string]any{"tutor": tutor, "method": "mtn_momo", "phone": "+256772000111"}); code != http.StatusBadRequest {
		t.Errorf("a booking needs an Idempotency-Key: %d", code)
	}
	if _, theirs := w.Call(tutor, http.MethodGet, "/api/v1/tutoring/bookings/", nil); len(theirs["results"].([]any)) != 1 {
		t.Errorf("the tutor sees only the paid booking: %v", theirs)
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
	w, q, store := newPaidWorld(t)
	ctx := context.Background()
	tutor := tutorFor(t, w, q, "Mathematics")
	child := w.Person("student", "", 0)
	parent := w.Person("parent", "", 0)
	pay := Pay{Method: "airtel_money", Phone: "+256701000111"}
	request := func(key string) (int64, error) {
		return RequestSession(ctx, q, SessionRequest{Payer: parent, Learner: child, Tutor: tutor, Key: key, Pay: pay})
	}
	confirm := func(id int64) {
		t.Helper()
		if err := store.StartCharge(ctx, id); err != nil {
			t.Fatal(err)
		}
		if err := store.Confirm(ctx, "sandbox", reference(t, w, float64(id)), true, 8000, "UGX", ""); err != nil {
			t.Fatal(err)
		}
	}

	first, err := request("r2")
	if err != nil {
		t.Fatal(err)
	}
	if again, err := request("r2"); err != nil || again != first {
		t.Errorf("the same request twice books once: %d %v", again, err)
	}
	if n := w.Notes(tutor, "tutoring_request"); n != 0 {
		t.Errorf("the tutor isn't asked before it is paid: %d", n)
	}
	confirm(first)
	if n := w.Notes(tutor, "tutoring_request"); n != 1 {
		t.Errorf("once paid, the tutor is asked to set a time: %d", n)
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

	// A declined request is cancelled and the money goes back to the number that paid, not into a wallet.
	second, err := request("r3")
	if err != nil {
		t.Fatal(err)
	}
	confirm(second)
	if code, b := w.Call(tutor, http.MethodPost, "/api/v1/tutoring/bookings/"+strconv.FormatInt(second, 10)+"/decline/", nil); code != http.StatusOK || b["status"] != "cancelled" {
		t.Fatalf("the tutor declines: %d %v", code, b)
	}
	var refund, refundRef string
	if err := w.Pool.QueryRow(ctx, `SELECT refund_status, refund_reference FROM tutoring_payments WHERE booking_id = $1 AND status = 'succeeded'`, second).Scan(&refund, &refundRef); err != nil {
		t.Fatal(err)
	}
	if refund != "refunded" || refundRef == "" {
		t.Errorf("refunded through the provider: %s %q", refund, refundRef)
	}
	// Maple's ledger takes the refund out of escrow; the provider's fee stays an expense.
	if got := ledgerBalances(t, w, second); got["2130"] != 0 || got["1010"] != -240 || got["5030"] != 240 || got["2120"] != 0 {
		t.Errorf("the declined session's ledger: %v", got)
	}
	if _, wallet := w.Call(parent, http.MethodGet, "/api/v1/wallet/", nil); wallet["balance_minor"] != float64(0) {
		t.Errorf("nothing goes into the wallet: %v", wallet)
	}

	// A session paid from the wallet before this change is refunded to the wallet, the way it was paid.
	old, err := q.CreateSessionRequest(ctx, dbgen.CreateSessionRequestParams{LearnerID: child, TutorID: tutor, Subject: "Mathematics", Minutes: 15,
		PriceMinor: 8000, Currency: "UGX", IdempotencyKey: "legacy", PayerID: pgtype.Int8{Int64: parent, Valid: true}})
	if err != nil {
		t.Fatal(err)
	}
	if err := q.AddWalletEntry(ctx, dbgen.AddWalletEntryParams{UserID: parent, AmountMinor: -8000, Currency: "UGX", Kind: "booking", Reference: "TUTOR-LEGACY"}); err != nil {
		t.Fatal(err)
	}
	if code, _ := w.Call(tutor, http.MethodPost, "/api/v1/tutoring/bookings/"+strconv.FormatInt(old, 10)+"/decline/", nil); code != http.StatusOK {
		t.Fatalf("declining a wallet-paid request: %d", code)
	}
	if _, wallet := w.Call(parent, http.MethodGet, "/api/v1/wallet/", nil); wallet["balance_minor"] != float64(0) {
		t.Errorf("the wallet-paid session goes back to the wallet: %v", wallet)
	}
}

// ledgerBalances is the debit-minus-credit balance per account of Maple's ledger entries for a booking.
func ledgerBalances(t *testing.T, w *testkit.World, booking int64) map[string]int64 {
	t.Helper()
	rows, err := w.Pool.Query(context.Background(), `SELECT l.account_code, sum(l.debit_minor - l.credit_minor)::bigint
		FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
		WHERE e.source_type = 'tutoring_booking' AND e.source_id = $1 GROUP BY l.account_code`, strconv.FormatInt(booking, 10))
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	out := map[string]int64{}
	for rows.Next() {
		var code string
		var n int64
		if err := rows.Scan(&code, &n); err != nil {
			t.Fatal(err)
		}
		out[code] = n
	}
	return out
}

func TestTutoringMoneyIsHeldInEscrowUntilTheSessionIsDelivered(t *testing.T) {
	w, q, store := newPaidWorld(t)
	ctx := context.Background()
	tutor := tutorFor(t, w, q, "Mathematics")
	learner := w.Person("student", "", 0)
	_, b := book(w, learner, tutor, "esc1", momo)
	id := int64(b["id"].(float64))
	if got := ledgerBalances(t, w, id); len(got) != 0 {
		t.Errorf("nothing posts before the money arrives: %v", got)
	}
	if err := store.Confirm(ctx, "sandbox", reference(t, w, b["id"]), true, 8000, "UGX", ""); err != nil {
		t.Fatal(err)
	}
	// UGX 8,000 by mobile money: a 3% fee of 240 leaves 7,760, held until the session is delivered.
	if got := ledgerBalances(t, w, id); got["1010"] != 7_760 || got["2130"] != -7_760 || len(got) != 2 {
		t.Errorf("paid money waits in escrow: %v", got)
	}
	if n, err := store.PostDelivered(ctx, time.Now()); err != nil || n != 0 {
		t.Errorf("a rescue still running isn't delivered: %d %v", n, err)
	}
	later := time.Now().Add(time.Hour)
	if n, err := store.PostDelivered(ctx, later); err != nil || n < 1 {
		t.Fatalf("the finished rescue is delivered: %d %v", n, err)
	}
	got := ledgerBalances(t, w, id)
	if got["2130"] != 0 || got["2120"] != -5_820 || got["4030"] != -1_940 {
		t.Errorf("delivery splits the net 75/25: %v", got)
	}
	var teacher int64
	if err := w.Pool.QueryRow(ctx, `SELECT l.entity_id FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
		WHERE e.source_type = 'tutoring_booking' AND e.source_id = $1 AND l.account_code = '2120'`, strconv.FormatInt(id, 10)).Scan(&teacher); err != nil || teacher != tutor {
		t.Errorf("the payable is the tutor's: %d %v", teacher, err)
	}
	if _, err := store.PostDelivered(ctx, later); err != nil {
		t.Fatal(err)
	}
	if again := ledgerBalances(t, w, id); again["2120"] != -5_820 {
		t.Errorf("a second run posts nothing more: %v", again)
	}
	// The tutor hears, once, that the money left escrow (Edwin, 17 Dec 2026: Escrow Release Notifications).
	if n := w.Notes(tutor, "teacher_escrow"); n != 1 {
		t.Errorf("escrow release notes: want 1, got %d", n)
	}
}
