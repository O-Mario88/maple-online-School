package main

import (
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
)

const securitySampleJSON = `{"security": {
	"TODAY": "2026-10-26",
	"events": [{"id": "log_1", "at": "2026-10-26T14:32:00+03:00", "user": "Mary N.", "avatar": {"$asset": "assets/images/mock/pp-mary.png"}, "type": "User Management", "action": "Updated user role", "severity": "Critical"}],
	"failedLogins": {"labels": ["00:00", ""], "values": [21, 22]},
	"dashStats": [
		{"label": "Privileged Admin Actions", "value": "1,248", "delta": "12%", "caption": "last 30 days"},
		{"label": "Cross-Tenant Alerts", "value": "3", "caption": "open now"},
		{"label": "Erasure Requests", "value": "28", "caption": "GDPR / deletion pending"},
		{"label": "Failed Logins (24h)", "value": "412", "delta": "9%", "down": true, "good": true, "caption": "blocked by rate limits"},
		{"label": "Admin 2FA Coverage", "value": "94%", "caption": "6 admins without 2FA", "progress": 0.94}
	]
}}`

func TestTheSampleSecurityTilesAreReadAsFiguresAndChanges(t *testing.T) {
	s, err := securityFromExport(commandPagesWith(securitySampleJSON))
	if err != nil {
		t.Fatal(err)
	}
	if s.day.Format(securityDayLayout) != "2026-10-26" || s.day.Location() != eat {
		t.Errorf("day %v", s.day)
	}
	want := map[string]int64{"privileged": 1248, "erasure": 28, "failed_logins": 412, "admins": 100, "admins_without_2fa": 6}
	for m, n := range want {
		if s.figures[m] != n {
			t.Errorf("%s = %d; want %d", m, s.figures[m], n)
		}
	}
	if s.changes["privileged"] != 12 || s.changes["failed_logins"] != -9 {
		t.Errorf("changes %v; a change down is negative", s.changes)
	}
	if key := s.photoKey(&assetRef{Path: "assets/images/mock/PP-Mary.png"}); key != "security/pp-mary.png" || s.photos[key] == "" {
		t.Errorf("photo key %q, kept %v", key, s.photos)
	}
}

func TestSecurityBringsForwardWhatTheRecordsDoNotCount(t *testing.T) {
	s, err := securityFromExport(commandPagesWith(securitySampleJSON))
	if err != nil {
		t.Fatal(err)
	}
	rec := command.SecurityPage{Figures: map[string]int64{"privileged": 48, "failed_logins": 388, "erasure": 2}}
	got := securityForward(s, rec)
	if got["privileged"] != 1200 || got["failed_logins"] != 24 || got["erasure"] != 26 || got["admins"] != 100 || got["change:failed_logins"] != -9 {
		t.Errorf("brought forward %v", got)
	}
}

func TestASampleWithoutSecurityEventsIsRefused(t *testing.T) {
	if _, err := securityFromExport(commandPagesWith(`{"security": {"TODAY": "2026-10-26"}}`)); err == nil {
		t.Error("an empty security sample was read")
	}
}
