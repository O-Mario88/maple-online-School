package workfiles

import (
	"net/http/httptest"
	"testing"
)

// A learner's photo of their working must not stay on a phone a family shares.
func TestServeAsksForNoCopyToBeKept(t *testing.T) {
	rec := httptest.NewRecorder()
	Serve(rec, "my-working.jpg", "image/jpeg", []byte("picture"))
	if got := rec.Header().Get("Cache-Control"); got != "private, no-store" {
		t.Errorf("Cache-Control = %q, want private, no-store", got)
	}
}
