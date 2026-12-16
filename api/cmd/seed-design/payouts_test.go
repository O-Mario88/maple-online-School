package main

import (
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
)

const payoutsSample = `{"finance": {
	"payouts": [
		{"n": 1, "id": "PO-1001", "teacher": "Sarah Namubiru", "school": "Green Valley Academy", "amount": 3250000, "method": "MoMo", "risk": "High",
		 "submitted": "Oct 31, 09:24 AM", "avatar": {"$asset": "assets/images/mock/pp-sarah.png"}, "approvals": [], "status": "Pending"},
		{"n": 2, "id": "PO-1002", "teacher": "James Okello", "school": "Bright Future School", "amount": 1850000, "method": "Bank Transfer", "risk": "Low",
		 "submitted": "Oct 6, 12:56 AM", "avatar": {"$asset": "assets/images/mock/livehub-tutor-2.png"}, "approvals": [], "status": "Pending"}
	],
	"payoutStats": [
		{"label": "Total Teachers", "value": "12,480", "delta": "+2%"},
		{"label": "Approved Payouts", "value": "11,872", "delta": "+3%"},
		{"label": "Total Payout Amount", "value": "UGX 1.84B", "delta": "+5%"},
		{"label": "Pending Approvals", "value": "608", "delta": "-12%", "down": true},
		{"label": "Retry Queue", "value": "187", "delta": "+8%"},
		{"label": "Disputes", "value": "24", "delta": "+4%"}
	],
	"admins": ["Mary N.", "James K.", "Grace M."],
	"summary": [
		{"label": "Total Approved", "value": "UGX 1.84B", "delta": "+5%", "values": [3, 4, 3.6, 5, 4.8, 6, 6.4, 7, 8.4]},
		{"label": "Pending Approval", "value": "UGX 213M", "delta": "+3%", "values": [4, 3.2, 4.4, 3.8, 5, 4.6, 5.6, 5.2, 6.2]},
		{"label": "Today's Disbursals", "value": "UGX 276M", "delta": "+12%", "values": [2, 3, 2.6, 3.8, 3.4, 4.6, 4.2, 5.6, 6.6]}
	],
	"disbursements": [{"when": "Oct 30, 2026 04:15 PM", "amount": 2750000, "method": "MoMo", "status": "Completed", "ref": "PAY-20261030-001"}],
	"retries": [{"id": "TXN-784532", "amount": 950000, "attempts": 2, "next": "Oct 31, 10:00 AM"}],
	"disputes": [{"id": "DS-20261031-001", "issue": "Payment not received", "status": "Open", "opened": "Oct 31, 09:10 AM"}]
}}`

func TestTheSamplePayoutsKeepTheirPlaceBeforeTheSeedsNow(t *testing.T) {
	now := time.Date(2026, 12, 9, 14, 0, 0, 0, eat)
	s, err := payoutsFromExport(commandPagesWith(payoutsSample), now)
	if err != nil {
		t.Fatal(err)
	}
	if len(s.Requests) != 2 || len(s.Transfers) != 2 || len(s.Disputes) != 1 {
		t.Fatalf("the sample's payouts, transfers and disputes: %+v", s)
	}
	r := s.Requests[0]
	// The sample's now is 31 Oct, 09:30 in Kampala: a payout sent six minutes before it was sent six minutes before the seed's now.
	if r.Reference != "PO-1001" || r.Teacher != "Sarah Namubiru" || r.AmountUGX != 3_250_000 || r.Method != "MoMo" || r.Risk != "High" ||
		!r.SubmittedAt.Equal(now.Add(-6*time.Minute)) || r.PhotoKey != "payouts/pp-sarah.png" || r.Photo != "assets/images/mock/pp-sarah.png" {
		t.Errorf("a payout in the queue: %+v", r)
	}
	if s.Requests[0].Destination == "" || s.Requests[1].Destination == s.Requests[0].Destination {
		t.Errorf("each payout goes somewhere of its own: %q %q", s.Requests[0].Destination, s.Requests[1].Destination)
	}
	sent, retry := s.Transfers[0], s.Transfers[1]
	if sent.Status != "Completed" || sent.AmountUGX != 2_750_000 || !sent.At.Equal(now.Add(-(17*time.Hour + 15*time.Minute))) ||
		sent.Reference != "PAY-20261208-001" || sent.Txn != "TXN-784529" {
		t.Errorf("a disbursement, its reference dated the day it moved to: %+v", sent)
	}
	if retry.Status != "Retrying" || retry.Txn != "TXN-784532" || retry.Attempts != 2 || !retry.At.Equal(now.Add(30*time.Minute)) {
		t.Errorf("a transfer waiting for its next try: %+v", retry)
	}
	if d := s.Disputes[0]; d.Reference != "DS-20261209-001" || d.Status != "Open" || !d.At.Equal(now.Add(-20*time.Minute)) {
		t.Errorf("a dispute: %+v", d)
	}
	if len(s.Admins) != 3 || s.Admins[0] != "Mary N." {
		t.Errorf("the admins who approve: %v", s.Admins)
	}
}

func TestThePayoutFiguresBringForwardWhatTheRecordsDontHold(t *testing.T) {
	s, err := payoutsFromExport(commandPagesWith(payoutsSample), time.Now())
	if err != nil {
		t.Fatal(err)
	}
	rec := books.PayoutsPage{Figures: books.PayoutFigures{Teachers: 2, Pending: 2, PendingUGX: 5_100_000, Retrying: 1, Disputes: 1, Transfers: 1}}
	f, err := payoutsForward(s, rec)
	if err != nil {
		t.Fatal(err)
	}
	for measure, want := range map[string]int64{
		"teachers": 12_478, "previous:teachers": 12_235, "approved": 11_872, "previous:approved": 11_526,
		"approved_ugx": 1_840_000_000, "previous:approved_ugx": 1_752_380_952,
		"pending": 606, "previous:pending": 691, "pending_ugx": 207_900_000, "previous:pending_ugx": 206_796_117,
		"retrying": 186, "disputes": 23, "transfers": 11_871, "today_ugx": 276_000_000, "previous:today_ugx": 246_428_571,
		"refunds": 42, "refunds_completed": 31, "refunds_processing": 8, "refunds_waiting": 3,
		"spark:approved_ugx:08": 300_000_000, "spark:approved_ugx:00": 840_000_000,
		"spark:pending_ugx:00": 620_000_000 - 5_100_000, "spark:today_ugx:01": 560_000_000,
	} {
		if f[measure] != want {
			t.Errorf("%s brought forward: %d, want %d", measure, f[measure], want)
		}
	}
}

func TestASamplePayoutNeedsItsTimeAndAmount(t *testing.T) {
	for _, raw := range []string{
		`{}`,
		`{"finance": {"payouts": [{"id": "PO-1", "teacher": "A", "amount": 1, "method": "MoMo", "risk": "Low", "submitted": "yesterday"}]}}`,
		`{"finance": {"payouts": [{"id": "PO-1", "teacher": "A", "amount": 0, "method": "MoMo", "risk": "Low", "submitted": "Oct 31, 09:24 AM"}]}}`,
	} {
		if _, err := payoutsFromExport(commandPagesWith(raw), time.Now()); err == nil {
			t.Errorf("a broken sample was taken: %s", raw)
		}
	}
}
