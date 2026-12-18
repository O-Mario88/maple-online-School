package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/netfeed"
)

const sampleQuestionReviewJSON = `{
  "id": "sarah-s3-plants", "chip": "S3 Science", "open": true, "title": "Why do plants need sunlight to grow?",
  "prompt": "Write a short explanation in 3–5 sentences.", "private": true,
  "picture": {"$asset": "assets/images/mock/net-qa-banner.jpg"},
  "keyConcepts": ["Photosynthesis", "Light energy", "Chlorophyll"],
  "progress": {"audience": 40, "answered": 32, "reviewed": 20, "needsFeedback": 12, "notAnswered": 8},
  "insights": [{"concept": "Photosynthesis", "count": 24}, {"concept": "Light energy", "count": 19}, {"concept": "Chlorophyll", "count": 11}],
  "answers": [
    {"name": "Grace N.", "at": "2026-12-17T09:00:00Z", "body": "Sunlight gives plants the energy to turn water and carbon dioxide into sugar and oxygen.",
     "helpful": false, "feedback": "", "draft": "Good explanation, Grace. What role does chlorophyll play?"},
    {"name": "Mary N.", "at": "2026-12-17T08:58:00Z", "body": "Plants use sunlight to make their own food through photosynthesis. Chlorophyll in the leaves absorbs light.",
     "helpful": true, "feedback": "Well explained, Mary. You identified both chlorophyll and photosynthesis.", "draft": ""},
    {"name": "Samuel N.", "at": "2026-12-17T08:00:00Z", "body": "Plants use sunlight to make their own food through photosynthesis.", "helpful": true, "feedback": "", "draft": ""}
  ]
}`

func TestTheQuestionReviewSampleGivesTheQuestionAnswersAndTheirAges(t *testing.T) {
	exported := time.Date(2026, 12, 17, 10, 0, 0, 0, time.UTC)
	got, err := questionReviewFromExport(json.RawMessage(sampleQuestionReviewJSON), exported)
	if err != nil {
		t.Fatal(err)
	}
	if got.picture != "assets/images/mock/net-qa-banner.jpg" || got.audience != 40 || got.answered != 32 || got.reviewed != 20 {
		t.Errorf("the banner and the class's figures: %+v", got)
	}
	if len(got.concepts) != 3 || got.concepts[1].name != "Light energy" || got.concepts[1].count != 19 {
		t.Errorf("the key concepts and their counts: %+v", got.concepts)
	}
	if len(got.shown) != 3 || got.shown[0].ago != time.Hour || got.shown[2].ago != 2*time.Hour || got.shown[0].draft == "" {
		t.Errorf("the answers the page shows, an hour and two hours old: %+v", got.shown)
	}
}

func TestTheOtherAnswersMakeTheConceptCountsAndFeedbackComeOut(t *testing.T) {
	sample, err := questionReviewFromExport(json.RawMessage(sampleQuestionReviewJSON), time.Now())
	if err != nil {
		t.Fatal(err)
	}
	names := make([]string, 29)
	for i := range names {
		names[i] = "Learner " + string(rune('A'+i)) + "."
	}
	others, err := sample.otherAnswers(names)
	if err != nil {
		t.Fatal(err)
	}
	if len(others) != 29 {
		t.Fatalf("one answer for each other learner: %d", len(others))
	}
	all := make([]qaAnswer, 0, 32)
	all = append(append(all, sample.shown...), others...)
	for _, c := range sample.concepts {
		n := 0
		for _, a := range all {
			if netfeed.Mentions(a.body, c.name) {
				n++
			}
		}
		if n != c.count {
			t.Errorf("%s is mentioned in %d answers, the design says %d", c.name, n, c.count)
		}
	}
	reviewed, last := 0, time.Duration(0)
	for _, a := range all {
		if a.feedback != "" {
			reviewed++
		}
	}
	for _, a := range others {
		if a.ago <= 2*time.Hour || a.ago <= last {
			t.Errorf("the other answers come in before the shown ones, each older than the last: %v", a.ago)
		}
		last = a.ago
		if a.feedback != "" && !strings.Contains(a.feedback, strings.TrimSuffix(strings.Fields(a.name)[0], ".")) {
			t.Errorf("feedback names its learner: %q to %s", a.feedback, a.name)
		}
	}
	if reviewed != 20 {
		t.Errorf("feedback went to %d answers, the design says 20", reviewed)
	}
	if _, err := sample.otherAnswers(names[:10]); err == nil {
		t.Error("too few learners to make the counts is an error")
	}
}
