package main

import (
	"encoding/json"
	"slices"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

const sampleHelp = `[
  {"topic": "Getting started", "articles": [
    {"title": "Use Maple with very little data", "answer": "Turn on Low-data mode."},
    {"title": "Join your school's class", "answer": "Ask your teacher for the code.", "href": "/qr-login"}
  ]},
  {"topic": "Paying", "articles": [{"title": "Refunds", "answer": "Within 7 days."}]}
]`

func TestTheSampleHelpBecomesTheHelpCentre(t *testing.T) {
	h, err := helpFromExport(json.RawMessage(sampleHelp))
	if err != nil {
		t.Fatal(err)
	}
	if len(h.Topics) != 2 || h.Topics[0].Topic != "Getting started" || h.Topics[1].Articles[0].Title != "Refunds" {
		t.Fatalf("the sample's topics and articles, in order: %+v", h)
	}
	started := h.Topics[0].Articles
	if started[0].Href != nil || started[0].Answer != "Turn on Low-data mode." {
		t.Errorf("an answer with no page to open: %+v", started[0])
	}
	if started[1].Href == nil || *started[1].Href != "/qr-login" {
		t.Errorf("an answer that opens a page keeps its link: %+v", started[1])
	}
}

func TestTheSampleHelpMustHaveAnswers(t *testing.T) {
	for _, raw := range []string{`[]`, `[{"topic": "Empty", "articles": []}]`, `{}`} {
		if _, err := helpFromExport(json.RawMessage(raw)); err == nil {
			t.Errorf("%s: want an error", raw)
		}
	}
}

// D-38: the design's service status becomes the help centre's, a service working only when the design says so.
func TestTheSampleServiceStatusBecomesTheHelpCentres(t *testing.T) {
	got, err := statusFromExport(json.RawMessage(`[{"service": "App and API", "state": "Working"}, {"service": "Mobile money", "state": "Airtel slow (provider)"}]`))
	if err != nil {
		t.Fatal(err)
	}
	want := []site.ServiceStatus{{Service: "App and API", State: "Working", Working: true}, {Service: "Mobile money", State: "Airtel slow (provider)", Working: false}}
	if !slices.Equal(got, want) {
		t.Errorf("got %+v, want %+v", got, want)
	}
	if _, err := statusFromExport(json.RawMessage(`[{"service": "", "state": "Working"}]`)); err == nil {
		t.Error("a status names its service")
	}
}
