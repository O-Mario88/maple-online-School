package main

import (
	"slices"
	"testing"
	"time"
)

func TestTheSampleChartsUnlabelledPointsFallHalfwayBetweenTheirNeighbours(t *testing.T) {
	labels := []string{"Oct 1", "", "Oct 5", "", "Oct 9", "", "Oct 13", "Oct 17", "Oct 21", "Oct 25", "", "Oct 31"}
	days, err := sampleChartDays(labels, time.Date(2026, time.October, 31, 0, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	if want := []int{30, 28, 26, 24, 22, 20, 18, 14, 10, 6, 3, 0}; !slices.Equal(days, want) {
		t.Errorf("days before today: %v, want %v", days, want)
	}
}

func TestTheWindowBeforeComesFromTheValueTilesChange(t *testing.T) {
	s := sampleTransactions{Totals: map[string]int64{"value": 1_124_000, "count": 1_000, "successful": 970}}
	s.Stats = append(s.Stats, struct {
		Label string `json:"label"`
		Delta string `json:"delta"`
	}{Label: "Total Transaction Value", Delta: "12.4%"})
	got, err := previousWindow(s)
	if err != nil {
		t.Fatal(err)
	}
	if got["previous:value"] != 1_000_000 || got["previous:count"] != 890 || got["previous:successful"] != 849 {
		t.Errorf("the window before: %v", got)
	}
}
