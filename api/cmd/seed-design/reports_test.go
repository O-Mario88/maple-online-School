package main

import (
	"encoding/json"
	"testing"
)

func TestReportsFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"priorYear": {"4000": 5960000000, "6000": 2310000000},
		"cashFlowYtd": {"operating": 3420000000, "investing": -1240000000, "financing": -320000000}
	}`)
	got, err := reportsFromExport(raw)
	if err != nil {
		t.Fatalf("reportsFromExport: %v", err)
	}
	if got.priorYear["4000"] != 5_960_000_000 || got.cfOperating != 3_420_000_000 || got.cfInvesting != -1_240_000_000 {
		t.Fatalf("unexpected reports seed: %+v", got)
	}
}
