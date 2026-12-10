package main

import (
	"testing"
	"time"
)

func TestTheEntryTheSampleReversesIsStoredFirst(t *testing.T) {
	refund := sampleEntry{ID: "JE-1024", Date: "2026-10-21", Status: "Reversing", Reverses: "JE-1018", CreatedBy: "Mary N.",
		Lines: []sampleLine{{Account: "4101", Debit: 300_000}, {Account: "1001", Credit: 300_000}}}
	out, err := withReversed([]sampleEntry{refund})
	if err != nil || len(out) != 2 {
		t.Fatalf("withReversed = %v, %v", out, err)
	}
	original := out[1]
	if original.ID != "JE-1018" || original.Date != "2026-10-14" || original.Status != "Posted" ||
		original.Lines[0] != (sampleLine{Account: "4101", Credit: 300_000}) || original.Lines[1] != (sampleLine{Account: "1001", Debit: 300_000}) {
		t.Errorf("the original is the refund swapped, a week before: %+v", original)
	}
	if again, _ := withReversed(out); len(again) != 2 {
		t.Error("an original the sample lists is not added twice")
	}
}

func TestSampleTimesMoveToTheSeedsToday(t *testing.T) {
	sh, err := newShift("2026-10-26", time.Date(2026, 12, 10, 6, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	at, err := sh.stamp("Oct 26, 2026, 10:24 AM", sampleClock)
	if err != nil || at.Format("2006-01-02 15:04") != "2026-12-10 10:24" {
		t.Errorf("the sample's today is the seed's: %v %v", at, err)
	}
	if _, err := newShift("1990-01-01", time.Now()); err == nil {
		t.Error("a sample day years away is refused")
	}
}
