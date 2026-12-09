package main

import (
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
)

const supportSampleJSON = `{"security": {
	"NOW": "2026-10-26T12:12:00Z",
	"tickets": [
		{"n": 1, "id": "TK-20261026-001", "subject": "Cannot join live class", "category": "Technical Issue", "user": "Agnes Nakato",
			"description": "Student is unable to join.", "created": "2026-10-26T11:32:00Z", "status": "Open", "assignee": "Alex R.",
			"notes": ["Checked LiveKit logs.", "Asked the learner to refresh."]},
		{"n": 2, "id": "TK-20261025-008", "subject": "Student data correction", "category": "Data Request", "user": "Robert Kimani",
			"description": "Student data correction.", "created": "2026-10-25T13:20:00Z", "status": "Open", "assignee": "Unassigned", "notes": []}
	],
	"supportStats": [
		{"label": "Total Tickets", "value": "342", "delta": "28%"},
		{"label": "Avg. Response Time", "value": "4h 12m", "delta": "38%", "down": true, "good": true},
		{"label": "Satisfaction (CSAT)", "value": "4.7 / 5", "delta": "12%", "caption": "from 4.2"}
	],
	"supportTabs": [{"label": "All Tickets", "count": 342}, {"label": "My Tickets", "count": 12}, {"label": "Unassigned", "count": 14}],
	"volume": {"labels": ["Oct 1", "Oct 31"], "created": [3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 4], "resolved": [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2], "escalated": [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]},
	"categories": [{"label": "Technical Issue", "count": 109}, {"label": "Other", "count": 17}],
	"sla": {"within": 305, "breached": 37},
	"supportAgent": "Alex R.", "l2Lead": "Daniel K.", "assignees": ["Alex R.", "Daniel K."]
}}`

func TestTheSampleSupportDeskIsReadWithItsMomentAndFigures(t *testing.T) {
	s, err := supportFromExport(commandPagesWith(supportSampleJSON))
	if err != nil {
		t.Fatal(err)
	}
	if !s.now.Equal(time.Date(2026, 10, 26, 12, 12, 0, 0, time.UTC)) {
		t.Errorf("moment %v", s.now)
	}
	want := map[string]int64{"total": 342, "mine": 12, "unassigned": 14, "response_minutes": 252, "csat_tenths": 47, "csat_before_tenths": 42,
		"sla_within": 305, "sla_breached": 37, "category:technical-issue": 109, "category:other": 17}
	for m, n := range want {
		if s.figures[m] != n {
			t.Errorf("%s = %d; want %d", m, s.figures[m], n)
		}
	}
	if s.changes["total"] != 28 || s.changes["response_minutes"] != -38 || s.changes["csat_tenths"] != 12 {
		t.Errorf("changes %v; want a fall in response time as a negative change", s.changes)
	}
	if len(s.days) != 31 || s.days[0].created != 3 || s.days[30].created != 4 || !s.days[30].day.Equal(time.Date(2026, 10, 31, 0, 0, 0, 0, time.UTC)) {
		t.Errorf("days %+v; want October's 31 from the moment's month", s.days)
	}
	if len(s.team) != 2 || s.team[1].name != "Daniel K." || !s.team[1].lead || s.team[0].lead {
		t.Errorf("team %+v; want the L2 lead marked", s.team)
	}
}

func TestTheSampleTicketsKeepTheirConversationAndNotesNewestFirst(t *testing.T) {
	s, err := supportFromExport(commandPagesWith(supportSampleJSON))
	if err != nil {
		t.Fatal(err)
	}
	tk := s.tickets[0]
	if len(tk.messages) != 2 || tk.messages[0].author != "Agnes Nakato" || tk.messages[1].author != "Alex R." || tk.earlier != sampleConversation-2 {
		t.Errorf("conversation %+v with %d earlier; want the requester, the agent's reply and those before", tk.messages, tk.earlier)
	}
	if len(tk.notes) != 2 || tk.notes[0].body != "Checked LiveKit logs." || !tk.notes[0].at.After(tk.notes[1].at) || tk.notes[0].at.After(s.now) {
		t.Errorf("notes %+v; want the newest first, none after the moment", tk.notes)
	}
}

func TestTheDeskBringsForwardWhatItsRecordsDontCount(t *testing.T) {
	s, err := supportFromExport(commandPagesWith(supportSampleJSON))
	if err != nil {
		t.Fatal(err)
	}
	records := command.SupportPage{
		Figures:    map[string]int64{"total": 2, "unassigned": 1, "sla_within": 2},
		Categories: []command.SupportCategory{{Label: "Technical Issue", Count: 1}, {Label: "Other", Count: 1}},
		Days:       make([]command.SupportDay, 31),
	}
	records.Days[30] = command.SupportDay{Created: 1}
	fwd, days := s.forward(records)
	if fwd["total"] != 340 || fwd["unassigned"] != 13 || fwd["category:technical-issue"] != 108 || fwd["response_minutes"] != 252 || fwd["counted_at"] != s.now.Unix() {
		t.Errorf("brought forward %v", fwd)
	}
	if fwd["change:response_minutes"] != -38 {
		t.Errorf("change brought forward %d", fwd["change:response_minutes"])
	}
	if days[30].created != 3 || days[0].created != 3 {
		t.Errorf("days %+v; want the records taken off the day they were raised", days[30])
	}
}
