package sms

import (
	"strings"
	"testing"
	"unicode/utf8"
)

func TestATextReadsMapleThenTheTitleThenTheMessage(t *testing.T) {
	if got := Text("Support pack from Sarah", "  Try the practice set tonight. "); got != "Maple: Support pack from Sarah. Try the practice set tonight." {
		t.Errorf("text = %q", got)
	}
	if got := Text("Support pack from Sarah", ""); got != "Maple: Support pack from Sarah." {
		t.Errorf("a text with no message: %q", got)
	}
}

func TestALongTextIsCutToTwoMessages(t *testing.T) {
	got := Text("Support pack", strings.Repeat("ò", 400))
	if n := utf8.RuneCountInString(got); n != MaxRunes || !strings.HasSuffix(got, "…") {
		t.Errorf("a long text is cut to %d characters ending in an ellipsis: %d %q", MaxRunes, n, got[len(got)-8:])
	}
}
