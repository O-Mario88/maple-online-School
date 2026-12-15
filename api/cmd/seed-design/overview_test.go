package main

import (
	"encoding/json"
	"testing"
)

func TestOverviewFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"northStar": [
			{"label": "Zero-Signup Conversion", "value": "42.8%", "delta": "12%", "from": "From 38.2%", "icon": "userPlus", "tone": "blue"}
		],
		"signups": {
			"visited": 152890, "started": 65420, "completed": 28032,
			"visitors": [3400, 3500], "startedDaily": [1500, 1600], "completedDaily": [620, 680], "conversion": [34.2, 35.1]
		},
		"cohorts": [
			{"cohort": "Oct 1 – 7", "size": 3842, "d1": 79, "d7": 66, "d30": 51},
			{"cohort": "Oct 29 – 31", "size": 1286, "d1": 72, "d7": 58, "d30": null}
		],
		"live": {
			"inProgress": 1248, "teaching": 892, "upcoming": 320, "ended": 36,
			"classes": [{"title": "P5 Mathematics", "teacher": "Mary N.", "students": 24, "progress": 0.55, "photo": "assets/images/mock/livehub-tutor-1.png"}]
		},
		"regions": [{"country": "Uganda", "code": "UG", "users": 8942, "growth": "+32%"}],
		"gmv": {"total": 185600000, "delta": "23%", "months": ["May", "Jun"], "tuition": [34, 41], "resources": [16, 18], "other": [8, 9]},
		"activity": [{"title": "New school registration", "body": "Green Valley Academy (Kenya)", "when": "2 minutes ago", "icon": "building", "tone": "green"}]
	}`)

	seed, err := overviewFromExport(raw)
	if err != nil {
		t.Fatalf("overviewFromExport failed: %v", err)
	}
	if len(seed.northStar) != 1 || len(seed.cohorts) != 2 || seed.cohorts[1].D30 != nil {
		t.Fatalf("unexpected overview seed: %+v", seed)
	}
	if seed.signups.Visited != 152890 || seed.live.InProgress != 1248 || seed.gmv.Total != 185600000 {
		t.Fatalf("unexpected overview totals: %+v", seed)
	}
}
