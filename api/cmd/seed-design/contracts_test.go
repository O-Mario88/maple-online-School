package main

import (
	"testing"
	"time"
)

const contractsSample = `{"platformFinance": {"commercial": {
	"contracts": [
		{"id": "CON-2026-0143", "ref": "SCH-00184", "institution": "Hope Valley Schools", "type": "Enterprise", "value": 1200000000, "discount": 10,
		 "commissionRate": 3, "start": "2026-01-01", "end": "2028-12-31", "billing": "Annual", "stage": "Signed", "milestone": "Invoice (Q4)", "milestoneDate": "2026-11-15"},
		{"id": "CON-2026-0152", "ref": "SCH-00930", "institution": "Mbarara High School", "type": "Content License", "value": 96000000, "discount": 0,
		 "commissionRate": 3, "start": "2027-01-01", "end": "2027-12-31", "billing": "Annual", "stage": "Draft", "milestone": "Send proposal", "milestoneDate": "2026-11-08"}
	]
}}}`

func TestTheSampleContractsBecomeMaplesContracts(t *testing.T) {
	// 39 days after the sample's today (31 October).
	now := time.Date(2026, 12, 9, 9, 0, 0, 0, time.UTC)
	list, err := contractsFromExport(commandPagesWith(contractsSample), now)
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 2 {
		t.Fatalf("both sample contracts: %+v", list)
	}
	hope, draft := list[0], list[1]
	want := sampleContract{
		Number: "CON-2026-0143", Reference: "SCH-00184", Institution: "Hope Valley Schools", Type: "Enterprise", ValueUGX: 1_200_000_000,
		DiscountPct: 10, CommissionPct: 3, StartsOn: "2026-02-09", EndsOn: "2029-02-08", Billing: "Annual", Stage: "Signed",
		Milestone: "Invoice (Q4)", MilestoneOn: "2026-12-24",
	}
	if hope != want {
		t.Errorf("the signed contract, moved by 39 days:\n got %+v\nwant %+v", hope, want)
	}
	if draft.Stage != "Draft" || draft.StartsOn != "2027-02-09" || draft.MilestoneOn != "2026-12-17" {
		t.Errorf("the draft: %+v", draft)
	}

	for _, bad := range []string{
		`{"platformFinance": {"commercial": {"contracts": []}}}`,
		`{"platformFinance": {"commercial": {"contracts": [{"id": "CON-2026-0001", "institution": "A", "type": "Barter", "value": 1, "start": "2026-01-01", "end": "2026-12-31", "billing": "Annual", "stage": "Draft"}]}}}`,
		`{"platformFinance": {"commercial": {"contracts": [{"id": "CON-2026-0001", "institution": "A", "type": "Service", "value": 1, "discount": 20, "start": "2026-01-01", "end": "2026-12-31", "billing": "Annual", "stage": "Draft"}]}}}`,
		`{"platformFinance": {"commercial": {"contracts": [{"id": "CON-2026-0001", "institution": "A", "type": "Service", "value": 1, "start": "2026-01-01", "end": "2025-12-31", "billing": "Annual", "stage": "Draft"}]}}}`,
	} {
		if _, err := contractsFromExport(commandPagesWith(bad), now); err == nil {
			t.Errorf("accepted %s", bad)
		}
	}
}
