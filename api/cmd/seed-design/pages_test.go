package main

import (
	"math"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestAssetContentType(t *testing.T) {
	for path, want := range map[string]string{
		"src/mock/images/lib-hero2.jpg":   "image/jpeg",
		"assets/images/maple-leaf.PNG":    "image/png",
		"src/mock/images/mystery.unknown": "application/octet-stream",
	} {
		if got := assetContentType(path); got != want {
			t.Errorf("%s: %s, want %s", path, got, want)
		}
	}
}

func TestAssetFileStaysInsideTheApp(t *testing.T) {
	if got, err := assetFile("/app", "src/mock/images/a.png"); err != nil || got != filepath.Join("/app", "src/mock/images/a.png") {
		t.Errorf("an image in the app: %q %v", got, err)
	}
	for _, bad := range []string{"../secrets.env", "/etc/passwd", "src/../../x.png"} {
		if _, err := assetFile("/app", bad); err == nil {
			t.Errorf("%s should be refused", bad)
		}
	}
}

func TestLoadPagesNeedsPages(t *testing.T) {
	dir := t.TempDir()
	empty := filepath.Join(dir, "empty.json")
	if err := os.WriteFile(empty, []byte(`{"exportedAt":"2026-11-07T00:00:00Z","pages":{},"assets":[]}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := loadPages(empty); err == nil {
		t.Error("an export with no pages should be refused")
	}
	full := filepath.Join(dir, "full.json")
	if err := os.WriteFile(full, []byte(`{"exportedAt":"2026-11-07T00:00:00Z","pages":{"learner":{"a":1}},"assets":["src/mock/images/a.png"]}`), 0o600); err != nil {
		t.Fatal(err)
	}
	p, err := loadPages(full)
	if err != nil || len(p.Pages) != 1 || len(p.Assets) != 1 {
		t.Errorf("load: %+v %v", p, err)
	}
}

func TestShillingsAreStoredAsTheyAre(t *testing.T) {
	// The API's amount_minor is whole minor units, and for UGX that is the shilling (no cents), so a
	// UGX 1,200,000 boarding fee in the designs is stored as 1,200,000 — not 100 times that.
	if got := minor(1_200_000); got != 1_200_000 {
		t.Errorf("UGX 1,200,000 is stored as %d", got)
	}
}

func TestTheDesignedWeekStartsOnMonday(t *testing.T) {
	// The timetable API counts Monday as 0 (openapi Slot.day_of_week; handler: "0 = Monday"), so the
	// designs' first column (Monday) is day 0 and Friday is day 4, never Saturday.
	if designDay(0) != 0 || designDay(4) != 4 {
		t.Errorf("Monday is %d and Friday %d", designDay(0), designDay(4))
	}
}

func TestWorkFallsDueAtTheEndOfTheSchoolDay(t *testing.T) {
	// 23:59 UTC on 31 Oct is 02:59 on 1 Nov in Kampala: the work is due at 17:00 on 1 Nov there.
	got := endOfSchoolDay(time.Date(2026, 10, 31, 23, 59, 0, 0, time.UTC))
	if got.UTC() != time.Date(2026, 11, 1, 14, 0, 0, 0, time.UTC) {
		t.Errorf("due at %v", got)
	}
}

func TestTheDesignsFeesKeepTheirDates(t *testing.T) {
	kampala := time.FixedZone("EAT", 3*60*60)
	now := time.Date(2026, 11, 7, 9, 0, 0, 0, kampala)
	start := termStart(now)
	if got := start.Format(time.DateTime); got != "2026-09-08 08:00:00" {
		t.Errorf("the term's invoices go out at 08:00 on its first day: %s", got)
	}
	var ago []int
	for i := range 4 {
		ago = append(ago, int(math.Round(now.Sub(installmentDue(start, i)).Hours()/24)))
	}
	if ago[0] != 45 || ago[1] != 28 || ago[2] != 15 || ago[3] != -15 {
		t.Errorf("the plan's first three shares fell due 45, 28 and 15 days ago (the design's arrears ages), the last is still to come: %v", ago)
	}
	if got := paidOn("Oct 10, 2026", start, now); got == nil || got.Format(time.DateTime) != "2026-10-10 10:00:00" {
		t.Errorf("a payment keeps the design's day: %v", got)
	}
	if got := paidOn("Dec 1, 2026", start, now); got != nil {
		t.Errorf("a day still to come is recorded now: %v", got)
	}
	if got := paidOn("Aug 1, 2026", start, now); got == nil || !got.After(start) {
		t.Errorf("nobody pays before the invoice goes out: %v", got)
	}
}

func TestTheDesignsFeeWordsBecomeNumbers(t *testing.T) {
	if got := percentOf("40%"); got != 40 {
		t.Errorf("40%%: %d", got)
	}
	for text, want := range map[string]struct {
		percent int
		applies string
	}{"50% tuition": {50, "tuition"}, "100% tuition": {100, "tuition"}, "10% all fees": {10, "all"}} {
		p, a := coversOf(text)
		if p != want.percent || a != want.applies {
			t.Errorf("%s: %d %s", text, p, a)
		}
	}
	if got := shillingsOf("UGX 5,400,000"); got != 5400000 {
		t.Errorf("UGX 5,400,000: %d", got)
	}
}

func TestTheFreeMonthStartsWhereTheSampleIs(t *testing.T) {
	// 23:30 UTC on 6 Nov is already 7 Nov in Kampala.
	now := time.Date(2026, 11, 6, 23, 30, 0, 0, time.UTC)
	if got := trialStartFor(now, 18).Format(time.DateOnly); got != "2026-10-20" {
		t.Errorf("18 days used on Kampala's 7 Nov started on 20 Oct: %s", got)
	}
}
