package main

import (
	"regexp"
	"testing"
	"time"
)

func TestTheDesignDigestLinkIsOneTheAPIOpens(t *testing.T) {
	if !regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`).MatchString(designDigestToken) {
		t.Errorf("the design digest token %q isn't the shape the API reads", designDigestToken)
	}
}

func TestADigestWeekStartsOnTheSchoolWeeksMonday(t *testing.T) {
	for at, want := range map[string]string{
		"2026-12-08T10:00:00+03:00": "2026-12-07", // a Tuesday
		"2026-12-07T00:30:00+03:00": "2026-12-07", // Monday just after midnight in Kampala
		"2026-12-06T22:30:00Z":      "2026-12-07", // Sunday in UTC, already Monday in Kampala
		"2026-12-13T23:00:00+03:00": "2026-12-07", // Sunday night
	} {
		now, err := time.Parse(time.RFC3339, at)
		if err != nil {
			t.Fatal(err)
		}
		if got := mondayOf(now).Format("2006-01-02"); got != want {
			t.Errorf("the week of %s starts %s, want %s", at, got, want)
		}
	}
}

func TestTheDigestPictureComesFromTheSample(t *testing.T) {
	got, err := digestHero(pagesWith(`{"parentDigest": {"heroPhoto": {"$asset": "assets/images/mock/digest-hero.jpg"}}}`))
	if err != nil || got != "assets/images/mock/digest-hero.jpg" {
		t.Errorf("the digest picture = %q, %v", got, err)
	}
	if _, err := digestHero(pagesWith(`{}`)); err == nil {
		t.Error("a sample without a digest picture is accepted")
	}
}

func TestTheDigestWeekComesFromTheSample(t *testing.T) {
	got, err := digestWeekSample(pagesWith(`{"parentDigest": {
		"voice": {"teacher": "Ms. Achieng", "seconds": 18, "transcript": "A strong week.", "recording": "assets/audio/digest-voice-note.m4a"},
		"highlights": [{"caption": "Graphs", "subject": "Mathematics", "photo": {"$asset": "assets/images/mock/a.png"}}]}}`))
	if err != nil {
		t.Fatal(err)
	}
	if got.Voice.Teacher != "Ms. Achieng" || got.Voice.Seconds != 18 || got.Voice.Transcript != "A strong week." || got.Voice.Recording != "assets/audio/digest-voice-note.m4a" {
		t.Errorf("voice = %+v", got.Voice)
	}
	if len(got.Highlights) != 1 || got.Highlights[0].Subject != "Mathematics" || got.Highlights[0].Photo.Path != "assets/images/mock/a.png" {
		t.Errorf("highlights = %+v", got.Highlights)
	}
	if _, err := digestWeekSample(pagesWith(`{"parentDigest": {"highlights": []}}`)); err == nil {
		t.Error("a sample without a voice note is accepted")
	}
}

func TestADigestWeeksRegisterRunsFromMondayToToday(t *testing.T) {
	monday := time.Date(2026, 12, 14, 0, 0, 0, 0, time.UTC)
	for now, want := range map[string]int{
		"2026-12-14T08:00:00+03:00": 1, // Monday
		"2026-12-16T15:00:00+03:00": 3, // Wednesday
		"2026-12-19T10:00:00+03:00": 5, // Saturday
	} {
		at, err := time.Parse(time.RFC3339, now)
		if err != nil {
			t.Fatal(err)
		}
		if days := schoolDaysSoFar(monday, at); len(days) != want || days[0] != "2026-12-14" {
			t.Errorf("by %s the register runs %v, want %d days from Monday", now, days, want)
		}
	}
}
