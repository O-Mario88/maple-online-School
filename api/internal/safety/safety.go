package safety

import (
	"regexp"
	"strings"
	"unicode/utf8"
)

// Package safety is the check squad chat runs in the app (mobile/src/lib/squad.ts), kept here so the server
// holds every message between a learner and a teacher, and every public comment on a short, to it too: no
// contact details, outside links or unkind words. The two lists must stay the same.

const (
	maxSafeMessage = 500
	// Fewer digits than this in a row is maths or a date, not a phone number.
	phoneDigits = 9
)

var (
	emailPattern  = regexp.MustCompile(`(?i)[^\s@]+@[^\s@]+\.[a-z]{2,}`)
	phonePattern  = regexp.MustCompile(`\+?\d[\d\s().-]{6,}\d`)
	digitPattern  = regexp.MustCompile(`\D`)
	linkPattern   = regexp.MustCompile(`(?i)(https?://|www\.)\S+|\b[a-z0-9-]+\.(com|org|net|co|ug|io|me|ly)(/\S*)?\b`)
	unkindPattern = regexp.MustCompile(`(?i)\b(stupid|idiot|dumb|loser|ugly|shut up|hate you)\b`)
)

// ContactHidden is the reason given for a phone number or an email address.
const ContactHidden = "Phone numbers and email addresses are hidden to keep everyone safe."

// Check is why a message is held back, worded for the person writing it; "" when it may be sent.
func Check(raw string) string {
	text := strings.TrimSpace(raw)
	switch {
	case text == "":
		return "Type a message first."
	case utf8.RuneCountInString(text) > maxSafeMessage:
		return "Keep messages under 500 characters."
	}
	for _, run := range phonePattern.FindAllString(text, -1) {
		if len(digitPattern.ReplaceAllString(run, "")) >= phoneDigits {
			return ContactHidden
		}
	}
	switch {
	case emailPattern.MatchString(text):
		return ContactHidden
	case linkPattern.MatchString(text):
		return "Share links through Shared Resources so a teacher can check them first."
	case unkindPattern.MatchString(text):
		return "Please keep it kind. Messages are moderated."
	}
	return ""
}
