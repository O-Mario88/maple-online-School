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
