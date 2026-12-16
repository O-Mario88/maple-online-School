package main

import (
	"strconv"
	"strings"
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

func TestTheChartsGrowthIsInItsAccountsDates(t *testing.T) {
	var books sampleBooks
	for i := range 94 {
		books.Accounts = append(books.Accounts, struct {
			Code        string `json:"code"`
			Name        string `json:"name"`
			Type        string `json:"type"`
			Sub         string `json:"sub"`
			Status      string `json:"status"`
			Parent      string `json:"parent"`
			Description string `json:"description"`
			Opening     int64  `json:"opening"`
			Created     string `json:"created"`
			Updated     string `json:"updated"`
		}{Code: strconv.Itoa(4000 + i)})
	}
	books.Accounts[93].Code = "4101" // the featured account keeps the date the design shows
	added := addedThisYear(books)
	if _, featured := added["4101"]; len(added) != 10 || featured || added["4092"] == 0 || added["4083"] == 0 || added["4082"] != 0 {
		t.Errorf("12%% more accounts than a year before: the ten listed last, not the featured one: %v", added)
	}
	for code, days := range added {
		if days <= 0 || days >= 365 {
			t.Errorf("%s is added within the year: %d days ago", code, days)
		}
	}
}

func TestTheSamplesReceiptIsAPDFOfTheEntry(t *testing.T) {
	e := sampleEntry{ID: "JE-1032", Date: "2026-10-26", Description: "Payment received from Green Valley Academy - Term 1 fees.",
		Lines: []sampleLine{{Account: "1001", Debit: 450_000}, {Account: "4101", Credit: 450_000}}}
	pdf := string(entryReceipt("Kampala Hill School", e, "Receipt_RCT-20261026-118.pdf"))
	for _, want := range []string{"%PDF-1.4", "Kampala Hill School", "Receipt RCT-20261026-118", "JE-1032", "450,000"} {
		if !strings.Contains(pdf, want) {
			t.Errorf("the receipt shows %q", want)
		}
	}
}
