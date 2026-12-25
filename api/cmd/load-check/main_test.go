package main

import (
	"testing"
	"time"
)

func TestOnlyThisComputerAndAThrowawayDatabaseAreAllowed(t *testing.T) {
	const db, api = "postgres://localhost/maple_load", "http://127.0.0.1:8188"
	for _, tt := range []struct {
		name, db, api string
		ok            bool
	}{
		{"both here", db, api, true},
		{"a database elsewhere", "postgres://db.example.com/maple_load", api, false},
		{"a database that isn't for this", "postgres://localhost/maple_design", api, false},
		{"no database", "", api, false},
		{"an API elsewhere", db, "https://api.example.com", false},
	} {
		if err := safeTarget(tt.db, tt.api); (err == nil) != tt.ok {
			t.Errorf("%s: %v", tt.name, err)
		}
	}
}

func TestPercentilesComeFromTheMeasuredTimes(t *testing.T) {
	times := make([]time.Duration, 100)
	for i := range times {
		times[99-i] = time.Duration(i+1) * time.Millisecond
	}
	got := percentiles(times)
	if got != [4]time.Duration{50 * time.Millisecond, 95 * time.Millisecond, 99 * time.Millisecond, 100 * time.Millisecond} {
		t.Errorf("p50, p95, p99 and slowest = %v", got)
	}
	if percentiles(nil) != [4]time.Duration{} {
		t.Error("nothing measured has no percentiles")
	}
}
