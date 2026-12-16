package main

import (
	"encoding/json"
	"testing"
)

func TestProfitabilityFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"learners": {"paying": 221000, "newYtd": 64000, "monthlyChurn": 0.032, "months": 10},
		"dimensions": {
			"By Region": [
				{"name": "Uganda", "revenue": 34.2, "direct": 36, "learners": 38},
				{"name": "Kenya", "revenue": 21.9, "direct": 22.5, "learners": 20}
			],
			"By Curriculum": [{"name": "UNEB (Uganda)", "revenue": 38.4, "direct": 36, "learners": 40}],
			"By Subscription Plan": [{"name": "Standard (Classes + Support)", "revenue": 34.6, "direct": 34, "learners": 35.4}],
			"By Channel": [{"name": "Direct (Web & App)", "revenue": 46, "direct": 44, "learners": 50}]
		},
		"costSplit": [
			{"account": "6200", "parts": [{"name": "Cloud & Infrastructure", "amount": 290000000, "icon": "cloud"}]},
			{"account": "5100", "parts": [{"name": "Teacher Payouts", "amount": 2980000000, "icon": "people"}]}
		],
		"courses": [
			{"name": "Mathematics (UNEB)", "learners": 36500, "revenue": 1036000000, "directRatio": 0.36}
		],
		"profitTrend": {
			"labels": ["Jan", "Feb"],
			"revenue": [815, 845],
			"direct": [345, 355]
		}
	}`)

	seed, err := profitabilityFromExport(raw)
	if err != nil {
		t.Fatalf("profitabilityFromExport failed: %v", err)
	}
	if seed.learners.Paying != 221000 || seed.learners.NewYtd != 64000 || seed.learners.Months != 10 {
		t.Fatalf("unexpected learners: %+v", seed.learners)
	}
	if seed.churnPPM() != 32000 {
		t.Fatalf("expected churnPPM 32000, got %d", seed.churnPPM())
	}
	if len(seed.dimensions["By Region"]) != 2 {
		t.Fatalf("expected 2 regions, got %d", len(seed.dimensions["By Region"]))
	}
	if len(seed.costSplit) != 2 || seed.costSplit[0].Account != "6200" {
		t.Fatalf("unexpected costSplit: %+v", seed.costSplit)
	}
	if len(seed.courses) != 1 || seed.courses[0].Name != "Mathematics (UNEB)" {
		t.Fatalf("unexpected courses: %+v", seed.courses)
	}
	if len(seed.trend.Labels) != 2 || seed.trend.Revenue[1] != 845 {
		t.Fatalf("unexpected trend: %+v", seed.trend)
	}
}
