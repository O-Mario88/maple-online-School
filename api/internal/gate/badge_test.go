package gate

import (
	"strings"
	"testing"
)

func TestABadgeReadsBackOnlyWithItsKey(t *testing.T) {
	key := []byte("a key long enough for badges, 32b")
	code := EncodeBadge(key, Badge{School: 7, Person: 42, Version: 2})
	if !strings.HasPrefix(code, "MPL1.7.42.2.") {
		t.Fatalf("code = %q", code)
	}
	got, err := DecodeBadge(key, code)
	if err != nil || got != (Badge{School: 7, Person: 42, Version: 2}) {
		t.Fatalf("decode = %+v, %v", got, err)
	}
	if _, err := DecodeBadge([]byte("another key entirely, also long"), code); err == nil {
		t.Error("a badge signed with another key was accepted")
	}
	forged := strings.Replace(code, "MPL1.7.42.", "MPL1.7.43.", 1)
	if _, err := DecodeBadge(key, forged); err == nil {
		t.Error("a badge for another person with the same signature was accepted")
	}
	for _, bad := range []string{"", "MPL1", "MPL1.7.42.2", "XYZ1.7.42.2.abc", "MPL1.a.42.2.abc", "MPL1.7.42.0." + strings.Repeat("A", 22), "https://example.com"} {
		if _, err := DecodeBadge(key, bad); err == nil {
			t.Errorf("%q was read as a badge", bad)
		}
	}
}
