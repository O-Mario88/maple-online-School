package main

import (
	"testing"
	"time"
)

func TestAQuestionClosesAtTheNextSixInKampala(t *testing.T) {
	morning := time.Date(2026, 11, 8, 6, 0, 0, 0, time.UTC) // 9:00 in Kampala
	if got := nextKampala(morning, 18); !got.Equal(time.Date(2026, 11, 8, 15, 0, 0, 0, time.UTC)) {
		t.Errorf("later today: %v", got)
	}
	evening := time.Date(2026, 11, 8, 16, 0, 0, 0, time.UTC) // 19:00 in Kampala
	if got := nextKampala(evening, 18); !got.Equal(time.Date(2026, 11, 9, 15, 0, 0, 0, time.UTC)) {
		t.Errorf("tomorrow once it has passed: %v", got)
	}
}
