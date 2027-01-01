package main

import (
	"testing"
	"time"
)

// A new year must not rename the samples' term: GitHub's check of 1 January 2027 found no "Term 3 2026" to seed on.
func TestDesignTermKeepsTheDesignsName(t *testing.T) {
	for _, now := range []time.Time{time.Date(2026, 10, 31, 9, 0, 0, 0, time.UTC), time.Date(2027, 1, 1, 9, 0, 0, 0, time.UTC)} {
		if got := termRow(now).name; got != "Term 3 2026" {
			t.Errorf("on %s the designs' term is named %q, want \"Term 3 2026\"", now.Format(time.DateOnly), got)
		}
	}
}

// The term is always open: it started before today and ends after it.
func TestDesignTermIsOpenToday(t *testing.T) {
	now := time.Date(2027, 1, 1, 9, 0, 0, 0, time.UTC)
	got := termRow(now)
	if !got.starts.Before(now) || !got.ends.After(now) {
		t.Errorf("the term runs %s to %s, which leaves out %s", got.starts, got.ends, now)
	}
}
