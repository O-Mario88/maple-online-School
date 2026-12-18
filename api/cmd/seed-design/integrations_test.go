package main

import (
	"testing"
	"time"
)

// The Financial Integrations sample as deliveries: each integration's count today is the mockup's, today's warnings
// and failures are its 698 and 354, every webhook event keeps its response time and success rate over thirty days,
// and the year's syncs with what is brought forward are its 2,486,320.
func TestTheSeededIntegrationsAreTheMockups(t *testing.T) {
	day := time.Date(2026, time.December, 14, 0, 0, 0, 0, time.UTC)
	rows := sampleIntegrationTraffic(day)
	today := map[string]int64{}
	var warnings, failed, year int64
	type tally struct{ all, good, ms int64 }
	events := map[string]*tally{}
	for _, r := range rows {
		e := events[r.event]
		if e == nil {
			e = &tally{}
			events[r.event] = e
		}
		e.all += r.deliveries
		e.ms += r.totalMs
		if r.outcome != "failed" {
			e.good += r.deliveries
			year += r.deliveries
		}
		if !r.day.Equal(day) {
			continue
		}
		switch r.outcome {
		case "failed":
			failed += r.deliveries
		case "warning":
			warnings += r.deliveries
			today[r.source] += r.deliveries
		default:
			today[r.source] += r.deliveries
		}
	}
	want := map[string]int64{"Stanbic Bank (UG)": 3_420, "MTN MoMo": 14_860, "Airtel Money": 9_204, "M-Pesa": 6_112, "Stripe (Cards)": 2_418}
	for source, n := range want {
		if today[source] != n {
			t.Errorf("%s today: %d, want %d", source, today[source], n)
		}
	}
	if today["QuickBooks Online"] != 0 || warnings != 698 || failed != 354 {
		t.Errorf("today: QuickBooks %d, warnings %d, failed %d", today["QuickBooks Online"], warnings, failed)
	}
	if len(events) != 12 {
		t.Fatalf("%d webhook events, want 12", len(events))
	}
	for _, w := range sampleWebhooks() {
		e := events[w.event]
		if e == nil || e.ms/e.all != w.ms || e.ms%e.all != 0 || (e.all-e.good)*10_000 != w.failuresPer10k*e.all {
			t.Errorf("%s: %+v, want %d ms and %d failures in 10,000", w.event, e, w.ms, w.failuresPer10k)
		}
	}
	if year+syncedBroughtForward(rows, day) != 2_486_320 {
		t.Errorf("the year's syncs: %d + %d", year, syncedBroughtForward(rows, day))
	}
}

// The sample's dates are kept the same distance from the day it is seeded as from the mockup's 31 October.
func TestTheSampleIsShiftedToTheSeedDay(t *testing.T) {
	day := time.Date(2026, time.December, 14, 0, 0, 0, 0, time.UTC)
	if got := shifted(day, "2026-06-28"); got != "2026-08-11" {
		t.Errorf("MTN MoMo's rotation: %s", got)
	}
}

// Last year's syncs to the same day are chosen so this year's give the design's 18.6% rise, whatever rows of
// the sample fall in last year when it is seeded in January.
func TestLastYearsSyncsGiveTheDesignsRise(t *testing.T) {
	for _, day := range []time.Time{mockupDay, time.Date(2027, time.January, 3, 0, 0, 0, 0, time.UTC)} {
		rows := sampleIntegrationTraffic(day)
		sameDay := day.AddDate(-1, 0, 0)
		var recorded int64
		for _, r := range rows {
			if r.outcome != "failed" && r.day.Year() == sameDay.Year() && !r.day.After(sameDay) {
				recorded += r.deliveries
			}
		}
		if got := recorded + syncedLastYearBroughtForward(rows, day); got != 2_096_391 {
			t.Errorf("seeded %s: last year's syncs %d, want 2,096,391", day.Format(time.DateOnly), got)
		}
	}
}
