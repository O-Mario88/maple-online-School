package main

import (
	"testing"
	"time"
)

func TestASampleConversationKeepsItsCategoryAndTheTeachersViewOfIt(t *testing.T) {
	for _, c := range []string{"academic", "events", "announcements", "admissions"} {
		if got, err := threadCategory(c); err != nil || got != c {
			t.Errorf("%s: got %q, %v", c, got, err)
		}
	}
	if got, err := threadCategory(""); err != nil || got != "academic" {
		t.Errorf("no category is academic: got %q, %v", got, err)
	}
	if _, err := threadCategory("gossip"); err == nil {
		t.Error("a category the inbox has no folder for is refused")
	}
	last := time.Date(2026, 12, 15, 13, 37, 10, 0, time.UTC)
	if got := readUpTo(apiThread{Unread: true}, last); got != nil {
		t.Errorf("an unread conversation was never read: %v", got)
	}
	if got := readUpTo(apiThread{}, last); got != last {
		t.Errorf("a read conversation was read up to its last message: %v", got)
	}
}

func TestASampleMessageIsAsLongAgoNowAsItWasWhenTheSamplesWereExported(t *testing.T) {
	exported := time.Date(2026, 12, 15, 13, 55, 0, 0, time.UTC)
	now := exported.Add(5 * time.Hour)
	got, err := asLongAgo("2026-12-15T13:37:00Z", exported, now)
	if err != nil {
		t.Fatal(err)
	}
	if want := now.Add(-18 * time.Minute); !got.Equal(want) {
		t.Errorf("18 minutes before the export is 18 minutes ago: got %v, want %v", got, want)
	}
	if _, err := asLongAgo("yesterday", exported, now); err == nil {
		t.Error("an unreadable time is refused")
	}
}
