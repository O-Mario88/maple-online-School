package main

import (
	"encoding/json"
	"testing"
	"time"
)

const sampleBillingRecords = `{
  "today": "31 Oct 2026",
  "credits": {"balance": 75000},
  "methods": [
    {"id": "visa", "kind": "card", "label": "Visa ending 4242", "sub": "Expires 08/2028", "primary": true},
    {"id": "mtn", "kind": "mtn", "label": "MTN Mobile Money", "sub": "+256 772 123 456", "primary": false},
    {"id": "airtel", "kind": "airtel", "label": "Airtel Money", "sub": "+256 701 987 654", "primary": false}
  ],
  "purchases": [
    {"id": "r-1042", "title": "Pro Study Pass (Monthly)", "amount": 90000, "date": "15 Oct 2026", "method": "Visa ending 4242"},
    {"id": "r-1039", "title": "Study Credits top-up", "amount": 50000, "date": "10 Oct 2026", "method": "MTN Mobile Money"},
    {"id": "r-1017", "title": "Study Credits top-up", "amount": 20000, "date": "2 Sep 2026", "method": "MTN Mobile Money"}
  ]
}`

func TestTheSampleLearnersMethodsAndTopUpsBecomeTheirRecords(t *testing.T) {
	today := time.Date(2026, 12, 10, 0, 0, 0, 0, seedZone)
	r, err := billingRecordsFromExport(json.RawMessage(sampleBillingRecords), today)
	if err != nil {
		t.Fatal(err)
	}
	if len(r.Methods) != 3 {
		t.Fatalf("every saved method: %+v", r.Methods)
	}
	card, mtn := r.Methods[0], r.Methods[1]
	if card.Kind != "card" || card.Brand != "Visa" || card.Last4 != "4242" || card.Expiry != "08/2028" || !card.Primary || card.Phone != "" {
		t.Fatalf("the card, primary as the sample has it: %+v", card)
	}
	if mtn.Kind != "mtn" || mtn.Phone != "+256772123456" || mtn.Primary {
		t.Fatalf("a number in +256 form: %+v", mtn)
	}
	if len(r.TopUps) != 2 {
		t.Fatalf("only the Study Credits top-ups: %+v", r.TopUps)
	}
	// The sample's day is 31 Oct; today is 40 days later, so each top-up moves 40 days on.
	first := r.TopUps[0]
	if first.Ref != "design-r-1039" || first.Amount != 50000 || first.Method != "mtn_momo" || first.Phone != "+256772123456" ||
		!first.At.Equal(time.Date(2026, 11, 19, 12, 0, 0, 0, seedZone)) {
		t.Fatalf("a top-up paid by the saved number, on its moved day: %+v", first)
	}
	// What the purchases add up to (70,000) falls short of the sample's balance; the rest is brought forward.
	if r.BroughtForward != 5000 {
		t.Fatalf("the balance the top-ups don't explain: %d", r.BroughtForward)
	}
}

func TestASampleTopUpByAnUnsavedMethodIsRefused(t *testing.T) {
	raw := `{"today": "31 Oct 2026", "credits": {"balance": 0}, "methods": [],
	  "purchases": [{"id": "r-1", "title": "Study Credits top-up", "amount": 50000, "date": "10 Oct 2026", "method": "MTN Mobile Money"}]}`
	if _, err := billingRecordsFromExport(json.RawMessage(raw), time.Now()); err == nil {
		t.Fatal("a top-up paid by a number the sample doesn't save")
	}
}
