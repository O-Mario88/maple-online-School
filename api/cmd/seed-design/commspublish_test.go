package main

import (
	"encoding/json"
	"testing"
)

func TestCommsPublishFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"announcements": [
			{"n": 1, "id": "ann-1", "title": "Term 3 Registration", "preview": "Register early...", "body": "Register early.", "audience": "Students", "category": "Academic", "categoryIcon": "cap", "status": "Published", "date": "Oct 24, 2026\n10:00 AM", "reach": 12460, "engagement": 28, "clicks": 3520, "priority": "High", "thumb": "assets/images/mock/ann-thumb-1.png", "publishedAt": "Oct 24, 2026, 10:00 AM by Mary N.", "attachment": {"name": "Registration_Guide.pdf", "size": "1.8 MB"}}
		],
		"announcementTotals": {"all": 86, "Published": 72, "Scheduled": 6, "Draft": 8, "Archived": 0},
		"broadcasts": [
			{"n": 1, "id": "bc-1", "title": "Term 3 Registration", "preview": "Register early...", "audience": "Students", "channels": ["Email", "SMS"], "status": "Sent", "when": "Oct 24, 2026\n10:00 AM", "reach": 12460, "open": 88, "click": 24, "thumb": "assets/images/mock/ann-thumb-1.png"}
		],
		"broadcastTotals": {"all": 124, "Scheduled": 18, "Sending": 3, "Completed": 95, "Failed": 8},
		"audienceSizes": {"Students": 31240, "Parents": 18620, "Teachers": 3480, "School Administrators": 412},
		"templates": [{"title": "Term registration open", "content": "Registration is open."}]
	}`)

	seed, err := commsPublishFromExport(raw)
	if err != nil {
		t.Fatalf("commsPublishFromExport failed: %v", err)
	}
	if len(seed.announcements) != 1 || seed.announcements[0].Attachment == nil {
		t.Fatalf("unexpected announcements: %+v", seed.announcements)
	}
	if len(seed.broadcasts) != 1 || len(seed.broadcasts[0].Channels) != 2 {
		t.Fatalf("unexpected broadcasts: %+v", seed.broadcasts)
	}
	if len(seed.templates) != 1 || seed.audienceSizes["Students"] != 31240 {
		t.Fatalf("unexpected templates/audienceSizes: %+v / %+v", seed.templates, seed.audienceSizes)
	}
}
