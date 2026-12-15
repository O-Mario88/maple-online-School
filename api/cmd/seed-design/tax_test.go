package main

import (
	"encoding/json"
	"testing"
)

func TestTaxFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"TODAY": "2026-10-26",
		"taxTxns": [
			{"n": 1, "id": "TXN-20261026-001", "date": "2026-10-26", "invoice": "INV-20261026-001", "customer": "Green Valley Academy", "kind": "Institution", "type": "Invoice", "taxable": 12500000, "taxType": "VAT", "method": "Bank Transfer", "notes": "Monthly subscription", "efris": "Submitted", "efrisReceipt": "EFRIS-20261026-7781"},
			{"n": 9, "id": "TXN-20261022-009", "date": "2026-10-22", "invoice": "INV-20261022-009", "customer": "Sunrise Schools", "kind": "Institution", "type": "Withholding", "taxable": 7500000, "taxType": "WHT", "method": "Bank Transfer", "notes": "Monthly subscription", "efris": "Failed"}
		],
		"filings": [
			{"id": "vat-oct", "title": "VAT Return (Oct 2026)", "due": "2026-11-15", "done": false},
			{"id": "efris-oct", "title": "eFRIS Submission (Oct 2026)", "due": "2026-10-20", "done": true, "filedOn": "Oct 20, 2026"}
		],
		"taxTrend": {"labels": ["May", "Jun"], "vat": [96, 138], "wht": [36, 44], "other": [28, 34]},
		"octoberTax": {"VAT": 368400000, "WHT": 28400000, "DST": 8200000, "Other": 7600000},
		"exemptions": [{"item": "School tuition", "rule": "Exempt — VAT Act"}],
		"taxAudit": ["Oct 26, 2026 14:32 • eFRIS sync completed (248 receipts)"]
	}`)

	seed, err := taxFromExport(raw)
	if err != nil {
		t.Fatalf("taxFromExport failed: %v", err)
	}
	if len(seed.txns) != 2 || seed.txns[1].Efris != "Failed" {
		t.Fatalf("unexpected txns: %+v", seed.txns)
	}
	if len(seed.filings) != 2 || !seed.filings[1].Done {
		t.Fatalf("unexpected filings: %+v", seed.filings)
	}
	if seed.octoberTax.VAT != 368400000 || len(seed.trend.Labels) != 2 {
		t.Fatalf("unexpected octoberTax/trend: %+v / %+v", seed.octoberTax, seed.trend)
	}
}
