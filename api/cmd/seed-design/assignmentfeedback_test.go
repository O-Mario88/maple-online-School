package main

import (
	"encoding/json"
	"strings"
	"testing"
)

const sampleFeedbackJSON = `{"assignmentFeedback": {"ref": "m7", "title": "Forces", "score": SCORE, "max_score": 10, "teacher": {"name": "Grace", "photo": {"$asset": "assets/g.jpg"}},
	"criteria": [{"key": "relevance", "score": 5, "max": 5, "note": "Good."}, {"key": "accuracy", "score": 3, "max": 5, "note": "Units."}],
	"voice": {"recording": {"$asset": "assets/v.m4a"}, "seconds": 42}, "pages": [{"image": {"$asset": "assets/p.jpg"}, "note": "Q1"}]}}`

func TestSampleFeedbackIsReadWhole(t *testing.T) {
	f, err := feedbackFromExport(json.RawMessage(strings.Replace(sampleFeedbackJSON, "SCORE", "8", 1)))
	if err != nil || f.Teacher.Photo.Path != "assets/g.jpg" || f.Voice.Recording.Path != "assets/v.m4a" || f.Criteria[1].Note != "Units." || f.Pages[0].Image.Path != "assets/p.jpg" {
		t.Errorf("read %+v, %v", f, err)
	}
}

func TestSampleFeedbackThatDisagreesWithItselfIsRefused(t *testing.T) {
	if _, err := feedbackFromExport(json.RawMessage(strings.Replace(sampleFeedbackJSON, "SCORE", "9", 1))); err == nil {
		t.Error("criteria that add up to 8 passed for a mark of 9")
	}
	if _, err := feedbackFromExport(json.RawMessage(`{}`)); err == nil {
		t.Error("an export with no feedback passed")
	}
}
