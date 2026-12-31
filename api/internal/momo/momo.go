// Package momo reads the mobile money number a school types for a parent: its full form, and the network that will show
// the parent the request to pay.
package momo

import (
	"slices"
	"strings"
)

// The ways a phone pays, as Maple's payment providers name their methods.
const (
	MTN    = "mtn_momo"
	Airtel = "airtel_money"
	MPesa  = "mpesa"
)

// localDigits is how long a mobile number is after its country code, in Uganda and in Kenya.
const localDigits = 9

// Each network's numbers in each country, by how they begin after the country code. The Uganda Communications Commission and
// Kenya's Communications Authority give each network its own.
var (
	ugandaMTN    = []string{"76", "77", "78", "79"}
	ugandaAirtel = []string{"70", "74", "75"}
	kenyaAirtel  = []string{"73", "750", "751", "752", "753", "754", "755", "756", "762", "78", "100", "101", "102", "103", "104", "105", "106", "107", "108"}
)

// Number reads a number typed in a country (UG or KE) as +256772410226 with how it pays, and false for one that isn't a
// number of a network Maple can ask there. In Kenya every number that isn't Airtel's is asked through M-Pesa.
func Number(country, typed string) (phone, method string, ok bool) {
	code := map[string]string{"UG": "256", "KE": "254"}[country]
	if code == "" {
		return "", "", false
	}
	local, ok := localPart(code, typed)
	if !ok {
		return "", "", false
	}
	method = methodOf(country, local)
	return "+" + code + local, method, method != ""
}

func localPart(code, typed string) (string, bool) {
	var b strings.Builder
	for _, r := range typed {
		switch {
		case r >= '0' && r <= '9':
			b.WriteRune(r)
		case !strings.ContainsRune(" +-().", r):
			return "", false
		}
	}
	d := b.String()
	switch {
	case len(d) == localDigits+len(code) && strings.HasPrefix(d, code):
		d = d[len(code):]
	case len(d) == localDigits+1 && d[0] == '0':
		d = d[1:]
	}
	return d, len(d) == localDigits
}

func methodOf(country, local string) string {
	begins := func(prefixes []string) bool {
		return slices.ContainsFunc(prefixes, func(p string) bool { return strings.HasPrefix(local, p) })
	}
	switch {
	case country == "UG" && begins(ugandaMTN):
		return MTN
	case country == "UG" && begins(ugandaAirtel), country == "KE" && begins(kenyaAirtel):
		return Airtel
	case country == "KE" && (local[0] == '7' || local[0] == '1'):
		return MPesa
	}
	return ""
}
