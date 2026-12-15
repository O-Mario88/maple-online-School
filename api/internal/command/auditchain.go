package command

// The audit log's chain and masking, the rules the design's logic/security.ts sets. Each event is fingerprinted with
// the one before it (FNV-1a over the reference, the moment in Kampala, who and what), so editing or removing an event
// breaks every fingerprint after it. The fingerprint is written when the event is recorded and checked against the
// stored record; it shows an edit, but it is not a signature: anyone who can write the table can rewrite the chain.
// Emails and IP addresses are masked until an admin says why they need them.

import (
	"fmt"
	"strings"
	"time"
	"unicode/utf16"
)

// ChainGenesis is the fingerprint before the first event.
const ChainGenesis = "00000000"

const (
	fnvOffset = 0x811c9dc5
	fnvPrime  = 0x01000193
	// chainMoment is how the design writes an event's moment in the chain ("2026-10-26T14:32:00+03:00").
	chainMoment = "2006-01-02T15:04:05-07:00"
	maskMark    = "•••"
	ipParts     = 4
	keptOfName  = 2
)

// ChainHash fingerprints an event with the one before it, over UTF-16 as the design reads its text.
func ChainHash(prev, ref string, at time.Time, user, action string) string {
	text := prev + "|" + ref + "|" + at.In(eat).Format(chainMoment) + "|" + user + "|" + action
	h := uint32(fnvOffset)
	for _, unit := range utf16.Encode([]rune(text)) {
		h ^= uint32(unit)
		h *= fnvPrime
	}
	return fmt.Sprintf("%08x", h)
}

// ChainLink is an event as the chain stores it.
type ChainLink struct {
	Ref, User, Action, Hash, PrevHash string
	At                                time.Time
}

// VerifyChain recomputes every fingerprint oldest first; the first event that no longer matches is where the log
// was edited.
func VerifyChain(links []ChainLink) (brokenAt string, ok bool) {
	prev := ChainGenesis
	for _, l := range links {
		if l.PrevHash != prev || ChainHash(prev, l.Ref, l.At, l.User, l.Action) != l.Hash {
			return l.Ref, false
		}
		prev = l.Hash
	}
	return "", true
}

// MaskEmail keeps a name's first two letters and the domain ("ma•••@maple.com").
func MaskEmail(email string) string {
	parts := strings.Split(email, "@")
	if len(parts) < 2 || parts[1] == "" {
		return email
	}
	name := utf16.Encode([]rune(parts[0]))
	if len(name) > keptOfName {
		name = name[:keptOfName]
	}
	return string(utf16.Decode(name)) + maskMark + "@" + parts[1]
}

// MaskIP keeps an IPv4 address's network half ("197.210.•.•").
func MaskIP(ip string) string {
	parts := strings.Split(ip, ".")
	if len(parts) != ipParts {
		return ip
	}
	return parts[0] + "." + parts[1] + ".•.•"
}
