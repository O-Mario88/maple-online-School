package account

import (
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

func TestAPhoneShowsItsCountryCodeFirstDigitsAndLastDigits(t *testing.T) {
	for phone, want := range map[string]string{
		"+256772123418":    "+256 772 ••• 418",
		"+256 772 123 418": "+256 772 ••• 418",
		"0772123418":       "•••• 418",
	} {
		got := maskPhone(phone)
		if got == nil || *got != want {
			t.Errorf("%q shows as %v, want %q", phone, got, want)
		}
	}
	if maskPhone("12") != nil {
		t.Error("a phone too short to hide shows nothing")
	}
}

func TestTheGuardianIsNamedAsTheFamilyCallsThemAndShownApproved(t *testing.T) {
	a := accountOf(dbgen.LearnerAccountRow{FullName: "Daniel Okello", GuardianName: "Grace Namukasa", GuardianRelationship: "mother"})
	if a.Guardian == nil || *a.Guardian != "Grace Namukasa (Mum) · approved" {
		t.Errorf("guardian: %v", a.Guardian)
	}
	a = accountOf(dbgen.LearnerAccountRow{FullName: "Daniel Okello", GuardianName: "Peter Okello", GuardianRelationship: "uncle"})
	if a.Guardian == nil || *a.Guardian != "Peter Okello (Uncle) · approved" {
		t.Errorf("guardian: %v", a.Guardian)
	}
}
