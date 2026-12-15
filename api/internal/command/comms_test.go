package command

import (
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestAMessageIsTrimmedAndKeptWithinItsLength(t *testing.T) {
	if got, no := commsBody("  Good morning team!  "); no != nil || got != "Good morning team!" {
		t.Fatalf("got %q, %v", got, no)
	}
	for _, body := range []string{"", "   \n ", strings.Repeat("a", maxCommsBody+1)} {
		if _, no := commsBody(body); no == nil || no.status != http.StatusBadRequest || no.code != "invalid" {
			t.Errorf("%d characters: %+v", len(body), no)
		}
	}
	if _, no := commsBody(strings.Repeat("é", maxCommsBody)); no != nil {
		t.Errorf("4000 letters are allowed, got %+v", no)
	}
}

func TestANewConversationIsReadAsNameColonMessage(t *testing.T) {
	cases := []struct{ text, name, body string }{
		{"Hope International: the Term 3 timetable is ready", "Hope International", "the Term 3 timetable is ready"},
		{"Curriculum Team: 10:00 works: see you", "Curriculum Team", "10:00 works: see you"},
		{"Just a note to the team", "New conversation", "Just a note to the team"},
		{"Bursar:", "New conversation", "Bursar:"},
	}
	for _, c := range cases {
		name, body, no := newConversation(c.text)
		if no != nil || name != c.name || body != c.body {
			t.Errorf("%q: got %q / %q, %+v", c.text, name, body, no)
		}
	}
	if _, _, no := newConversation(strings.Repeat("n", maxCommsName+1) + ": hello"); no == nil || no.code != "invalid" {
		t.Errorf("a name over %d characters is refused, got %+v", maxCommsName, no)
	}
	if _, _, no := newConversation("  "); no == nil {
		t.Error("an empty conversation is refused")
	}
}

func TestAPreviewNamesTheWriterByFirstNameAndIsShortened(t *testing.T) {
	if got := commsPreview("James Ochieng", "This looks good."); got != "James: This looks good." {
		t.Errorf("got %q", got)
	}
	long := commsPreview("Mary N.", strings.Repeat("word ", 80))
	if n := len([]rune(long)); n > commsPreviewLength || !strings.HasSuffix(long, "…") {
		t.Errorf("a long preview is cut to %d letters with an ellipsis, got %d %q", commsPreviewLength, n, long)
	}
	if got := commsPreview("Mary N.", "line one\nline two"); got != "Mary: line one line two" {
		t.Errorf("lines are joined, got %q", got)
	}
}

func TestMentionsAreTheCapitalisedNamesAfterAnAt(t *testing.T) {
	got := CommsMentions("Updated the plan. @Mary please sign off, cc @Grace-N and email@example.com @lower")
	if strings.Join(got, ",") != "Mary,Grace-N" {
		t.Errorf("got %v", got)
	}
	if got := CommsMentions("no one"); got == nil || len(got) != 0 {
		t.Errorf("no mentions is an empty list, got %#v", got)
	}
}

func TestAMeetingIsBookedForTenTomorrowInKampala(t *testing.T) {
	now := time.Date(2026, 10, 26, 22, 30, 0, 0, time.UTC) // 01:30 on the 27th in Kampala
	got := nextMeeting(now)
	if want := time.Date(2026, 10, 28, 10, 0, 0, 0, eat); !got.Equal(want) {
		t.Errorf("got %v, want %v", got.In(eat), want)
	}
}

func TestATaskIsTrimmedAndKeptWithinItsLength(t *testing.T) {
	if got, no := commsTask(" Review the P5 plan "); no != nil || got != "Review the P5 plan" {
		t.Fatalf("got %q %+v", got, no)
	}
	for _, body := range []string{"", strings.Repeat("t", maxCommsTask+1)} {
		if _, no := commsTask(body); no == nil || no.status != http.StatusBadRequest {
			t.Errorf("%d characters: %+v", len(body), no)
		}
	}
}

func TestOnlyTheKnownReactionsAreAccepted(t *testing.T) {
	for _, e := range []string{"👍", "❤️"} {
		if !commsReaction(e) {
			t.Errorf("%s is a reaction", e)
		}
	}
	for _, e := range []string{"", "<script>", strings.Repeat("👍", 20)} {
		if commsReaction(e) {
			t.Errorf("%q isn't a reaction", e)
		}
	}
}
