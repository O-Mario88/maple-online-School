package gate

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"strconv"
	"strings"
)

// A QR badge names a school, a person and the badge's version, signed so that it can't be forged or moved to
// someone else: "MPL1.<school>.<person>.<version>.<signature>". Reprinting a badge raises its version, so an old one
// is refused; revoking it is recorded against the person (school_badges).

const (
	badgeScheme   = "MPL1"
	badgeParts    = 5
	signatureSize = 16
)

// ErrNotABadge is a code that isn't a Maple badge, or whose signature doesn't hold.
var ErrNotABadge = errors.New("not a Maple badge")

// Badge is what a badge's QR code says.
type Badge struct {
	School  int64
	Person  int64
	Version int32
}

func badgeBody(b Badge) string {
	return fmt.Sprintf("%s.%d.%d.%d", badgeScheme, b.School, b.Person, b.Version)
}

func badgeSignature(key []byte, body string) string {
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(body))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil)[:signatureSize])
}

// EncodeBadge is the text a badge's QR code holds.
func EncodeBadge(key []byte, b Badge) string {
	body := badgeBody(b)
	return body + "." + badgeSignature(key, body)
}

// DecodeBadge reads a scanned code, checking its signature.
func DecodeBadge(key []byte, code string) (Badge, error) {
	parts := strings.Split(strings.TrimSpace(code), ".")
	if len(parts) != badgeParts || parts[0] != badgeScheme {
		return Badge{}, ErrNotABadge
	}
	school, err1 := strconv.ParseInt(parts[1], 10, 64)
	person, err2 := strconv.ParseInt(parts[2], 10, 64)
	version, err3 := strconv.ParseInt(parts[3], 10, 32)
	if err1 != nil || err2 != nil || err3 != nil || school <= 0 || person <= 0 || version <= 0 {
		return Badge{}, ErrNotABadge
	}
	b := Badge{School: school, Person: person, Version: int32(version)}
	if !hmac.Equal([]byte(parts[4]), []byte(badgeSignature(key, badgeBody(b)))) {
		return Badge{}, ErrNotABadge
	}
	return b, nil
}

// BadgeKey is the key badges are signed with, made from the server's signing key so that it is never the same key.
func BadgeKey(serverKey []byte) []byte {
	mac := hmac.New(sha256.New, serverKey)
	mac.Write([]byte("maple qr badge v1"))
	return mac.Sum(nil)
}
