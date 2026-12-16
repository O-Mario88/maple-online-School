package media

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"strconv"
	"time"
)

// Signer makes and checks image links. A link carries its expiry and an HMAC of the image's id and
// that expiry; it lasts to the end of the next window, so the images on a page keep one address
// (and the browser's copy) for a while.
type Signer struct {
	key    []byte
	window time.Duration
}

// sigBytes is how much of the HMAC a link carries: 128 bits.
const sigBytes = 16

// NewSigner signs with key (kept apart from the session key by the "media|" prefix) per window.
func NewSigner(key []byte, window time.Duration) *Signer {
	return &Signer{key: append([]byte("media|"), key...), window: window}
}

func (s *Signer) mac(id string, exp int64) string {
	m := hmac.New(sha256.New, s.key)
	m.Write([]byte(id + "|" + strconv.FormatInt(exp, 10)))
	return hex.EncodeToString(m.Sum(nil)[:sigBytes])
}

func (s *Signer) sign(id string, now time.Time) (int64, string) {
	exp := now.Truncate(s.window).Add(2 * s.window).Unix()
	return exp, s.mac(id, exp)
}

func (s *Signer) valid(id string, exp int64, sig string, now time.Time) bool {
	return now.Unix() <= exp && hmac.Equal([]byte(sig), []byte(s.mac(id, exp)))
}

// Query is the signed query ("exp=…&sig=…") for id, for links other packages serve.
func (s *Signer) Query(id string, now time.Time) string {
	exp, sig := s.sign(id, now)
	return "exp=" + strconv.FormatInt(exp, 10) + "&sig=" + sig
}

// Valid reports whether a link's exp and sig were signed for id and haven't expired at now.
func (s *Signer) Valid(id string, exp int64, sig string, now time.Time) bool {
	return s.valid(id, exp, sig, now)
}

// URL is the signed path to an image, relative to the API.
func (s *Signer) URL(id string, now time.Time) string {
	exp, sig := s.sign(id, now)
	return "/api/v1/media/" + id + "/?exp=" + strconv.FormatInt(exp, 10) + "&sig=" + sig
}
