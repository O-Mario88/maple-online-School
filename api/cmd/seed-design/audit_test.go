package main

import (
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
)

const auditSampleJSON = `{"security": {
	"TODAY": "2026-10-26",
	"events": [
		{"n": 1, "id": "log_1", "at": "2026-10-26T14:32:00+03:00", "user": "Mary N.", "action": "Updated user role"},
		{"n": 2, "id": "log_2", "at": "2026-10-26T13:18:00+03:00", "user": "David O.", "action": "Admin login"}
	],
	"auditStats": [
		{"label": "Total Events", "value": "24,832", "delta": "18%", "caption": "vs. previous month"},
		{"label": "Critical Events", "value": "32", "delta": "60%", "down": true, "caption": "require review"},
		{"label": "Authentication Events", "value": "12,310", "delta": "16%", "caption": "logins, 2FA, SSO"}
	],
	"eventDetail": {
		"time": "Oct 26, 2026, 14:32:18 (UTC+3)", "ipPlace": "Kampala, Uganda", "reference": "log_20261026_143218_8f2a7c",
		"change": {"field": "Role", "before": "Teacher", "after": "School Admin"}, "agent": "Chrome 118.0 (Mac OS)", "details": "Updated the role.",
		"timeline": [{"time": "14:32:18", "text": "Role updated to School Admin", "by": "Mary N. (Global Admin)"}],
		"related": [{"when": "Oct 26, 2026, 14:20", "text": "User profile viewed", "who": "mary.n@maple.com"}]
	},
	"auditUsers": ["Mary N.", "System"],
	"auditTenants": ["Green Valley Academy"]
}}`

func TestTheSampleAuditLogIsChainedOldestFirst(t *testing.T) {
	a, err := auditFromExport(commandPagesWith(auditSampleJSON))
	if err != nil {
		t.Fatal(err)
	}
	if len(a.chain) != 2 || a.chain[0].ref != "log_2" || a.chain[1].ref != "log_1" {
		t.Fatalf("chain %+v; want the oldest event first", a.chain)
	}
	first, second := a.chain[0], a.chain[1]
	if first.seq != 1 || first.prev != command.ChainGenesis || second.seq != 2 || second.prev != first.hash {
		t.Errorf("links %+v; want each event to carry the one before it", a.chain)
	}
	if want := command.ChainHash(first.hash, "log_1", time.Date(2026, time.October, 26, 14, 32, 0, 0, eat), "Mary N.", "Updated user role"); second.hash != want {
		t.Errorf("log_1's fingerprint %q; want %q", second.hash, want)
	}
	if a.agent != "Chrome 118.0 (Mac OS)" || len(a.users) != 2 || len(a.tenants) != 1 {
		t.Errorf("agent %q, users %v, tenants %v", a.agent, a.users, a.tenants)
	}
}

func TestTheSampleEventDetailIsReadInKampala(t *testing.T) {
	a, err := auditFromExport(commandPagesWith(auditSampleJSON))
	if err != nil {
		t.Fatal(err)
	}
	d := a.detail
	if !d.at.Equal(time.Date(2026, time.October, 26, 14, 32, 18, 0, eat)) || d.ref != "log_1" {
		t.Errorf("detail at %v for %s; want 14:32:18 in Kampala for log_1", d.at, d.ref)
	}
	if len(d.steps) != 1 || !d.steps[0].at.Equal(time.Date(2026, time.October, 26, 14, 32, 18, 0, eat)) {
		t.Errorf("steps %+v; want the step on the detail's day", d.steps)
	}
	if len(d.related) != 1 || !d.related[0].at.Equal(time.Date(2026, time.October, 26, 14, 20, 0, 0, eat)) {
		t.Errorf("related %+v", d.related)
	}
}

func TestTheAuditTilesBringForwardWhatTheRecordsDoNotCount(t *testing.T) {
	a, err := auditFromExport(commandPagesWith(auditSampleJSON))
	if err != nil {
		t.Fatal(err)
	}
	got := auditForward(a, command.AuditPage{Figures: map[string]int64{"total": 300, "critical": 2, "auth": 60}})
	if got["total"] != 24532 || got["critical"] != 30 || got["auth"] != 12250 || got["change:total"] != 18 || got["change:critical"] != -60 {
		t.Errorf("brought forward %v", got)
	}
}
