package main

import (
	"encoding/json"
	"maps"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/schoolplan"
)

const schoolPlanSampleJSON = `{
	"planVersions": [
		{"planId": "launch", "version": "2026-11", "name": "Maple Launch", "priceUGX": 1500000, "learners": 300,
			"allowances": {"liveSessions": 40, "storageGB": 150, "streamingGB": 100}, "effective": "2026-11-01"},
		{"planId": "growth", "version": "2026-11", "name": "Maple Growth", "priceUGX": 3500000, "learners": 700,
			"allowances": {"liveSessions": 100, "storageGB": 300, "streamingGB": 200}, "effective": "2026-11-01"}
	],
	"subscription": {"school": "Riverside High School", "contract": {"planId": "growth", "version": "2026-11"}, "status": "Active",
		"term": {"label": "Term 3, 2026", "start": "2026-09-01", "end": "2026-12-10"}, "renewal": "2026-12-10",
		"learners": {"licensed": 486, "archived": 17, "duplicates": 9, "teachers": 42, "parents": 610},
		"usage": {"liveSessions": 42, "storageGB": 128, "streamingGB": 96},
		"invoices": [{"id": "INV-00312", "period": "Term 3, 2026", "amountUGX": 3500000, "status": "Paid", "issued": "2026-08-25"}],
		"upcoming": {"period": "Term 1, 2027", "amountUGX": 3500000, "due": "2026-12-10"},
		"billing": {"contact": "Mr. James Kato", "email": "accounts@riverside.example", "cycle": "Termly", "method": "Bank transfer", "tin": "1000-2345-67"}}
}`

func schoolPlanSample(t *testing.T) schoolPlanExport {
	t.Helper()
	var x schoolPlanExport
	if err := json.Unmarshal([]byte(schoolPlanSampleJSON), &x); err != nil {
		t.Fatal(err)
	}
	return x
}

func TestTheSampleInvoicesTakeMaplesNumbersAndTermLabels(t *testing.T) {
	x := schoolPlanSample(t)
	inv, err := schoolSampleInvoice(x.Subscription.Invoices[0], "Maple Growth")
	if err != nil {
		t.Fatal(err)
	}
	if inv.number != "INV-20260825-312" || inv.period != "Term 3 2026" || inv.receipt != "RCT-20260901-312-1" {
		t.Errorf("invoice %+v", inv)
	}
	if inv.issued.Format("2006-01-02") != "2026-08-25" || inv.due.Format("2006-01-02") != "2026-09-08" || !inv.paid {
		t.Errorf("dates %+v", inv)
	}
	if _, err := schoolSampleInvoice(sampleSchoolInvoice{ID: "INV-1", Issued: "2026-08-25", AmountUGX: 1, Status: "Paid"}, "Maple Growth"); err == nil {
		t.Error("an invoice number without three digits was accepted")
	}
}

func TestThePageBringsForwardWhatTheRecordsDontCount(t *testing.T) {
	x := schoolPlanSample(t)
	rec := schoolplan.Recorded{TermID: 7, LiveSessions: 5, StoredBytes: 3 << 30}
	rec.Learners.Licensed, rec.Learners.Archived, rec.Learners.Teachers, rec.Learners.Parents = 16, 0, 16, 1
	got := schoolPlanForward(x.Subscription, rec)
	want := map[string]int64{"licensed": 470, "archived": 17, "duplicates": 9, "teachers": 26, "parents": 609,
		"live_sessions": 37, "storage_mb": 125 * 1024, "streaming_mb": 96 * 1024}
	if !maps.Equal(got, want) {
		t.Errorf("brought forward %v, want %v", got, want)
	}
}

func TestTheBillingMethodIsOneMapleTakes(t *testing.T) {
	for label, want := range map[string]string{"Bank transfer": "bank_transfer", "Mobile Money": "mtn_momo", "Card": "card"} {
		if got, err := payMethod(label); err != nil || got != want {
			t.Errorf("%s: %q %v", label, got, err)
		}
	}
	if _, err := payMethod("Cheque"); err == nil {
		t.Error("a cheque was accepted")
	}
}
