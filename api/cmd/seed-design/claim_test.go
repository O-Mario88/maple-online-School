package main

import (
	"encoding/json"
	"testing"
)

const sampleClaim = `{
  "art": {"panel": {"$asset": "src/mock/images/claim-panel.jpg"}, "scanner": {"$asset": "src/mock/images/claim-scanner.jpg"},
          "card": {"$asset": "src/mock/images/claim-card.jpg"}},
  "codeLength": 8, "code": "7KQ2-M9XA",
  "match": {"name": "Amina Nakato", "cls": "S3 East", "school": "Kampala Hill School", "adm": "KHS/24/118"}
}`

func TestTheSampleClaimBecomesAnOpenClaimCode(t *testing.T) {
	c, err := claimFromExport(json.RawMessage(sampleClaim))
	if err != nil {
		t.Fatal(err)
	}
	if c.code != "7KQ2-M9XA" || c.learner != "Amina Nakato" || c.class != "S3 East" || c.level != "S3" || c.school != "Kampala Hill School" {
		t.Errorf("the claim as the design shows it: %+v", c)
	}
	// The photo panel, the scan frame and the example card are drawn by the real page.
	if len(c.assets) != 3 || c.assets["claim/claim-scanner.jpg"] != "src/mock/images/claim-scanner.jpg" || c.assets["claim/claim-panel.jpg"] != "src/mock/images/claim-panel.jpg" || c.assets["claim/claim-card.jpg"] == "" {
		t.Errorf("the page's pictures: %v", c.assets)
	}
}

func TestASampleClaimNeedsAValidCode(t *testing.T) {
	if _, err := claimFromExport(json.RawMessage(`{"code": "OIL0-1111", "match": {"name": "A", "cls": "S3", "school": "B"}}`)); err == nil {
		t.Error("a code with letters a claim code never uses is refused")
	}
}
