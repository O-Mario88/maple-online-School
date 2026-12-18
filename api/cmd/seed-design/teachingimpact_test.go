package main

import (
	"encoding/json"
	"math"
	"testing"
	"time"
)

// The design teacher's records over the last six weeks earn every badge the Earnings design shows, with the
// commitment score as near its 92% as those badges allow.
func TestTeachingImpactPlanEarnsTheDesignsBadges(t *testing.T) {
	now := time.Date(2026, 12, 18, 9, 0, 0, 0, time.UTC)
	// The design's register: 10:00 on 29 Oct in Kampala, 25 of its 28 came.
	register := time.Date(2026, 10, 29, 10, 0, 0, 0, eat)
	p := teachingImpactPlan(now, 28, impactSession{start: register, present: 25})
	window := now.AddDate(0, 0, -42)
	var recent, present, places int
	for _, s := range append([]impactSession{{start: p.register, present: 25}}, p.sessions...) {
		if s.start.After(now) {
			t.Fatalf("a session in the future: %v", s.start)
		}
		if s.start.Before(window) {
			continue
		}
		recent++
		present += s.present
		places += 28
	}
	if recent != 12 {
		t.Fatalf("want 12 held live classes in the window, got %d", recent)
	}
	if len(p.sessions) < 10 {
		t.Errorf("10+ Classes Taught needs 10 sessions held, got %d", len(p.sessions))
	}
	engagement := 100 * float64(present) / float64(places)
	if engagement < 80 || engagement >= 81 {
		t.Errorf("engagement %.1f%% should just earn High Engagement", engagement)
	}
	if got := math.Round((100 + engagement + 100) / 3); got != 93 {
		t.Errorf("commitment %v, want 93", got)
	}
	for _, g := range p.grades {
		if g.gradedAt.After(g.dueAt.Add(48*time.Hour)) || g.gradedAt.Before(window) {
			t.Errorf("a grade outside the on-time window: due %v graded %v", g.dueAt, g.gradedAt)
		}
	}
	if len(p.grades) == 0 {
		t.Error("On-Time Delivery needs marking in the window")
	}
}

// The Attendance page opens the teacher's latest class, so the design's register becomes it, at its own time of day.
func TestTheRegistersClassIsTheTeachersLatest(t *testing.T) {
	now := time.Date(2026, 12, 18, 9, 0, 0, 0, time.UTC)
	p := teachingImpactPlan(now, 28, impactSession{start: time.Date(2026, 10, 29, 10, 0, 0, 0, eat), present: 25})
	if p.register.After(now) {
		t.Fatalf("the register's class is in the future: %v", p.register)
	}
	for _, s := range p.sessions {
		if !s.start.Before(p.register) {
			t.Errorf("a class at %v is later than the register's at %v", s.start, p.register)
		}
	}
	if at := p.register.In(eat); at.Hour() != 10 || at.Minute() != 0 || at.Day() != 16 {
		t.Errorf("the register's class moves to 16 Dec at 10:00 in Kampala, got %v", at)
	}
}

// The term goal is the one the design's sample shows: about a fifth above its total, to the nearest 500k.
func TestTermGoalFollowsTheSample(t *testing.T) {
	goal, err := termGoalFromExport(json.RawMessage(`{"totalEarnings": "UGX 12,480,000"}`))
	if err != nil || goal != 15_000_000 {
		t.Fatalf("goal = %d, %v; want 15,000,000", goal, err)
	}
	if goal, _ := termGoalFromExport(json.RawMessage(`{"totalEarnings": "UGX 100,000"}`)); goal != 5_000_000 {
		t.Errorf("a small total's goal = %d, want the 5M floor", goal)
	}
}
