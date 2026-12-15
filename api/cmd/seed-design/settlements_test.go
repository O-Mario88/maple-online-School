package main

import (
	"encoding/json"
	"testing"
)

func TestSettlementsFromExportValidatesAndParses(t *testing.T) {
	raw := json.RawMessage(`{
		"batches": [{"id":"ST-1","provider":"Stripe","period":"Oct 25 – Oct 31","transactions":120,"gross":1000000,"fees":20000,"refunds":0,"deposit":980000}],
		"settlementTotals": {"expected":1000000,"deposits":980000,"reconciled":980000,"unreconciled":0,"batches":1,"exceptions":0,"autoMatched":120,"matchedPct":99.1},
		"flow": {"labels":["Oct 1","Oct 4"],"expected":[100,200],"deposit":[95,198],"reconciled":[95,198]},
		"reconParts": [{"label":"Reconciled","value":980000,"color":"#15803D"}],
		"topDifferences": [{"label":"Bank Deposit Shortage","amount":-10000,"icon":"building"}],
		"breakdown": [{"label":"Stripe","pct":100,"color":"#1E6BFF"}],
		"providerCounts": [{"label":"Stripe","count":1}],
		"providerColor": {"Stripe":"#1E6BFF"},
		"bankAccounts": ["Stanbic – Main (UGX)"]
	}`)
	got, err := settlementsFromExport(raw)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if len(got.batches) != 1 || got.batches[0].ID != "ST-1" || got.totals.AutoMatched != 120 {
		t.Fatalf("unexpected seed: %+v", got)
	}
	if _, err := settlementsFromExport(json.RawMessage(`{"batches":[]}`)); err == nil {
		t.Fatal("expected error for empty batches")
	}
}
