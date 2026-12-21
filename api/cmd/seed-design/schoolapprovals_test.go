package main

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/prospectus"
)

const approvalsSample = `{"counts":{"results":1,"profiles":1},
	"results":[{"school":{"name":"Riverside High School","slug":"riverside"},"sent":{"by":"Peter Agaba","at":"2026-12-08T09:12:00Z"},"exam":"UACE","year":2025,
	  "pass_rate":94,"candidates":156,"distinctions":52,"credits":61,"passes":34}],
	"profiles":[{"school":{"name":"Riverside High School","slug":"riverside"},"sent":{"by":"Peter Agaba","at":"2026-12-11T07:10:00Z"},
	  "shown":{"name":"Riverside High School","tagline":"","clubs":[],"projects":[]},"content":{"name":"Riverside High School","tagline":"By the lake","clubs":["Chess"],"projects":[]}}]}`

func TestTheApprovalsSampleAgreesWithItself(t *testing.T) {
	for name, c := range map[string]struct{ was, is, wrong string }{
		"agrees":                        {"", "", ""},
		"a count that isn't the list's": {`"results":1`, `"results":2`, "counts"},
		"a rate its grades don't give":  {`"pass_rate":94`, `"pass_rate":95`, "94%"},
		"nobody who sent it":            {`"by":"Peter Agaba"`, `"by":""`, "sent by"},
		"a profile that says nothing":   {`"tagline":"By the lake","clubs":["Chess"]`, `"tagline":"","clubs":[]`, "changes nothing"},
	} {
		raw := strings.Replace(approvalsSample, c.was, c.is, 1)
		if c.was != "" && raw == approvalsSample {
			t.Fatalf("%s: nothing to replace", name)
		}
		_, err := approvalsFromExport(json.RawMessage(raw))
		if (err == nil) != (c.wrong == "") || (err != nil && !strings.Contains(err.Error(), c.wrong)) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestAProfileKeepsWhatTheSampleDoesNotChange(t *testing.T) {
	x, err := approvalsFromExport(json.RawMessage(approvalsSample))
	if err != nil {
		t.Fatal(err)
	}
	shown := prospectus.Content{Name: "Riverside High School", About: "Science and innovation.", Staff: 25, Sports: []string{"Football"}}
	got := x.Profiles[0].over(shown, nil)
	if got.Tagline != "By the lake" || len(got.Clubs) != 1 || got.About != shown.About || got.Staff != 25 || len(got.Sports) != 1 {
		t.Errorf("sent %+v", got)
	}
}
