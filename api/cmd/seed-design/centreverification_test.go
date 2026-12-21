package main

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/prospectus"
)

const verificationSample = `{"counts":{"centres":1,"results":1,"profiles":1},
	"centres":[{"school":{"name":"Riverside High School","slug":"riverside"},"sent":{"by":"Peter Agaba","at":"2026-12-07T07:24:00Z"},"centre_number":"U0418","exam":"UCE","year":2027,
	  "venues":[{"code":"U0418","name":"Riverside High School","kind":"main","places":200},{"code":"U0419","name":"Riverside High School Annex","kind":"annex","places":80}],
	  "certificate":{"ref":"UNEB-1","valid_from":"2026-02-01","valid_until":"2028-01-31"},"checked":{"by":"Maple","at":"2026-12-08T11:07:00Z"},
	  "documents":[{"key":"certificate","label":"Centre registration certificate","file_name":"C.png","status":"accepted"}]}],
	"results":[{"school":{"name":"Riverside High School","slug":"riverside"},"sent":{"by":"Peter Agaba","at":"2026-12-08T09:12:00Z"},"exam":"UACE","year":2025,
	  "pass_rate":94,"candidates":156,"distinctions":52,"credits":61,"passes":34}],
	"profiles":[{"school":{"name":"Riverside High School","slug":"riverside"},"sent":{"by":"Peter Agaba","at":"2026-12-11T07:10:00Z"},
	  "shown":{"name":"Riverside High School","tagline":"","clubs":[],"projects":[]},"content":{"name":"Riverside High School","tagline":"By the lake","clubs":["Chess"],"projects":[]}}]}`

func TestTheVerificationSampleAgreesWithItself(t *testing.T) {
	for name, c := range map[string]struct{ was, is, wrong string }{
		"agrees":                        {"", "", ""},
		"a count that isn't the list's": {`"results":1`, `"results":2`, "counts"},
		"a rate its grades don't give":  {`"pass_rate":94`, `"pass_rate":95`, "94%"},
		"a venue number twice":          {`"code":"U0419"`, `"code":"U0418"`, "twice"},
		"a check without documents":     {`"status":"accepted"`, `"status":"pending"`, "checked"},
		"nobody who sent it":            {`"by":"Peter Agaba"`, `"by":""`, "who sent"},
		"a profile that says nothing":   {`"tagline":"By the lake","clubs":["Chess"]`, `"tagline":"","clubs":[]`, "changes nothing"},
	} {
		raw := strings.Replace(verificationSample, c.was, c.is, 1)
		if c.was != "" && raw == verificationSample {
			t.Fatalf("%s: nothing to replace", name)
		}
		_, err := verificationFromExport(json.RawMessage(raw))
		if (err == nil) != (c.wrong == "") || (err != nil && !strings.Contains(err.Error(), c.wrong)) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestAProfileKeepsWhatTheSampleDoesNotChange(t *testing.T) {
	x, err := verificationFromExport(json.RawMessage(verificationSample))
	if err != nil {
		t.Fatal(err)
	}
	shown := prospectus.Content{Name: "Riverside High School", About: "Science and innovation.", Staff: 25, Sports: []string{"Football"}}
	got := x.Profiles[0].over(shown, nil)
	if got.Tagline != "By the lake" || len(got.Clubs) != 1 || got.About != shown.About || got.Staff != 25 || len(got.Sports) != 1 {
		t.Errorf("sent %+v", got)
	}
}
