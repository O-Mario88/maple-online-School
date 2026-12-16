package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

const trustQueueSample = `{"trust": {
	"queue": [
		{"n": 1, "id": "APP-2026-00123", "name": "Sarah Namubiru", "country": "Uganda", "flag": "UG", "subjects": "Mathematics", "level": "Primary, Lower Sec",
		 "avatar": {"$asset": "assets/images/mock/Sarah.JPG"}, "checks": [{"label": "Identity Verified", "state": "ok"}], "score": 92,
		 "safeguarding": "clear", "status": "ready", "submitted": "Oct 18, 2026", "time": "10:24 AM", "history": []},
		{"n": 3, "id": "APP-2026-00121", "name": "Grace Achieng", "country": "Kenya", "flag": "KE", "subjects": "Sciences", "level": "Primary, Lower Sec",
		 "checks": [{"label": "Identity Mismatch", "state": "fail"}], "score": 76,
		 "safeguarding": "alert", "status": "flagged", "submitted": "Oct 17, 2026", "time": "06:42 PM", "history": []},
		{"n": 11, "id": "APP-2026-00211", "name": "Brian Ssali", "country": "Uganda", "flag": "UG", "subjects": "English", "level": "Lower Sec",
		 "checks": [], "score": 70, "safeguarding": "clear", "status": "approved", "submitted": "Oct 1, 2026", "time": "13:02 PM", "history": []}
	],
	"queueStats": [
		{"label": "Total Applications", "value": "2", "delta": "18% from last month"},
		{"label": "Ready for Review", "value": "1", "caption": "50% of total"},
		{"label": "In Review", "value": "0", "caption": "0% of total"},
		{"label": "Flagged", "value": "1", "delta": "50% of total"}
	],
	"summary": {
		"confidence": "High Confidence",
		"rows": [{"label": "Identity Verification", "result": "Verified", "pct": 98}],
		"fit": [{"label": "Subject Expertise", "value": 94}],
		"documents": [
			{"title": "National ID / Passport", "file": "id.pdf"},
			{"title": "Academic Certificates", "file": "degree_certificate.pdf"}
		]
	}
}}`

func TestTheSampleQueueIsReadWithItsChecksReadDocumentsAndChange(t *testing.T) {
	s, err := trustQueueFromExport(commandPagesWith(trustQueueSample))
	if err != nil {
		t.Fatal(err)
	}
	if len(s.Screenings) != 3 || s.Change != 18 {
		t.Fatalf("the queue: %d applications, change %d", len(s.Screenings), s.Change)
	}
	sarah := s.Screenings[0]
	at := time.Date(2026, 10, 18, 10, 24, 0, 0, eat)
	if sarah.Ref != "APP-2026-00123" || sarah.Flag != "UG" || sarah.Level != "Primary, Lower Sec" || sarah.Score != 92 || sarah.Status != "ready" ||
		!sarah.SubmittedAt.Equal(at) || sarah.Position != 1 || sarah.PhotoKey != "trust/sarah.jpg" || sarah.PhotoPath != "assets/images/mock/Sarah.JPG" {
		t.Fatalf("Sarah as stored: %+v", sarah)
	}
	var read struct {
		Confidence string `json:"confidence"`
		Rows       []any  `json:"rows"`
		Fit        []any  `json:"fit"`
	}
	if err := json.Unmarshal(sarah.Read, &read); err != nil || read.Confidence != "High Confidence" || len(read.Rows) != 1 || len(read.Fit) != 1 {
		t.Fatalf("Sarah's AI read is the reference's: %s %v", sarah.Read, err)
	}
	if !strings.Contains(string(sarah.Checks), `"Identity Verified"`) {
		t.Fatalf("checks: %s", sarah.Checks)
	}
	grace := s.Screenings[1]
	if grace.Read != nil || grace.PhotoKey != "" || grace.Safeguarding != "alert" || grace.Position != 3 ||
		!grace.SubmittedAt.Equal(time.Date(2026, 10, 17, 18, 42, 0, 0, eat)) {
		t.Fatalf("Grace as stored: %+v", grace)
	}
	if !s.Screenings[2].SubmittedAt.Equal(time.Date(2026, 10, 1, 13, 2, 0, 0, eat)) {
		t.Fatalf("the sample's \"13:02 PM\" is 1:02 in the afternoon: %v", s.Screenings[2].SubmittedAt)
	}
	if d := grace.Documents; len(d) != 2 || d[0].File != "grace_id.pdf" || d[0].Title != "National ID / Passport" || d[1].File != "degree_certificate.pdf" {
		t.Fatalf("each applicant's documents, the first named for them: %+v", d)
	}
}

func TestTheSampleQueueMustAddUpToItsTiles(t *testing.T) {
	wrong := strings.Replace(trustQueueSample, `"label": "Flagged", "value": "1"`, `"label": "Flagged", "value": "25"`, 1)
	if _, err := trustQueueFromExport(commandPagesWith(wrong)); err == nil || !strings.Contains(err.Error(), "Flagged") {
		t.Fatalf("a tile the rows don't add up to: %v", err)
	}
}
