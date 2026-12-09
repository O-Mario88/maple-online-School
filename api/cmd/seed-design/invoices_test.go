package main

import (
	"testing"
	"time"
)

const invoicesSample = `{"billing": {
	"TODAY": "2026-10-26",
	"invoices": [
		{"number": "INV-20261026-001", "type": "Institution", "customer": "Green Valley Academy", "place": "Kampala", "description": "Term 3 Tuition (Primary)",
		 "issueDate": "2026-10-26", "dueDate": "2026-11-09", "lines": [{"description": "Primary Tuition", "qty": 100, "unitPrice": 125000}],
		 "discount": 0, "taxRate": 0, "terms": "Net 14", "contact": "Bursar", "notes": "Term 3 Tuition (Primary)", "recurring": true,
		 "payments": [{"id": "INV-20261026-001-p1", "amount": 12500000, "date": "2026-11-09", "method": "Bank Transfer", "receipt": "RCT-20261026-001-1"}],
		 "credits": [],
		 "audit": [{"at": "Nov 9, 2026", "by": "Flutterwave webhook", "action": "Paid in full (Bank Transfer)"},
		           {"at": "Oct 26, 2026", "by": "Mary N.", "action": "Invoice sent with payment link and QR code"},
		           {"at": "Oct 26, 2026", "by": "Mary N.", "action": "Invoice created"}]},
		{"number": "INV-20260922-008", "type": "Student", "customer": "Kevin Nsubuga", "place": "Individual", "description": "Live Class Package (1 month)",
		 "issueDate": "2026-09-22", "dueDate": "2026-10-06", "lines": [{"description": "Live Class Package (1 month)", "qty": 1, "unitPrice": 300000}],
		 "discount": 0, "taxRate": 0, "terms": "Net 14", "contact": "Robert Nsubuga", "notes": "Live Class Package (1 month)", "recurring": true,
		 "learnerAge": 16, "guardian": {"name": "Robert Nsubuga", "verified": true},
		 "payments": [], "credits": [],
		 "audit": [{"at": "Sep 22, 2026", "by": "Mary N.", "action": "Invoice created"}]}
	]
}}`

func TestTheSampleInvoicesBecomeMaplesInvoices(t *testing.T) {
	// Six weeks after the sample's today.
	now := time.Date(2026, 12, 7, 9, 0, 0, 0, time.UTC)
	list, err := invoicesFromExport(commandPagesWith(invoicesSample), now)
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 2 {
		t.Fatalf("both sample invoices: %+v", list)
	}
	paid, owed := list[0], list[1]
	// The dates move by 42 days and the number follows the new issue date.
	if paid.Number != "INV-20261207-001" || paid.IssuedOn != "2026-12-07" || paid.DueOn != "2026-12-21" || paid.Kind != "Institution" {
		t.Errorf("the institution's invoice, moved to now: %+v", paid)
	}
	if len(paid.Lines) != 1 || paid.Lines[0].Qty != 100 || paid.Lines[0].UnitPriceUGX != 125_000 {
		t.Errorf("its lines: %+v", paid.Lines)
	}
	// A payment is never dated after today, and its receipt follows the number.
	if len(paid.Payments) != 1 || paid.Payments[0].PaidOn != "2026-12-07" || paid.Payments[0].Receipt != "RCT-20261207-001-1" ||
		paid.Payments[0].AmountUGX != 12_500_000 || paid.Payments[0].Method != "Bank Transfer" {
		t.Errorf("its payment: %+v", paid.Payments)
	}
	// Nothing sends invoices or payment links, so that step isn't kept.
	if len(paid.Events) != 2 || paid.Events[0].Kind != "created" || paid.Events[0].By != "Mary N." || paid.Events[1].Kind != "payment" {
		t.Errorf("its history: %+v", paid.Events)
	}
	if owed.LearnerAge == nil || *owed.LearnerAge != 16 || owed.Guardian != "Robert Nsubuga" || owed.Number != "INV-20261103-008" || owed.DueOn != "2026-11-17" {
		t.Errorf("the under-18 learner's invoice, billed to their guardian: %+v", owed)
	}
}
