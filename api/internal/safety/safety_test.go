package safety

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

// messageCase is one line of testdata/message_cases.json, the list the app's copy of this rule is tested on too
// (mobile/src/lib/squad.test.ts): the text, and why it is held ("" when it may be sent).
type messageCase struct {
	Text string `json:"text"`
	Held string `json:"held"`
}

// kindOf names the reason Check gives the way the app's rule does.
func kindOf(reason string) string {
	switch {
	case reason == "":
		return ""
	case reason == ContactHidden:
		return "contact"
	case strings.HasPrefix(reason, "Share links"):
		return "link"
	case strings.HasPrefix(reason, "Please keep it kind"):
		return "unkind"
	case strings.HasPrefix(reason, "Keep messages under"):
		return "long"
	case strings.HasPrefix(reason, "Type a message"):
		return "empty"
	}
	return "unknown: " + reason
}

func TestCheckHoldsContactDetailsAndLetsArithmeticThrough(t *testing.T) {
	raw, err := os.ReadFile("testdata/message_cases.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []messageCase
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	if len(cases) == 0 {
		t.Fatal("no cases to check")
	}
	for _, c := range cases {
		if got := kindOf(Check(c.Text)); got != c.Held {
			t.Errorf("Check(%q) = %q, want %q", c.Text, got, c.Held)
		}
	}
}

func TestCheckRefusesAMessageThatIsTooLong(t *testing.T) {
	if got := kindOf(Check(strings.Repeat("a", maxSafeMessage+1))); got != "long" {
		t.Errorf("a message over the limit = %q, want long", got)
	}
}
