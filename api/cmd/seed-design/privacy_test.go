package main

import (
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
)

const privacySampleJSON = `{"security": {
	"NOW": "2026-10-26T12:12:00Z",
	"requestStats": [
		{"label": "Total Requests", "value": "128", "delta": "32%"},
		{"label": "Pending", "value": "28", "delta": "12%"},
		{"label": "Rejected", "value": "6", "delta": "50%", "down": true, "good": true}
	],
	"requestTabs": [{"label": "All Requests", "count": 128}, {"label": "Export Requests", "count": 45, "type": "Export"}, {"label": "Other", "count": 15}],
	"requestTenants": ["Green Valley Academy", "Maple Platform"],
	"scopeInfo": {"Personal Profile": "Basic account information", "Communications": "Messages and support tickets", "Payment History": "Invoices, receipts and refunds"}
}}`

func TestTheSampleRegisterIsReadWithItsFiguresTenantsAndScopeInOrder(t *testing.T) {
	p, err := privacyFromExport(commandPagesWith(privacySampleJSON))
	if err != nil {
		t.Fatal(err)
	}
	if !p.now.Equal(time.Date(2026, 10, 26, 12, 12, 0, 0, time.UTC)) {
		t.Errorf("moment %v", p.now)
	}
	if p.figures["total"] != 128 || p.figures["pending"] != 28 || p.figures["rejected"] != 6 || p.figures["tab:export"] != 45 || p.figures["tab:other"] != 15 {
		t.Errorf("figures %v", p.figures)
	}
	if p.changes["total"] != 32 || p.changes["rejected"] != -50 {
		t.Errorf("changes %v; want a fall as a negative change", p.changes)
	}
	if len(p.tenants) != 2 || p.tenants[1] != "Maple Platform" {
		t.Errorf("tenants %v", p.tenants)
	}
	if len(p.scopes) != 3 || p.scopes[0].Item != "Personal Profile" || p.scopes[2].Item != "Payment History" || p.scopes[1].Info != "Messages and support tickets" {
		t.Errorf("scope %v; want the sample's order", p.scopes)
	}
}

func TestTheRegisterBringsForwardWhatItsRecordsDontCount(t *testing.T) {
	p, err := privacyFromExport(commandPagesWith(privacySampleJSON))
	if err != nil {
		t.Fatal(err)
	}
	records := command.PrivacyPage{Figures: map[string]int64{"total": 12, "pending": 5, "rejected": 1}, Tabs: map[string]int64{"export": 5}}
	fwd := p.forward(records)
	if fwd["total"] != 116 || fwd["pending"] != 23 || fwd["rejected"] != 5 || fwd["tab:export"] != 40 || fwd["tab:other"] != 15 {
		t.Errorf("brought forward %v", fwd)
	}
	if fwd["change:rejected"] != -50 || fwd[command.PrivacyCountedAt] != p.now.Unix() {
		t.Errorf("changes and moment %v", fwd)
	}
}
