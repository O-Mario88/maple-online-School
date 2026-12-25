package main

import (
	"regexp"
	"testing"
	"time"
)

func TestTheDesignConsentLinkIsOneTheAPIOpens(t *testing.T) {
	if !regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`).MatchString(designConsentToken) {
		t.Errorf("the design consent token %q isn't the shape the API reads", designConsentToken)
	}
	for _, other := range []string{designDigestToken, designPayToken} {
		if designConsentToken == other {
			t.Error("the consent link shares a token with another design link")
		}
	}
}

func TestTheConsentSampleComesFromThePages(t *testing.T) {
	got, err := sampleConsent(pagesWith(`{
		"consent": {"child": "Joseph", "familyName": "Nakato", "age": 11, "school": "Mengo Primary School"},
		"guardianConsent": {"defaultMessage": "Please approve it.", "art": {
			"panel": {"$asset": "assets/images/mock/consent-panel.jpg"}, "header": {"$asset": "assets/images/mock/consent-header.png"},
			"email": {"$asset": "assets/images/mock/consent-email.png"}, "whatsapp": {"$asset": "assets/images/mock/consent-whatsapp.png"}}}}`))
	if err != nil {
		t.Fatal(err)
	}
	// The page shows the first name, as a real link does; the account keeps the whole name.
	if got.Child != "Joseph Nakato" || got.Age != 11 || got.School != "Mengo Primary School" || got.Message != "Please approve it." {
		t.Errorf("the sample child = %+v", got)
	}
	want := map[string]string{
		"consent/panel.jpg":  "assets/images/mock/consent-panel.jpg",
		"consent/header.png": "assets/images/mock/consent-header.png",
		"consent/email.png":  "assets/images/mock/consent-email.png",
	}
	if len(got.Pictures) != len(want) {
		t.Fatalf("pictures = %v; want only the ones the page draws (no WhatsApp, which Maple doesn't send)", got.Pictures)
	}
	for key, path := range want {
		if got.Pictures[key] != path {
			t.Errorf("picture %s = %q, want %q", key, got.Pictures[key], path)
		}
	}
	if _, err := sampleConsent(pagesWith(`{"consent": {"child": "Joseph Nakato", "age": 11}, "guardianConsent": {"art": {}}}`)); err == nil {
		t.Error("a sample missing the page's pictures is accepted")
	}
	if _, err := sampleConsent(pagesWith(`{"consent": {"child": "", "age": 0}}`)); err == nil {
		t.Error("a sample with no child is accepted")
	}
}

func TestTheSampleChildIsTheirAgeToday(t *testing.T) {
	now := time.Date(2026, 12, 8, 10, 0, 0, 0, time.UTC)
	dob := birthdayFor(11, now)
	if dob.After(now.AddDate(-11, 0, 0)) || !dob.After(now.AddDate(-12, 0, 0)) {
		t.Errorf("a child of 11 born %s", dob.Format(time.DateOnly))
	}
}

func TestTheConsentChildHasTheirOwnAccount(t *testing.T) {
	if consentEmail("Joseph Nakato") == emailFor("Joseph Nakato") {
		t.Error("the consent sample's child shares an account with the cohort learner of the same name")
	}
}
