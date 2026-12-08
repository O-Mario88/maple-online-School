package main

import (
	"encoding/json"
	"testing"
)

func pagesWith(publicPages string) pagesExport {
	return pagesExport{Pages: map[string]json.RawMessage{"publicPages": json.RawMessage(publicPages)}}
}

func TestTheSampleCertificateIsStoredAsTheDesignLearners(t *testing.T) {
	c, err := sampleCertificate(pagesWith(`{"credential": {"id": "CERT-7F3K-21", "holder": "Amina Nakato", "title": "Algebra Foundations",
		"issuer": "Maple Online School", "issued": "14 Aug 2026", "signature": "Ed25519 · valid", "competencies": ["Factorising"]}}`))
	if err != nil {
		t.Fatal(err)
	}
	if c.Code != "CERT-7F3K-21" || c.Title != "Algebra Foundations" || c.Issuer != "Maple Online School" || c.IssuedOn.Format("2006-01-02") != "2026-08-14" || len(c.Competencies) != 1 {
		t.Errorf("the sample's certificate: %+v", c)
	}
}

func TestASampleCertificateNeedsADateAndAnID(t *testing.T) {
	for name, body := range map[string]string{
		"a date it can't read":    `{"credential": {"id": "CERT-1", "title": "A", "issuer": "Maple", "issued": "sometime", "competencies": []}}`,
		"an ID Maple can't print": `{"credential": {"id": "cert 1", "title": "A", "issuer": "Maple", "issued": "14 Aug 2026", "competencies": []}}`,
		"no certificate":          `{}`,
	} {
		if _, err := sampleCertificate(pagesWith(body)); err == nil {
			t.Errorf("%s is refused", name)
		}
	}
}
