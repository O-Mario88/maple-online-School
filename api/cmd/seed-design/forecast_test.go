package main

import (
	"encoding/json"
	"testing"
)

func TestForecastFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"months": ["Nov 2026", "Dec 2026"],
		"plan": [
			{"name": "Subscriptions", "kind": "revenue", "values": [567000000, 601000000]},
			{"name": "Teacher Payouts", "kind": "variable", "values": [180000000, 192000000]},
			{"name": "Salaries", "kind": "fixed", "values": [384000000, 386000000]}
		],
		"treasury": {
			"opening": 5920400000,
			"openingLabel": "Opening Cash (Nov 1, 2026)",
			"collectedInMonth": 0.8,
			"lastRevenue": 480000000,
			"capex": [0, 120000000],
			"financing": [175000000, 175000000],
			"runwayTarget": 12,
			"reserveMonths": 3,
			"liquidityTarget": 1.5,
			"lastYear": {"revenue": 11376000000, "expenses": 8078880000}
		}
	}`)

	seed, err := forecastFromExport(raw)
	if err != nil {
		t.Fatalf("forecastFromExport failed: %v", err)
	}
	if len(seed.months) != 2 || seed.months[0] != "Nov 2026" {
		t.Fatalf("unexpected months: %+v", seed.months)
	}
	if len(seed.plan) != 3 || seed.plan[0].Values[1] != 601000000 {
		t.Fatalf("unexpected plan: %+v", seed.plan)
	}
	if seed.treasury.Opening != 5920400000 || seed.treasury.CollectedInMonth != 0.8 {
		t.Fatalf("unexpected treasury: %+v", seed.treasury)
	}
}
