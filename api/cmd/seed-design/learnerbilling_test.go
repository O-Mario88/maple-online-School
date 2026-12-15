package main

import (
	"encoding/json"
	"testing"
)

func TestLearnerBillingFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"current": {"plan": "pro", "cycle": "monthly", "renews": "15 Nov 2026", "autoRenew": true},
		"credits": {"balance": 15, "usedThisMonth": 10, "auto": {"on": false, "below": 3, "add": 10}},
		"methods": [
			{"id": "visa", "kind": "card", "label": "Visa ending 4242", "sub": "Expires 08/2028", "primary": true},
			{"id": "mtn", "kind": "mtn", "label": "MTN Mobile Money", "sub": "+256 772 123 456", "primary": false}
		],
		"purchases": [
			{"id": "r-1042", "title": "Pro Study Pass (Monthly)", "amount": 90000, "date": "15 Oct 2026", "method": "Visa ending 4242"},
			{"id": "r-1039", "title": "10 Tutoring Credits", "amount": 45000, "date": "10 Oct 2026", "method": "MTN Mobile Money"}
		],
		"referral": {"reward": 10000, "code": "DANIEL-10K"}
	}`)
	got, err := learnerBillingFromExport(raw)
	if err != nil {
		t.Fatalf("learnerBillingFromExport: %v", err)
	}
	if got.planID != "pro" || got.cycle != "monthly" || !got.autoRenew {
		t.Fatalf("unexpected current plan: %+v", got)
	}
	if got.creditBalance != 15 || got.usedThisMonth != 10 || got.referralCode != "DANIEL-10K" {
		t.Fatalf("unexpected profile: %+v", got)
	}
	if len(got.methods) != 2 || !got.methods[0].primary {
		t.Fatalf("unexpected methods: %+v", got.methods)
	}
	if len(got.purchases) != 2 || got.purchases[0].category != "pass" || got.purchases[1].category != "credits" {
		t.Fatalf("unexpected purchases: %+v", got.purchases)
	}
}
