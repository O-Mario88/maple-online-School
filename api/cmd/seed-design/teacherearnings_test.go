package main

import (
	"encoding/json"
	"testing"
	"time"
)

const sampleEarningsLedgerJSON = `{
  "transactions": [
    {"id": "tx-1", "date": "28 Oct 2026", "type": "BYOS Class", "description": "O-Level Mathematics (1-on-1)", "students": "1", "amount": "120,000", "status": "Completed"},
    {"id": "tx-6", "date": "22 Oct 2026", "type": "Marketplace Class", "description": "Problem Solving Masterclass", "students": "15", "amount": "900,000", "status": "In Escrow"},
    {"id": "tx-7", "date": "20 Oct 2026", "type": "Resource Sale", "description": "Maths Revision Notes (PDF)", "students": "—", "amount": "80,000", "status": "Completed"}
  ]
}`

func TestTeacherEarningsExportBecomesLedgerRows(t *testing.T) {
	rows, err := teacherEarningsFromExport(json.RawMessage(sampleEarningsLedgerJSON))
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 3 {
		t.Fatalf("rows = %d, want 3", len(rows))
	}
	first := rows[0]
	if first.source != "byos_class" || first.status != "completed" || first.amount != 120000 || first.students != 1 || first.description != "O-Level Mathematics (1-on-1)" {
		t.Errorf("first row: %+v", first)
	}
	if !first.earnedAt.Equal(time.Date(2026, 10, 28, 12, 0, 0, 0, teacherHomeKampala)) {
		t.Errorf("earned at %v", first.earnedAt)
	}
	if rows[1].source != "marketplace_class" || rows[1].status != "in_escrow" || rows[1].amount != 900000 {
		t.Errorf("escrow row: %+v", rows[1])
	}
	if rows[2].source != "resource_sale" || rows[2].students != 0 {
		t.Errorf("a sale has no students: %+v", rows[2])
	}
}

func TestTeacherEarningsExportRefusesWhatTheLedgerCannotHold(t *testing.T) {
	for name, tx := range map[string]string{
		"an unknown kind":   `{"date": "28 Oct 2026", "type": "Gift", "description": "x", "students": "1", "amount": "1,000", "status": "Completed"}`,
		"an unknown status": `{"date": "28 Oct 2026", "type": "BYOS Class", "description": "x", "students": "1", "amount": "1,000", "status": "Refunded"}`,
		"no amount":         `{"date": "28 Oct 2026", "type": "BYOS Class", "description": "x", "students": "1", "amount": "0", "status": "Completed"}`,
		"a bad date":        `{"date": "someday", "type": "BYOS Class", "description": "x", "students": "1", "amount": "1,000", "status": "Completed"}`,
	} {
		if _, err := teacherEarningsFromExport(json.RawMessage(`{"transactions": [` + tx + `]}`)); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
}

func TestTeacherEarningsHistoryBringsTheSampleFiguresForward(t *testing.T) {
	ledgerJSON := json.RawMessage(`{
	  "totalEarnings": "UGX 1,000,000", "byosEarnings": "UGX 600,000", "marketplaceEarnings": "UGX 400,000",
	  "unlockedBalance": "UGX 300,000", "lifetimeEarnings": "UGX 5,000,000", "resourcesSold": 5,
	  "monthlyBars": [{"month": "Sep 2026", "byosM": 1.2, "marketM": 0.5}, {"month": "Oct 2026", "byosM": 9, "marketM": 9}],
	  "transactions": [
	    {"date": "28 Oct 2026", "type": "BYOS Class", "description": "A", "students": "1", "amount": "100,000", "status": "Completed"},
	    {"date": "27 Oct 2026", "type": "Marketplace Class", "description": "B", "students": "8", "amount": "150,000", "status": "In Escrow"},
	    {"date": "20 Oct 2026", "type": "Resource Sale", "description": "C", "students": "—", "amount": "50,000", "status": "Completed"}
	  ],
	  "savedMethods": [{"kind": "mtn", "title": "MTN MoMo", "detail": "+256 772 123 456", "primary": true}],
	  "payouts": [{"provider": "mtn", "destination": "+256 772 123 456", "amount": "2,000,000", "reference": "PAY-1", "paidAt": "2026-11-04T10:00:00Z"}]
	}`)
	records, err := teacherEarningsFromExport(ledgerJSON)
	if err != nil {
		t.Fatal(err)
	}
	h, err := teacherEarningsHistoryFromExport(ledgerJSON, records)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]int64{
		// October's tiles less October's records; the chart's own October (9M) gives way to the tiles. The
		// marketplace tile (400,000) holds the resources sold too.
		"earned:byos_class@2026-10": 500000, "earned:marketplace_class@2026-10": 200000,
		"earned:byos_class@2026-09": 1200000, "earned:marketplace_class@2026-09": 500000,
		// Lifetime less the records and the months: 5,000,000 - 300,000 - 700,000 - 1,700,000.
		"earned@all": 2300000,
		// Lifetime less escrow (150,000) and the available 300,000 is what was paid: 4,550,000, of which 2,000,000 is listed.
		"paid_out@all": 2550000,
		// Five resources sold in October, one of them recorded.
		"resources_sold@2026-10": 4,
	}
	got := map[string]int64{}
	for _, c := range h.carried {
		got[c.measure+"@"+c.period] = c.amount
	}
	if len(got) != len(want) {
		t.Errorf("carried: %v", got)
	}
	for k, v := range want {
		if got[k] != v {
			t.Errorf("%s = %d, want %d", k, got[k], v)
		}
	}
	if len(h.methods) != 1 || h.methods[0].provider != "mtn" || !h.methods[0].primary {
		t.Errorf("methods: %+v", h.methods)
	}
	if len(h.payouts) != 1 || h.payouts[0].amount != 2000000 || h.payouts[0].paidAt.Format("2006-01-02") != "2026-11-04" {
		t.Errorf("payouts: %+v", h.payouts)
	}
}
