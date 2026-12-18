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

// Edwin's Fees & learning progress mockup (18 Dec 2026): Daniel paid by Airtel Money on 15 Oct and MTN Mobile Money on
// 10 Nov, so his invoice went out before the first of them, and each payment keeps its method and day.
func TestASampleInvoicesPaymentsKeepTheirMethodsAndDaysAndTheInvoiceGoesOutFirst(t *testing.T) {
	termOpens := time.Date(2026, 10, 19, 8, 0, 0, 0, seedZone)
	now := time.Date(2026, 12, 18, 12, 0, 0, 0, seedZone)
	pays := []apiPayment{
		{AmountMinor: 150000, Method: "mtn_momo", ReceiptNumber: "RCT-2", CompletedAt: "2026-11-10T07:00:00Z"},
		{AmountMinor: 250000, Method: "airtel_money", ReceiptNumber: "RCT-1", CompletedAt: "2026-10-15T07:00:00Z"},
	}

	issued, plan := familyPayments(pays, termOpens, now)
	if want := time.Date(2026, 10, 15, 8, 0, 0, 0, seedZone); !issued.Equal(want) {
		t.Errorf("issued = %v, want %v", issued, want)
	}
	if len(plan) != 2 || plan[0].method != "airtel_money" || plan[0].amount != 250000 || plan[1].method != "mtn_momo" {
		t.Fatalf("plan = %+v (oldest first)", plan)
	}
	if want := time.Date(2026, 10, 15, 10, 0, 0, 0, seedZone); !plan[0].at.Equal(want) {
		t.Errorf("first paid at %v, want %v", plan[0].at, want)
	}
	if plan[0].ref != "family-RCT-1" {
		t.Errorf("ref = %q", plan[0].ref)
	}

	// Paid only after term opened: the invoice goes out when term opens.
	if issued, _ := familyPayments(pays[:1], termOpens, now); !issued.Equal(termOpens) {
		t.Errorf("issued = %v, want term's opening", issued)
	}
	// A payment still to come is left out.
	if _, plan := familyPayments(pays, termOpens, time.Date(2026, 11, 1, 0, 0, 0, 0, seedZone)); len(plan) != 1 {
		t.Errorf("plan = %+v, want only the October payment", plan)
	}
}
