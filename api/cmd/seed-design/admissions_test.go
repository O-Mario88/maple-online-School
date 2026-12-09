package main

import (
	"encoding/json"
	"testing"
	"time"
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

const growthSample = `{"schoolGrowth": {
	"terms": ["Term 3, 2026", "Term 2, 2026"],
	"kpis": [{"key": "views", "now": 12480, "before": 9455}, {"key": "clicks", "now": 4620, "before": 3397},
	         {"key": "likes", "now": 1264, "before": 988}, {"key": "saves", "now": 2087, "before": 1557},
	         {"key": "comments", "now": 328, "before": 276}],
	"reasons": [{"label": "Location (nearby)", "icon": "pin", "count": 380}, {"label": "Sign language support", "icon": "hand", "count": 2}],
	"sections": [{"label": "Overview", "views": 12480}, {"label": "Fees", "views": 3640}],
	"trend": {"views": [1, 2, 3, 4, 5, 6], "applications": [7, 8, 9, 10, 11, 12]}
}}`

func TestTheGrowthSampleKeepsItsOwnFiguresAndTheTrendsMonths(t *testing.T) {
	var x growthExport
	if err := json.Unmarshal([]byte(growthSample), &x); err != nil {
		t.Fatal(err)
	}
	months := make([]time.Time, 6)
	for i := range months {
		months[i] = time.Date(2026, time.Month(6+i), 1, 0, 0, 0, 0, time.UTC)
	}
	now, before, err := growthTargets(x, months)
	if err != nil {
		t.Fatal(err)
	}
	if now["clicks"] != 4620 || before["comments"] != 276 || now["reason:hand:Sign language support"] != 2 ||
		now["section:Fees"] != 3640 || now["trend:views:2026-11"] != 6 || now["trend:applications:2026-06"] != 7 {
		t.Fatalf("now %v before %v", now, before)
	}
	if _, kept := now["section:Overview"]; kept {
		t.Fatal("the Overview's views are the profile views, not brought forward")
	}
	if _, kept := now["views"]; kept {
		t.Fatal("profile views are an admissions figure")
	}
	if _, _, err := growthTargets(x, months[:5]); err == nil {
		t.Fatal("a trend of the wrong length was accepted")
	}
}
