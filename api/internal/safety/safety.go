package safety

import (
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

// Package safety is the check squad chat runs in the app (mobile/src/lib/squad.ts), kept here so the server
// holds every squad message, every message between a learner and a teacher, and every public comment on a short,
// to it too: no contact details, outside links or unkind words. The two copies must stay the same: both are
// tested on testdata/message_cases.json.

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
	// A hyphen with space on both sides is a subtraction, unless the run starts the way a phone number does.
	subtractionPattern = regexp.MustCompile(`\s+-\s+`)
	phoneStartPattern  = regexp.MustCompile(`^\(?(\+|0\d)`)
	// A decimal such as 3.14159265 or 0.03125 is a number, however many digits follow the point.
	decimalPattern = regexp.MustCompile(`^(0|[1-9]\d{0,2})\.\d+$`)
)

// looksLikePhone says whether a run of digits and separators is a phone number and not arithmetic. Each side of
// a subtraction is judged on its own, and a decimal is never one; a run that starts with + or a zero and a digit
// is judged whole, since a sum does not start that way.
func looksLikePhone(run string) bool {
	run = strings.TrimSpace(run)
	pieces := []string{run}
	if !phoneStartPattern.MatchString(run) {
		pieces = subtractionPattern.Split(run, -1)
	}
	for _, piece := range pieces {
		piece = strings.TrimFunc(piece, func(r rune) bool { return unicode.IsSpace(r) || r == '(' || r == ')' })
		if decimalPattern.MatchString(piece) {
			continue
		}
		if len(digitPattern.ReplaceAllString(piece, "")) >= phoneDigits {
			return true
		}
	}
	return false
}

// ContactHidden is the reason given for a phone number or an email address.
const ContactHidden = "Phone numbers and email addresses are hidden to keep everyone safe."

// HideContacts is text with every phone number, email address and link taken out, for text that leaves Maple. A sum
// is not a phone number.
func HideContacts(text string) string {
	const hidden = "[contact]"
	text = emailPattern.ReplaceAllString(text, hidden)
	text = linkPattern.ReplaceAllString(text, hidden)
	return phonePattern.ReplaceAllStringFunc(text, func(run string) string {
		if looksLikePhone(run) {
			return hidden
		}
		return run
	})
}

const linkRefused = "Share links through Shared Resources so a teacher can check them first."

// CheckSquad is Check for a room with moderators: a message whose only fault is a link is not refused (reason is
// ""), and held says that a moderator must see it before anybody else does.
func CheckSquad(raw string) (reason string, held bool) {
	reason = Check(raw)
	if reason != linkRefused {
		return reason, false
	}
	if reason = Check(linkPattern.ReplaceAllString(raw, "link")); reason != "" {
		return reason, false
	}
	return "", true
}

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
		if looksLikePhone(run) {
			return ContactHidden
		}
	}
	switch {
	case emailPattern.MatchString(text):
		return ContactHidden
	case linkPattern.MatchString(text):
		return linkRefused
	case unkindPattern.MatchString(text):
		return "Please keep it kind. Messages are moderated."
	}
	return ""
}
