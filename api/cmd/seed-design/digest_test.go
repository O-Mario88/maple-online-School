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
