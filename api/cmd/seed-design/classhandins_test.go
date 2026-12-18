package main

import (
	"testing"
	"time"
)

// A class's hand-ins fall a day before the work was due and are marked within the 48 hours Earnings counts as on
// time, never after now.
func TestClassHandInsAreOnTimeAndMarkedOnTime(t *testing.T) {
	now := time.Date(2026, 12, 18, 9, 0, 0, 0, time.UTC)
	due := time.Date(2026, 12, 16, 20, 59, 0, 0, time.UTC)
	handed, marked := handInTimes(due, now)
	if !handed.Before(due) || !marked.After(due) || marked.Sub(due) > 48*time.Hour || marked.After(now) {
		t.Errorf("handed %v, marked %v for work due %v", handed, marked, due)
	}
	justDue := now.Add(-2 * time.Hour)
	_, marked = handInTimes(justDue, now)
	if !marked.After(justDue) || marked.After(now) {
		t.Errorf("work due %v marked %v, after now %v", justDue, marked, now)
	}
	if s := handInScore(214); s < 55 || s > 94 {
		t.Errorf("score %d outside the class's spread", s)
	}
}
