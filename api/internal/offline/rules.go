// Package offline is Maple Secure Offline Learning, step 1 (docs/offline-learning.md): which learners may
// save books to open without a connection, the devices they save them on, and the licences that let a
// saved book open. Only paid Premium opens it (never the free month); a licence lasts at most seven days and
// never past Premium, and only the learner renews it, by asking. Licences are signed by Maple, so the app can
// check one offline.
package offline

import (
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
)

const (
	// MaxOffline is the longest a saved book opens without the learner renewing it.
	MaxOffline = 168 * time.Hour
	// MaxDevices is the most devices a learner saves books on at once.
	MaxDevices = 3
	premium    = "premium"
)

// kampala is the school's clock (UTC+3 all year): Premium paid to a day lasts to that day's end there.
var kampala = time.FixedZone("EAT", 3*60*60)

// PremiumUntil is when a learner's paid Premium ends, or false when they hold none at now.
func PremiumUntil(sub access.Subscription, now time.Time) (time.Time, bool) {
	if sub.PaidUntil == nil || sub.Tier != premium {
		return time.Time{}, false
	}
	y, m, d := sub.PaidUntil.Date()
	end := time.Date(y, m, d+1, 0, 0, 0, 0, kampala)
	if !now.Before(end) {
		return time.Time{}, false
	}
	return end, true
}

// Expiry is when a licence issued or renewed at now stops opening its book: seven days on, or when
// Premium ends if that is sooner.
func Expiry(now, premiumEnds time.Time) time.Time {
	limit := now.Add(MaxOffline)
	if premiumEnds.Before(limit) {
		return premiumEnds
	}
	return limit
}

// Claims are what a licence says, signed by Maple.
type Claims struct {
	Version   int    `json:"v"`
	License   string `json:"license"`
	User      int64  `json:"user"`
	Device    string `json:"device"`
	Item      string `json:"item"`
	Package   string `json:"package"`
	IssuedAt  string `json:"issued_at"`
	ExpiresAt string `json:"expires_at"`
}

// sign is the licence token: its claims as base64url JSON, a dot, and Maple's Ed25519 signature of that text.
func sign(key ed25519.PrivateKey, c Claims) (string, error) {
	raw, err := json.Marshal(c)
	if err != nil {
		return "", fmt.Errorf("write licence: %w", err)
	}
	body := base64.RawURLEncoding.EncodeToString(raw)
	return body + "." + base64.RawURLEncoding.EncodeToString(ed25519.Sign(key, []byte(body))), nil
}

// stamp is a time as licences and the API write it.
func stamp(t time.Time) string { return t.UTC().Format(time.RFC3339Nano) }
