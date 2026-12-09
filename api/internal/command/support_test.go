package command

import (
	"testing"
	"time"
)

func TestSupportCountsTheRecordsByTabCategoryAndSLA(t *testing.T) {
	asOf := time.Date(2026, 10, 26, 12, 12, 0, 0, time.UTC)
	tickets := []SupportTicket{
		{Ref: "a", Category: "Technical Issue", Status: "Open", Assignee: "Amina K.", CreatedAt: asOf.Add(-40 * time.Minute), SLAHours: 2},
		{Ref: "b", Category: "Data Request", Status: "Open", Assignee: "Unassigned", CreatedAt: asOf.Add(-25 * time.Hour), SLAHours: 24},
		{Ref: "c", Category: "AI Copilot", Status: "Escalated", Assignee: "Daniel K.", CreatedAt: asOf.Add(-3 * time.Hour), SLAHours: 1},
		{Ref: "d", Category: "Billing & Payments", Status: "Resolved", Assignee: "Ruth N.", CreatedAt: asOf.Add(-48 * time.Hour), SLAHours: 1},
		{Ref: "e", Category: "Billing & Payments", Status: "Awaiting Customer", Assignee: "Amina K.", CreatedAt: asOf.Add(-time.Hour), SLAHours: 12},
	}
	c := supportCounts(tickets, asOf, "Amina K.")
	want := map[string]int64{"total": 5, "open": 2, "resolved": 1, "escalated": 1, "unassigned": 1, "awaiting": 1, "mine": 2, "sla_within": 3, "sla_breached": 2}
	for m, n := range want {
		if c.figures[m] != n {
			t.Errorf("%s = %d; want %d", m, c.figures[m], n)
		}
	}
	if c.categories["Other"] != 1 || c.categories["Billing & Payments"] != 2 || c.categories["Technical Issue"] != 1 {
		t.Errorf("categories %v; want Data Request folded into Other", c.categories)
	}
}

func TestSupportEscalationNoteNamesWhoTakesIt(t *testing.T) {
	if got := escalationNote("L2", "Daniel K.", "Mary N."); got != "Escalated to L2 (Daniel K.) by Mary N." {
		t.Errorf("L2 note %q", got)
	}
	if got := escalationNote("Trust & Safety", "Trust & Safety", "Amina Kato"); got != "Escalated to Trust & Safety by Amina Kato." {
		t.Errorf("T&S note %q", got)
	}
}

func TestSupportReassignsToTheNextTeamMember(t *testing.T) {
	team := []SupportMember{{Name: "Alex R."}, {Name: "Stella M."}, {Name: "Daniel K."}}
	for current, want := range map[string]string{"Alex R.": "Stella M.", "Daniel K.": "Alex R.", "Unassigned": "Alex R.", "Trust & Safety": "Alex R."} {
		if got, ok := nextMember(team, current); !ok || got.Name != want {
			t.Errorf("after %s: %s; want %s", current, got.Name, want)
		}
	}
	if _, ok := nextMember(nil, "Alex R."); ok {
		t.Error("an empty team offered someone")
	}
}
