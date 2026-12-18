package main

import (
	"regexp"
	"testing"
)

func TestTheDesignPayLinkIsOneTheAPIOpens(t *testing.T) {
	if !regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`).MatchString(designPayToken) {
		t.Errorf("the design pay link token %q isn't the shape the API reads", designPayToken)
	}
	if designPayToken == designDigestToken {
		t.Error("the pay link and the digest share a token")
	}
}

func TestThePayLinkLogosComeFromTheSample(t *testing.T) {
	got, err := payLogos(pagesWith(`{"invoicePage": {"methods": {
		"mtn": {"$asset": "assets/images/mock/pay-mtn.jpg"}, "airtel": {"$asset": "assets/images/mock/pay-airtel.jpg"},
		"mpesa": {"$asset": "assets/images/mock/pay-mpesa.jpg"}, "card": {"$asset": "assets/images/mock/pay-card.jpg"}}}}`))
	want := map[string]string{
		"pay/mtn_momo.jpg":     "assets/images/mock/pay-mtn.jpg",
		"pay/airtel_money.jpg": "assets/images/mock/pay-airtel.jpg",
		"pay/card.jpg":         "assets/images/mock/pay-card.jpg",
	}
	if err != nil || len(got) != len(want) {
		t.Fatalf("the pay link's logos = %v, %v; want the three methods Maple collects", got, err)
	}
	for key, path := range want {
		if got[key] != path {
			t.Errorf("logo %s = %q, want %q", key, got[key], path)
		}
	}
	if _, err := payLogos(pagesWith(`{"invoicePage": {"methods": {"mtn": {"$asset": "a.jpg"}}}}`)); err == nil {
		t.Error("a sample missing a method's logo is accepted")
	}
}

// The link opens the invoice the sample's payment page shows, so both builds draw the same family's fees.
func TestThePayLinkOpensTheSamplesInvoice(t *testing.T) {
	got, err := payInvoiceNumber(pagesWith(`{"invoicePage": {"invoice": " INV-2026-00492 "}}`))
	if err != nil || got != "INV-2026-00492" {
		t.Errorf("the link's invoice = %q, %v", got, err)
	}
	if _, err := payInvoiceNumber(pagesWith(`{"invoicePage": {"invoice": ""}}`)); err == nil {
		t.Error("a sample payment page without an invoice is accepted")
	}
}
