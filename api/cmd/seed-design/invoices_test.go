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
	],
	"invoiceStats": [
		{"label": "Total Invoiced", "value": "UGX 2.48B", "delta": "28%"},
		{"label": "Paid", "value": "UGX 1.92B", "delta": "78%"},
		{"label": "Pending", "value": "UGX 412.6M", "delta": "12%"},
		{"label": "Overdue", "value": "UGX 152.9M", "delta": "41%", "down": true},
		{"label": "Institutions", "value": "158", "delta": "12%"},
		{"label": "Independent Students", "value": "624", "delta": "24%"}
	],
	"invoiceTotals": {"all": 446, "Institution": 232, "Student": 214, "Draft": 12, "Overdue": 68, "Recurring": 176},
	"catalogue": [{"item": "Primary Tuition (per learner, term)", "price": 125000, "for": "Institution"}, {"item": "Math Mastery Subject", "price": 250000, "for": "Student"}],
	"institutionCustomers": ["Green Valley Academy", "Bright Future School"],
	"learnerCustomers": [{"name": "Amina Namubiru", "age": 15, "guardian": "Sarah Namubiru"}, {"name": "Joel Mugisha", "age": 13}],
	"fxRates": {"UGX": 1, "KES": 0.0348, "USD": 0.00027}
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
	if len(paid.Lines) != 1 || paid.Lines[0].Qty != 100 || paid.Lines[0].UnitPriceMinor != 125_000 {
		t.Errorf("its lines: %+v", paid.Lines)
	}
	// A payment is never dated after today, and its receipt follows the number.
	if len(paid.Payments) != 1 || paid.Payments[0].PaidOn != "2026-12-07" || paid.Payments[0].Receipt != "RCT-20261207-001-1" ||
		paid.Payments[0].AmountMinor != 12_500_000 || paid.Payments[0].Method != "Bank Transfer" {
		t.Errorf("its payment: %+v", paid.Payments)
	}
	// The history is the sample's own, oldest first: created, sent with its payment link, paid.
	want := []sampleInvoiceEvent{
		{By: "Mary N.", Kind: "created", Action: "Invoice created", On: "2026-12-07"},
		{By: "Mary N.", Kind: "link", Action: "Invoice sent with payment link and QR code", On: "2026-12-07"},
		{By: "Flutterwave webhook", Kind: "payment", Action: "Paid in full (Bank Transfer)", On: "2026-12-07"},
	}
	if len(paid.Events) != len(want) {
		t.Fatalf("its history: %+v", paid.Events)
	}
	for n := range want {
		if paid.Events[n] != want[n] {
			t.Errorf("history %d: %+v, want %+v", n, paid.Events[n], want[n])
		}
	}
	if !paid.Recurring || paid.Terms != "Net 14" || paid.Currency != "UGX" {
		t.Errorf("recurring %v, terms %q, currency %q", paid.Recurring, paid.Terms, paid.Currency)
	}
	if owed.LearnerAge == nil || *owed.LearnerAge != 16 || owed.Guardian != "Robert Nsubuga" || owed.Number != "INV-20261103-008" || owed.DueOn != "2026-11-17" {
		t.Errorf("the under-18 learner's invoice, billed to their guardian: %+v", owed)
	}
}

func TestTheInvoiceDialogsListsAndFiguresComeFromTheSample(t *testing.T) {
	x, err := invoiceExtrasFromExport(commandPagesWith(invoicesSample))
	if err != nil {
		t.Fatal(err)
	}
	if len(x.Prices) != 2 || x.Prices[0] != (samplePrice{Item: "Primary Tuition (per learner, term)", Kind: "Institution", PriceUGX: 125_000}) {
		t.Errorf("price list %+v", x.Prices)
	}
	if x.Fx["KES"] != 0.0348 || x.Fx["USD"] != 0.00027 || len(x.Fx) != 2 {
		t.Errorf("rates %v", x.Fx)
	}
	joel := sampleCustomer{Name: "Joel Mugisha", Kind: "Student", Place: "Individual", Age: ptr16(13)}
	if !hasCustomer(x.Customers, joel) || !hasCustomer(x.Customers, sampleCustomer{Name: "Bright Future School", Kind: "Institution"}) {
		t.Errorf("customers %+v", x.Customers)
	}
	// This month's figures are the sample's; last month's follow from the changes it shows.
	now := x.Months[0]
	if now["invoiced_ugx"] != 2_480_000_000 || now["pending_ugx"] != 412_600_000 || now["institutions"] != 158 || now["learners"] != 624 {
		t.Errorf("this month %v", now)
	}
	last := x.Months[1]
	if last["invoiced_ugx"] != 1_937_500_000 || last["overdue_ugx"] != 259_152_542 || last["learners"] != 503 {
		t.Errorf("last month %v", last)
	}
	if x.Tabs["tab:all"] != 446 || x.Tabs["tab:recurring"] != 176 || x.Tabs["tab:student"] != 214 {
		t.Errorf("tabs %v", x.Tabs)
	}
}

func TestWhatThePageBringsForwardIsTheSampleLessTheRecords(t *testing.T) {
	got := broughtForward(map[string]int64{"tab:all": 446, "tab:draft": 12}, map[string]int64{"tab:all": 12, "tab:draft": 0})
	if got["tab:all"] != 434 || got["tab:draft"] != 12 {
		t.Errorf("brought forward %v", got)
	}
	// The records never make a figure go below zero.
	if got := broughtForward(map[string]int64{"tab:overdue": 1}, map[string]int64{"tab:overdue": 3}); got["tab:overdue"] != 0 {
		t.Errorf("overdue %v", got)
	}
}

func ptr16(n int16) *int16 { return &n }

func hasCustomer(list []sampleCustomer, want sampleCustomer) bool {
	for _, c := range list {
		if c.Name == want.Name && c.Kind == want.Kind && (want.Place == "" || c.Place == want.Place) &&
			(want.Age == nil || c.Age != nil && *c.Age == *want.Age) {
			return true
		}
	}
	return false
}
