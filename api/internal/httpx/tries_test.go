package httpx

import (
	"testing"
	"time"
)

func TestTriesGivenBackDoNotCount(t *testing.T) {
	now := time.Date(2026, 12, 25, 8, 0, 0, 0, time.UTC)
	tries := NewTries(2, time.Minute)
	tries.now = func() time.Time { return now }

	for range 5 {
		if !tries.Take("amina") {
			t.Fatal("a try that was given back still counted")
		}
		tries.GiveBack("amina")
	}
	if !tries.Take("amina") || !tries.Take("amina") || tries.Take("amina") {
		t.Fatal("two tries are allowed, and the third is not")
	}
	if !tries.Take("joel") {
		t.Error("one person's tries counted against another")
	}
	now = now.Add(time.Minute + time.Second)
	if !tries.Take("amina") {
		t.Error("the tries never came back")
	}
	now = now.Add(2 * time.Minute)
	tries.GiveBack("amina") // the window it was taken in is over
	if !tries.Take("amina") || !tries.Take("amina") || tries.Take("amina") {
		t.Error("a try given back late made room for a third")
	}
}
