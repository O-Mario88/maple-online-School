package main

import (
	"encoding/json"
	"slices"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
)

func TestASampleTeachersEarningsSplitAcrossTheirClasses(t *testing.T) {
	got := splitEarnings(48_600_000, 12)
	if len(got) != 12 || got[0] != 4_050_000 {
		t.Fatalf("twelve classes of 48,600,000: %v", got)
	}
	var sum int64
	for _, n := range splitEarnings(1_000_001, 3) {
		sum += n
	}
	if sum != 1_000_001 {
		t.Errorf("the classes add up to what was earned: %d", sum)
	}
}

func TestTheSampleTrendsMonthsCountBackFromItsLast(t *testing.T) {
	s := sampleTeacherPayables{}
	s.Trend.Labels = []string{"Aug", "Sep", "Oct"}
	s.Trend.Earnings = []float64{300, 330, 360}
	s.Trend.Payouts = []float64{220, 260, 280}
	s.Trend.Outstanding = []float64{300, 320, 350}
	rec := books.TeacherPayablesPage{Trend: make([]books.PayableMonth, 12)}
	rec.Trend[11] = books.PayableMonth{EarningsUGX: 10_000_000, PayoutsUGX: 5_000_000, OutstandingUGX: 5_000_000}
	got := trendForward(s, rec)
	if got["trend:00:earnings"] != 350_000_000 || got["trend:00:payouts"] != 275_000_000 || got["trend:00:outstanding"] != 345_000_000 ||
		got["trend:02:earnings"] != 300_000_000 {
		t.Errorf("the trend brought forward: %v", got)
	}
	keys := make([]string, 0, len(got))
	for k := range got {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	if len(keys) != 9 {
		t.Errorf("three months of three measures: %v", keys)
	}
}

func TestAnApproverIsStoredAsTheirNameAndTitle(t *testing.T) {
	for label, want := range map[string][2]string{
		"Samuel Mugisha (CFO)": {"Samuel Mugisha", "CFO"},
		"Esther Achieng (CEO)": {"Esther Achieng", "CEO"},
		"Grace Nakato":         {"Grace Nakato", ""},
	} {
		if name, title := approverOf(label); name != want[0] || title != want[1] {
			t.Errorf("approverOf(%q) = %q, %q; want %q, %q", label, name, title, want[0], want[1])
		}
	}
}

func TestTheDesignTeacherKeepsTheirPictureOnTheRegister(t *testing.T) {
	pages := pagesExport{Pages: map[string]json.RawMessage{
		"teacher": json.RawMessage(`{"teacherHome":{"me":{"name":"Sarah N.","avatar":{"$asset":"assets/images/mock/teacher-home-sarah.png"}}}}`),
	}}
	path, err := designTeacherAvatar(pages)
	if err != nil || path != "assets/images/mock/teacher-home-sarah.png" {
		t.Fatalf("the design teacher's picture: %q %v", path, err)
	}
	if got := designTeacherPhoto(5, path); got != "teachers/tch-000005.png" {
		t.Errorf("stored under %q", got)
	}
}
