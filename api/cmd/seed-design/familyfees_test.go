package main

import (
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
)

func TestASampleFeeInvoiceBillsTheLearnerItsOwnLinesAndDueDate(t *testing.T) {
	items := map[int64]finance.FeeItem{
		1: {ID: 11, Name: "Term 3 tuition", AmountMinor: 450000},
		2: {ID: 12, Name: "Science & virtual lab pack", AmountMinor: 120000},
	}
	inv := apiInvoice{Number: "INV-2026-00492", PaidMinor: 400000, DueDate: "2026-11-15"}
	inv.Lines = append(inv.Lines,
		apiInvoiceLine{FeeItem: 1, Description: "Term 3 tuition", AmountMinor: 530000},
		apiInvoiceLine{FeeItem: 2, Description: "Science & virtual lab pack", AmountMinor: 120000},
	)

	lines, due, err := familyBill(inv, items)
	if err != nil {
		t.Fatal(err)
	}
	if len(lines) != 2 || lines[0].ID != 11 || lines[0].AmountMinor != 530000 || lines[1].AmountMinor != 120000 {
		t.Errorf("lines = %+v", lines)
	}
	if items[1].AmountMinor != 450000 {
		t.Error("the fee item itself changed")
	}
	if due == nil || !due.Equal(time.Date(2026, 11, 15, 0, 0, 0, 0, time.UTC)) {
		t.Errorf("due = %v", due)
	}

	inv.DueDate = ""
	if _, due, _ := familyBill(inv, items); due != nil {
		t.Errorf("no due date: got %v", due)
	}
	inv.Lines[0].FeeItem = 9
	if _, _, err := familyBill(inv, items); err == nil {
		t.Error("a line naming no fee item should fail")
	}
}
