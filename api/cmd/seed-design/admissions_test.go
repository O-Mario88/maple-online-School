package main

import (
	"encoding/json"
	"testing"
)

const admissionsSample = `{"admissionsHub": {
	"terms": ["Term 3, 2026", "Term 2, 2026"],
	"kpis": [{"key": "inquiries", "now": 320, "before": 229}, {"key": "started", "now": 2048, "before": 1484},
	         {"key": "enrolled", "now": 1038, "before": 731}],
	"conversionBefore": 5.7,
	"stageTotals": {"New": 320, "Enrolled": 1038},
	"inquiries": [], "campaigns": []
}, "schoolGrowth": {
	"funnel": [{"key": "impressions", "count": 28340}, {"key": "admissions", "count": 5320}, {"key": "started", "count": 2048}, {"key": "enrolled", "count": 1038}],
	"uniqueVisitors": 12360
}}`

func admissionsSampleExport(t *testing.T, raw string) admissionsExport {
	t.Helper()
	var x admissionsExport
	if err := json.Unmarshal([]byte(raw), &x); err != nil {
		t.Fatal(err)
	}
	return x
}

func TestTheAdmissionsSampleGivesEachMeasureThisTermAndLast(t *testing.T) {
	now, before, err := admissionsTargets(admissionsSampleExport(t, admissionsSample))
	if err != nil {
		t.Fatal(err)
	}
	if now["inquiries"] != 320 || before["inquiries"] != 229 || now["stage:New"] != 320 || now["stage:Enrolled"] != 1038 {
		t.Fatalf("now %v before %v", now, before)
	}
	if now["impressions"] != 28340 || now["admissions_visits"] != 5320 || now["unique_visitors"] != 12360 {
		t.Fatalf("funnel: %v", now)
	}
	// 731 enrolments over 12,825 unique visitors is the design's 5.7% for last term.
	if before["unique_visitors"] != 12825 {
		t.Fatalf("last term's unique visitors: %d", before["unique_visitors"])
	}
}

func TestAFunnelThatDisagreesWithThePagesFiguresIsRefused(t *testing.T) {
	x := admissionsSampleExport(t, admissionsSample)
	x.Growth.Funnel[2].Count = 2000
	if _, _, err := admissionsTargets(x); err == nil {
		t.Fatal("a funnel at odds with the page's applications started was accepted")
	}
}
