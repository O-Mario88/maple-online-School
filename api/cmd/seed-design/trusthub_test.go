package main

import (
	"strings"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
)

const trustHubSample = `{"trust": {
	"hubStats": [
		{"label": "Teacher Applications", "value": "124", "delta": "24%"},
		{"label": "Auto-Approved (Low Risk)", "value": "86", "delta": "18%"},
		{"label": "Needs Human Review", "value": "28", "delta": "33%"},
		{"label": "High Risk / Blocked", "value": "10", "delta": "150%"},
		{"label": "Subject Quality Flags", "value": "17", "delta": "41%"},
		{"label": "Minor-Safeguarding Alerts", "value": "5", "delta": "67%"}
	],
	"hubTeachers": [
		{"n": 1, "id": "TCH-1", "appId": "TCH-2026-004321", "name": "Agnes Nakato", "email": "agnes.nakato@gmail.com", "flag": "UG", "city": "Kampala, Uganda",
		 "qualification": "B.Ed (Hons)", "subjects": "Mathematics\nPhysics", "risk": "Low", "date": "Oct 26, 2026", "time": "14:32", "status": "ready",
		 "avatar": {"$asset": "assets/images/mock/Agnes.jpg"}, "aiSummary": "All checks passed.",
		 "results": [{"label": "Identity Verification", "text": "Match found", "state": "ok", "view": false},
		             {"label": "Academic Credentials", "text": "Verified with issuer", "state": "ok", "view": true}]},
		{"n": 7, "id": "TCH-7", "appId": "TCH-2026-004327", "name": "Fatima Issa", "email": "fatima.issa@gmail.com", "flag": "TZ", "city": "Dar es Salaam, Tanzania",
		 "qualification": "Diploma (Secondary)", "subjects": "Business", "risk": "High", "date": "Oct 25, 2026", "time": "18:33", "status": "blocked",
		 "aiSummary": "The certificate image has been edited.",
		 "results": [{"label": "Document Authenticity", "text": "Certificate altered", "state": "fail"}]}
	],
	"hubCases": {
		"Subject Quality": [{"n": 1, "id": "CQ-1042", "title": "S3 Chemistry: Organic Basics", "owner": "Brian Ssali", "flag": "UG",
			"signal": "Quality score 61", "risk": "Medium", "reported": "Oct 26, 09:40", "status": "Needs Review", "ai": "Four videos fail to load."}],
		"Appeals": [{"n": 1, "id": "AP-0044", "title": "Appeal: rejected application", "owner": "Halima Juma", "flag": "TZ",
			"signal": "New certificate uploaded", "risk": "Low", "reported": "Oct 26, 07:15", "status": "Open", "ai": "The new certificate verifies."}]
	},
	"hubTabCounts": {"Teacher Verification": 28, "Subject Quality": 17, "Copyright & IP": 9, "Minor Safeguarding": 5, "Reported Content": 7, "Appeals": 4}
}}`

func TestTheSampleHubIsReadWithItsApplicationsCasesAndFigures(t *testing.T) {
	s, err := trustHubFromExport(commandPagesWith(trustHubSample))
	if err != nil {
		t.Fatal(err)
	}
	if len(s.Applications) != 2 || len(s.Cases) != 2 {
		t.Fatalf("%d applications and %d cases", len(s.Applications), len(s.Cases))
	}
	agnes := s.Applications[0]
	if agnes.Ref != "TCH-1" || agnes.AppID != "TCH-2026-004321" || agnes.City != "Kampala, Uganda" || agnes.Subjects != "Mathematics\nPhysics" ||
		agnes.Position != 1 || agnes.PhotoKey != "trust/agnes.jpg" || agnes.PhotoPath != "assets/images/mock/Agnes.jpg" ||
		!agnes.AppliedAt.Equal(time.Date(2026, 10, 26, 14, 32, 0, 0, eat)) || !strings.Contains(string(agnes.Results), `"view":true`) {
		t.Fatalf("Agnes as stored: %+v", agnes)
	}
	if s.Applications[1].PhotoKey != "" || s.Applications[1].Status != "blocked" {
		t.Fatalf("Fatima as stored: %+v", s.Applications[1])
	}
	quality := s.Cases[0]
	if quality.Tab != "Subject Quality" || quality.Ref != "CQ-1042" || quality.Position != 1 ||
		!quality.ReportedAt.Equal(time.Date(2026, 10, 26, 9, 40, 0, 0, eat)) {
		t.Fatalf("a case is reported in the sample's year: %+v", quality)
	}
	if s.Figures["needs_review"] != 28 || s.Changes["high_risk"] != 150 || s.Tabs["Copyright & IP"] != 9 || s.Tabs["Teacher Verification"] != 28 {
		t.Fatalf("figures %v, changes %v, tabs %v", s.Figures, s.Changes, s.Tabs)
	}
}

func TestTheHubBringsForwardWhatItsRecordsDontCount(t *testing.T) {
	s, err := trustHubFromExport(commandPagesWith(trustHubSample))
	if err != nil {
		t.Fatal(err)
	}
	recorded := command.TrustHubPage{
		Figures: map[string]int64{"applications": 118, "auto_approved": 0, "needs_review": 46, "high_risk": 13, "quality_flags": 3, "safeguarding": 2},
		Tabs:    map[string]int64{"Teacher Verification": 118, "Subject Quality": 3, "Copyright & IP": 2, "Minor Safeguarding": 2, "Reported Content": 3, "Appeals": 2},
	}
	fwd := trustHubForward(s, recorded)
	want := map[string]int64{
		"applications": 6, "auto_approved": 86, "needs_review": -18, "high_risk": -3, "quality_flags": 14, "safeguarding": 3,
		"change:applications": 24, "change:safeguarding": 67,
		"tab:teachers": -90, "tab:subject-quality": 14, "tab:copyright": 7, "tab:minor-safeguarding": 3, "tab:reported-content": 4, "tab:appeals": 2,
	}
	for m, v := range want {
		if fwd[m] != v {
			t.Errorf("%s brought forward %d, want %d", m, fwd[m], v)
		}
	}
	if len(fwd) != 18 {
		t.Errorf("%d measures brought forward, want the 6 tiles, their 6 changes and the 6 tabs: %v", len(fwd), fwd)
	}
}

func TestTheSampleHubNeedsEveryTileAndTab(t *testing.T) {
	missing := strings.Replace(trustHubSample, `"Appeals": 4`, `"Appeal": 4`, 1)
	if _, err := trustHubFromExport(commandPagesWith(missing)); err == nil || !strings.Contains(err.Error(), "Appeals") {
		t.Fatalf("a tab without its count: %v", err)
	}
	unknown := strings.Replace(trustHubSample, `"Needs Human Review"`, `"Needs a Person"`, 1)
	if _, err := trustHubFromExport(commandPagesWith(unknown)); err == nil {
		t.Fatal("a tile the hub doesn't know was accepted")
	}
}
