package main

import (
	"testing"
	"time"
)

const payrollSample = `{"platformFinance": {"corporate": {
	"TODAY": "2026-10-31",
	"preparer": "Grace Nankya",
	"staff": [
		{"id": "MPL-0012", "name": "Naome Auma", "department": "Product & Technology", "employment": "Permanent", "country": "UG", "gross": 12500000,
		 "history": [{"effective": "2026-01-01", "gross": 12500000, "reason": "Annual review 2026"}], "photo": {"$asset": "assets/images/mock/sq-face-aisha.png"}},
		{"id": "MPL-0089", "name": "Samuel Lutaaya", "department": "IT & Infrastructure", "employment": "Contract", "country": "UG", "gross": 8400000,
		 "history": [{"effective": "2026-01-01", "gross": 7000000, "reason": "Annual review 2026"}], "photo": {"$asset": "assets/images/mock/pp-michael.png"}}
	],
	"previousGross": {"MPL-0012": 12500000, "MPL-0089": 7000000},
	"payTotals": {"employees": 251, "gross": 328000000},
	"runs": [
		{"period": "Oct 2026", "label": "Oct 2026 Payroll", "amount": 381280000, "preparedBy": "Grace Nankya", "approvals": ["Denis Okello", "Samuel Mugisha (CFO)"], "status": "Approved"},
		{"period": "Nov 2026", "label": "Nov 2026 Payroll (Draft)", "amount": 384900000, "preparedBy": "Grace Nankya", "approvals": [], "status": "Draft"},
		{"period": "Dec 2026 Bonus", "label": "Year-End Bonus (Dec)", "amount": 84000000, "preparedBy": "Grace Nankya", "approvals": [], "status": "Draft"}
	]
}}}`

func TestTheSamplePayrollBecomesMaplesStaffAndRuns(t *testing.T) {
	now := time.Date(2026, 12, 8, 9, 0, 0, 0, time.UTC)
	p, err := payrollFromExport(commandPagesWith(payrollSample), now)
	if err != nil {
		t.Fatal(err)
	}
	if len(p.staff) != 2 {
		t.Fatalf("both sample staff: %+v", p.staff)
	}
	s := p.staff[1]
	if s.Ref != "MPL-0089" || s.Employment != "contract" || s.GrossUGX != 8_400_000 || s.Department != "IT & Infrastructure" ||
		s.Photo != "staff/mpl-0089.png" || p.pictures["staff/mpl-0089.png"] != "assets/images/mock/pp-michael.png" {
		t.Errorf("a member of staff, their photo stored under their ref: %+v", s)
	}
	if len(s.History) != 1 || s.History[0].EffectiveOn != "2026-01-01" || s.History[0].GrossUGX != 7_000_000 || s.History[0].Reason != "Annual review 2026" {
		t.Errorf("their salary history: %+v", s.History)
	}
	// The bonus run isn't stored (Maple's payroll has none); the draft lands on this month and the approved run on the last.
	if len(p.runs) != 2 {
		t.Fatalf("the two monthly runs: %+v", p.runs)
	}
	a, d := p.runs[0], p.runs[1]
	if a.Period != "2026-11-01" || a.Status != "approved" || a.PreparedBy != "Grace Nankya" || len(a.Approvals) != 2 || a.Approvals[1] != "Samuel Mugisha (CFO)" {
		t.Errorf("the approved run, a month before the draft: %+v", a)
	}
	if a.Lines["MPL-0089"] != 7_000_000 || a.Lines["MPL-0012"] != 12_500_000 {
		t.Errorf("the approved run keeps the previous pay: %+v", a.Lines)
	}
	if d.Period != "2026-12-01" || d.Status != "draft" || d.PreparedBy != "Grace Nankya" || len(d.Approvals) != 0 || len(d.Lines) != 0 {
		t.Errorf("the draft counts the staff as they are, with the design's preparer: %+v", d)
	}
}

func TestASamplePayrollWithAnUnknownStatusIsRefused(t *testing.T) {
	bad := `{"platformFinance": {"corporate": {"TODAY": "2026-10-31", "staff": [{"id": "MPL-0012", "name": "A", "department": "B", "employment": "Permanent", "gross": 1,
		"history": [], "photo": {"$asset": "a.png"}}], "previousGross": {}, "runs": [{"period": "Oct 2026", "approvals": [], "status": "Lost"}, {"period": "Nov 2026", "approvals": [], "status": "Draft"}]}}}`
	if _, err := payrollFromExport(commandPagesWith(bad), time.Now()); err == nil {
		t.Error("an unknown run status should be refused")
	}
}
