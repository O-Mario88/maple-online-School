package finance

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// recordCash records cash on the invoice as the headteacher, with its own Idempotency-Key.
func (s school) recordCash(invoice, amount int64, key string, confirm bool) (int, map[string]any) {
	body := map[string]any{"invoice": invoice, "amount_minor": amount, "method": "cash"}
	if confirm {
		body["confirm_duplicate"] = true
	}
	return s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", body, map[string]string{"Idempotency-Key": key})
}

func (s school) payments(t *testing.T, invoice int64) int {
	t.Helper()
	var n int
	if err := s.w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM fin_payments WHERE invoice_id = $1 AND status = 'successful'`, invoice).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestAnIdenticalPaymentSoonAfterNeedsConfirming(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t)
	code, first := s.recordCash(invoice, 1000, "cash-a", false)
	if code != http.StatusCreated {
		t.Fatalf("first payment: %d %v", code, first)
	}
	receipt := first["receipt_number"].(string)

	code, dup := s.recordCash(invoice, 1000, "cash-b", false)
	if code != http.StatusConflict || dup["code"] != "possible_duplicate" {
		t.Fatalf("the same amount again is held for confirmation: %d %v", code, dup)
	}
	if detail, _ := dup["detail"].(string); !strings.Contains(detail, receipt) || !strings.Contains(detail, "UGX 1,000") {
		t.Errorf("the message names the earlier receipt and amount: %q", detail)
	}
	if dup["receipt_number"] != receipt || dup["recorded_at"] == nil {
		t.Errorf("the answer carries the earlier receipt and when it was taken: %v", dup)
	}
	if n := s.payments(t, invoice); n != 1 {
		t.Errorf("nothing more is recorded until confirmed, got %d payments", n)
	}

	code, again := s.recordCash(invoice, 1000, "cash-a", false)
	if code/100 != 2 || testkit.ID(again) != testkit.ID(first) {
		t.Errorf("a repeat of the first request gets the first payment, not a question: %d %v", code, again)
	}

	code, second := s.recordCash(invoice, 1000, "cash-c", true)
	if code != http.StatusCreated || testkit.ID(second) == testkit.ID(first) {
		t.Fatalf("a confirmed second payment is recorded: %d %v", code, second)
	}
	if n := s.payments(t, invoice); n != 2 {
		t.Errorf("two payments after confirming, got %d", n)
	}
}

func TestADifferentAmountIsNotQuestioned(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t)
	if code, res := s.recordCash(invoice, 1000, "amount-a", false); code != http.StatusCreated {
		t.Fatalf("first: %d %v", code, res)
	}
	if code, res := s.recordCash(invoice, 2000, "amount-b", false); code != http.StatusCreated {
		t.Errorf("another amount is recorded at once: %d %v", code, res)
	}
}

func TestTheSameAmountAfterTwoMinutesIsNotQuestioned(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t)
	start := time.Now()
	s.store.now = func() time.Time { return start }
	if code, res := s.recordCash(invoice, 1000, "later-a", false); code != http.StatusCreated {
		t.Fatalf("first: %d %v", code, res)
	}
	s.store.now = func() time.Time { return start.Add(duplicateWindow - time.Second) }
	if code, res := s.recordCash(invoice, 1000, "later-b", false); code != http.StatusConflict {
		t.Errorf("just inside the window it is questioned: %d %v", code, res)
	}
	s.store.now = func() time.Time { return start.Add(duplicateWindow + time.Second) }
	if code, res := s.recordCash(invoice, 1000, "later-c", false); code != http.StatusCreated {
		t.Errorf("after the window it is recorded at once: %d %v", code, res)
	}
}

func TestIdenticalPaymentsArrivingTogetherRecordOnce(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t)
	pair, err := s.w.Tokens.IssuePair(s.bursar)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(map[string]any{"invoice": invoice, "amount_minor": 1000, "method": "cash"})
	const entries = 4
	codes := make([]int, entries)
	var wg sync.WaitGroup
	for i := range entries {
		wg.Add(1)
		go func() {
			defer wg.Done()
			// Two bursars, or two devices, each with its own key: the server can't tell them apart by key.
			req := httptest.NewRequest(http.MethodPost, "/api/v1/finance/payments/", bytes.NewReader(raw))
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("Authorization", "Bearer "+pair.Access)
			req.Header.Set("Idempotency-Key", fmt.Sprintf("together-%d", i))
			rec := httptest.NewRecorder()
			s.w.Router.ServeHTTP(rec, req)
			codes[i] = rec.Code
		}()
	}
	wg.Wait()
	created, held := 0, 0
	for _, code := range codes {
		switch code {
		case http.StatusCreated:
			created++
		case http.StatusConflict:
			held++
		}
	}
	if created != 1 || held != entries-1 {
		t.Errorf("one entry is recorded and the rest are held for confirmation, got codes %v", codes)
	}
	if n := s.payments(t, invoice); n != 1 {
		t.Errorf("identical entries arriving together record one payment, got %d", n)
	}
}
