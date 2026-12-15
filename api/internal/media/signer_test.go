package media

import (
	"strings"
	"testing"
	"time"
)

func TestASignedLinkOpensOneImageUntilItExpires(t *testing.T) {
	s := NewSigner([]byte("media-test-key-media-test-key-1234"), time.Hour)
	now := time.Date(2026, 11, 7, 9, 0, 0, 0, time.UTC)
	exp, sig := s.sign("abc", now)
	// A link lasts to the end of the next hour window, so one made at 09:59 still opens at 10:30.
	if !s.valid("abc", exp, sig, now.Add(119*time.Minute)) {
		t.Error("open until the next window ends")
	}
	if s.valid("abc", exp, sig, now.Add(121*time.Minute)) {
		t.Error("closed after it")
	}
	if s.valid("other", exp, sig, now) {
		t.Error("a signature opens only its own image")
	}
	if !strings.HasPrefix(s.URL("abc", now), "/api/v1/media/abc/?exp=") {
		t.Errorf("link: %s", s.URL("abc", now))
	}
}

func TestLinksLastAWholeHourWhateverTheMinute(t *testing.T) {
	// Links are signed to the end of an hour window, so a page's images keep the same address
	// (and the browser's copy) for a while instead of changing on every request.
	s := NewSigner([]byte("media-test-key-media-test-key-1234"), time.Hour)
	a := s.URL("abc", time.Date(2026, 11, 7, 9, 5, 0, 0, time.UTC))
	b := s.URL("abc", time.Date(2026, 11, 7, 9, 50, 0, 0, time.UTC))
	if a != b {
		t.Errorf("same window, same link: %s %s", a, b)
	}
}
