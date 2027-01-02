package studyrecs

import (
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/laterchecks"
)

func TestWhatLaterMarkedWorkSaysAboutARecommendation(t *testing.T) {
	day := func(n int) time.Time { return time.Date(2026, 10, 1, 9, 0, 0, 0, eat).AddDate(0, 0, n) }
	on := func(n int) string { return day(n).Format(time.DateOnly) }
	alone := func(id int64, level string, n int) check { return check{id: id, level: level, on: day(n), alone: true} }
	helped := func(id int64, level string, n int) check { return check{id: id, level: level, on: day(n)} }
	for _, c := range []struct {
		name, before string
		checks       []check
		want         verdict
	}{
		{"nothing marked since", "further_practice", nil, verdict{}},
		{"the first fresh piece passes", "further_practice", []check{alone(1, "demonstrating", 0)},
			verdict{state: "reassessed", result: "improved", resultID: 1, next: on(2)}},
		{"better, but not there yet", "further_practice", []check{alone(1, "developing", 0)},
			verdict{state: "reassessed", result: "improved", resultID: 1}},
		{"no better", "developing", []check{alone(1, "developing", 0)}, verdict{state: "reassessed", result: "unchanged", resultID: 1}},
		{"worse", "developing", []check{alone(1, "further_practice", 0)}, verdict{state: "reassessed", result: "declined", resultID: 1}},
		{"no work before to compare with", "", []check{alone(1, "demonstrating", 0)},
			verdict{state: "reassessed", result: "unknown", resultID: 1, next: on(2)}},
		{"passing again two days on is a check done, not yet kept", "developing", []check{alone(1, "demonstrating", 0), alone(2, "demonstrating", 2)},
			verdict{state: "reassessed", result: "improved", resultID: 1, next: on(7)}},
		{"passing again the next day proves nothing more", "developing", []check{alone(1, "demonstrating", 0), alone(2, "demonstrating", 1)},
			verdict{state: "reassessed", result: "improved", resultID: 1, next: on(2)}},
		{"passing again with help proves nothing more", "developing", []check{alone(1, "demonstrating", 0), helped(2, "demonstrating", 9)},
			verdict{state: "reassessed", result: "improved", resultID: 1, next: on(2)}},
		{"passing alone a week later is kept", "developing", []check{helped(1, "demonstrating", 0), alone(2, "demonstrating", 7)},
			verdict{state: "retained", result: "improved", resultID: 1, laterID: 2, next: on(21)}},
		{"kept, then shown once more three weeks on", "developing",
			[]check{alone(1, "demonstrating", 0), alone(2, "demonstrating", 8), alone(3, "demonstrating", 29)},
			verdict{state: "retained", result: "improved", resultID: 1, laterID: 3, next: on(45)}},
		{"passed, then slipped", "developing", []check{alone(1, "demonstrating", 0), alone(2, "developing", 8)},
			verdict{state: "reassessed", result: "improved", resultID: 1, laterID: 2, slipped: true}},
		{"kept, then slipped", "developing", []check{alone(1, "demonstrating", 0), alone(2, "demonstrating", 8), alone(3, "developing", 40)},
			verdict{state: "reassessed", result: "improved", resultID: 1, laterID: 3, slipped: true}},
	} {
		t.Run(c.name, func(t *testing.T) {
			if got := judge(c.before, c.checks, laterchecks.Schedule{Policy: laterchecks.Maple}); got != c.want {
				t.Errorf("judge = %+v, want %+v", got, c.want)
			}
		})
	}
}

func TestAPlaceInABookOrRecordingIsRealBeforeItIsSet(t *testing.T) {
	at := func(n int) *int { return &n }
	for _, c := range []struct {
		name   string
		r      resource
		length int
		ok     bool
	}{
		{"one page", resource{Kind: "library_item", Pages: "18"}, 0, true},
		{"a run of pages", resource{Kind: "library_item", Pages: "18-19, 24"}, 0, true},
		{"a run backwards", resource{Kind: "library_item", Pages: "19-18"}, 0, false},
		{"page nought", resource{Kind: "library_item", Pages: "0-3"}, 0, false},
		{"words for pages", resource{Kind: "library_item", Pages: "the middle"}, 0, false},
		{"minutes inside the recording", resource{Kind: "recording", StartSeconds: at(60), EndSeconds: at(600)}, 2400, true},
		{"a start alone", resource{Kind: "recording", StartSeconds: at(60)}, 2400, true},
		{"minutes past its end", resource{Kind: "recording", StartSeconds: at(60), EndSeconds: at(2401)}, 2400, false},
		{"a start past its end", resource{Kind: "recording", StartSeconds: at(2400)}, 2400, false},
		{"an end before the start", resource{Kind: "recording", StartSeconds: at(600), EndSeconds: at(60)}, 2400, false},
		{"a start before the beginning", resource{Kind: "recording", StartSeconds: at(-1)}, 2400, false},
		{"a length nobody recorded", resource{Kind: "recording", StartSeconds: at(60), EndSeconds: at(9000)}, 0, true},
		{"pages of a recording", resource{Kind: "recording", Pages: "3"}, 0, false},
		{"minutes of a book", resource{Kind: "library_item", StartSeconds: at(60)}, 0, false},
	} {
		t.Run(c.name, func(t *testing.T) {
			if err := c.r.checkSegment(c.length); (err == nil) != c.ok {
				t.Errorf("checkSegment = %v, want ok %v", err, c.ok)
			}
		})
	}
}
