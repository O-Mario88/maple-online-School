package main

import (
	"testing"
	"time"
)

// The seeded batches add up to the mockup's December: UGX 125M gross, 3M fees, 2M refunds and 120M expected, of
// which 109.8M reached the bank and 10M waits; eight batches reconciled, two pending and two with a difference
// (–250,000 and +50,000, –200,000 net).
func TestTheSeededSettlementsAreTheMockupsDecember(t *testing.T) {
	var gross, fees, refunds, expected, deposits, pending, variance int64
	var reconciled, waiting, exceptions int
	for _, s := range sampleSettlements() {
		gross, fees, refunds, expected = gross+s.Gross, fees+s.Fees, refunds+s.Refunds, expected+s.expected()
		switch {
		case s.Deposit == nil:
			pending += s.expected()
			waiting++
		case *s.Deposit == s.expected():
			deposits += *s.Deposit
			reconciled++
		default:
			deposits += *s.Deposit
			variance += *s.Deposit - s.expected()
			exceptions++
		}
	}
	got := []int64{gross, fees, refunds, expected, deposits, pending, variance}
	want := []int64{125_000_000, 3_000_000, 2_000_000, 120_000_000, 109_800_000, 10_000_000, -200_000}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("figure %d: got %d, want %d", i, got[i], want[i])
		}
	}
	if reconciled != 8 || waiting != 2 || exceptions != 2 {
		t.Errorf("reconciled %d, pending %d, exceptions %d", reconciled, waiting, exceptions)
	}
	if first := sampleSettlements()[0]; first.ref() != "ST-1042" || first.Provider != "MTN MoMo" {
		t.Errorf("the newest batch: %+v", first)
	}
	for _, p := range []struct{ provider, clearing string }{{"MTN MoMo", "1010"}, {"Airtel Money", "1010"}, {"Flutterwave", "1020"}, {"Stripe", "1020"}} {
		if c := clearingOf(p.provider); c != p.clearing {
			t.Errorf("%s waits in %s, not %s", p.provider, c, p.clearing)
		}
	}
}

func TestASeededBatchIsNeverMadeOrMatchedInTheFuture(t *testing.T) {
	now := time.Date(2026, time.December, 14, 1, 21, 0, 0, time.UTC)
	yesterday := time.Date(2026, time.December, 13, 0, 0, 0, 0, time.UTC)
	created, matched := settlementTimes(yesterday, now)
	if created.After(now) || matched.After(now) || !matched.After(created) {
		t.Fatalf("created %v, matched %v, now %v: both must be past, matched after created", created, matched, now)
	}
	older := time.Date(2026, time.December, 2, 0, 0, 0, 0, time.UTC)
	created, matched = settlementTimes(older, now)
	if want := time.Date(2026, time.December, 3, 6, 0, 0, 0, time.UTC); !created.Equal(want) || !matched.Equal(want.Add(3*time.Hour)) {
		t.Fatalf("an older batch is made at 9am Kampala the next day and matched at noon, got %v and %v", created, matched)
	}
	// A month's last day is batched and matched that evening, before the month closes.
	monthEnd := time.Date(2026, time.October, 31, 0, 0, 0, 0, time.UTC)
	created, matched = settlementTimes(monthEnd, now)
	if want := monthEnd.Add(16 * time.Hour); !created.Equal(want) || !matched.Equal(want.Add(3*time.Hour)) {
		t.Fatalf("a month's last batch stays in its month, got %v and %v", created, matched)
	}
}
