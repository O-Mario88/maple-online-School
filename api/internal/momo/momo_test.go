package momo

import "testing"

func TestAParentsNumberIsReadWithItsNetwork(t *testing.T) {
	for _, c := range []struct{ country, typed, phone, method string }{
		{"UG", "0772 410 226", "+256772410226", MTN},
		{"UG", "+256 701-553-904", "+256701553904", Airtel},
		{"UG", "790123456", "+256790123456", MTN},
		{"KE", "0712 345 678", "+254712345678", MPesa},
		{"KE", "254110345678", "+254110345678", MPesa},
		{"KE", "0733 345 678", "+254733345678", Airtel},
		{"KE", "0757 345 678", "+254757345678", MPesa},
	} {
		phone, method, ok := Number(c.country, c.typed)
		if !ok || phone != c.phone || method != c.method {
			t.Errorf("%s %q = %q %q %v, want %q %q", c.country, c.typed, phone, method, ok, c.phone, c.method)
		}
	}
	for _, c := range []struct{ country, typed string }{
		{"UG", ""}, {"UG", "0772 410 22"}, {"UG", "0414 123 456"}, {"UG", "0720 123 456"}, {"UG", "+254712345678"}, {"UG", "0772410226 / 0701553904"},
		{"UG", "077241O226"}, {"KE", "0212 345 678"}, {"TZ", "0712 345 678"},
	} {
		if phone, method, ok := Number(c.country, c.typed); ok {
			t.Errorf("%s %q was taken as %q %q", c.country, c.typed, phone, method)
		}
	}
}
