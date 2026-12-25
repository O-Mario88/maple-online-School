package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
)

// The teacher's marking sample (mobile/src/mock/teacher-marking.ts, Edwin's design of 24 December 2026) in the
// database: the class of the activity page's sample as the marking workspace's queue lists it. This file has what is
// read from the sample and what is sent; markingsample_seed.go has each learner do their part through Maple's API.

// The standings the sample gives a learner's work.
const (
	sampleAssessed    = "assessed"
	sampleFollowUp    = "follow_up"
	sampleSuggested   = "ai_ready"
	sampleResubmitted = "resubmitted"
	sampleAwaiting    = "awaiting"
	sampleReturned    = "returned"
	sampleMissing     = "missing"
)

var sampleStandings = []string{sampleAssessed, sampleFollowUp, sampleSuggested, sampleResubmitted, sampleAwaiting, sampleReturned, sampleMissing}

// markingLearner is one learner of the class as the sample's queue lists them.
type markingLearner struct {
	Name   string    `json:"name"`
	Face   *assetRef `json:"face"`
	Status string    `json:"status"`
	Score  *int16    `json:"score"`
}

// marked says the learner's work carries the teacher's marks.
func (l markingLearner) marked() bool {
	return l.Status == sampleAssessed || l.Status == sampleFollowUp
}

// standing is what the server says of the learner's work once it is seeded. The server has no standing for a
// suggestion that waits for the teacher (nothing makes one yet), so that work waits to be marked; and nothing handed
// in is missing only once the activity's due date has passed.
func (l markingLearner) standing(overdue bool) string {
	switch l.Status {
	case sampleSuggested:
		return sampleAwaiting
	case sampleMissing:
		if !overdue {
			return "not_handed_in"
		}
	}
	return l.Status
}

// markingSample is the part of the sample the database stores.
type markingSample struct {
	// ClassLabel is the class as the page's head names it: the learners' stream, "Senior 1 East".
	ClassLabel string           `json:"classLabel"`
	Learners   []markingLearner `json:"learners"`
	markingPlan
}

// markingSampleFromExport reads the marking sample's class and refuses one the class could not be stored from.
func markingSampleFromExport(pages pagesExport) (markingSample, error) {
	var teacher struct {
		MarkingWorkspace *markingSample `json:"markingWorkspace"`
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil {
		return markingSample{}, fmt.Errorf("the marking sample: %w", err)
	}
	if teacher.MarkingWorkspace == nil {
		return markingSample{}, errors.New("the sample pages have no marking workspace (run npm run design:export in mobile/)")
	}
	m := *teacher.MarkingWorkspace
	if len(m.Learners) == 0 || strings.TrimSpace(m.ClassLabel) == "" {
		return m, errors.New("the marking sample has no learners, or no name for their class")
	}
	seen := map[string]bool{}
	for _, l := range m.Learners {
		switch {
		case strings.TrimSpace(l.Name) == "" || seen[l.Name]:
			return m, fmt.Errorf("the marking sample names %q twice, or a learner has no name", l.Name)
		case !slices.Contains(sampleStandings, l.Status):
			return m, fmt.Errorf("the marking sample has %s's work %q", l.Name, l.Status)
		case l.marked() != (l.Score != nil):
			return m, fmt.Errorf("the marking sample has %s's work %s, with a score: %v", l.Name, l.Status, l.Score != nil)
		}
		seen[l.Name] = true
	}
	return m, nil
}

// pictures is each face the queue draws, by the key it is stored under.
func (m markingSample) pictures() map[string]string {
	out := map[string]string{}
	for _, l := range m.Learners {
		if l.Face != nil && l.Face.Path != "" {
			out[activityPictureKey(*l.Face)] = l.Face.Path
		}
	}
	return out
}

// marksFor shares a score among criteria by the marks each carries, in whole marks. The marks the rounding leaves over
// go where a share was cut most, the earlier criterion first.
func marksFor(score int16, carried []int16) ([]int16, error) {
	var total int16
	for _, c := range carried {
		total += c
	}
	if score < 0 || score > total || total == 0 {
		return nil, fmt.Errorf("a score of %d out of %d", score, total)
	}
	out := make([]int16, len(carried))
	cut := make([]int, len(carried))
	left := score
	for i, c := range carried {
		share := int(score) * int(c)
		out[i], cut[i] = int16(share/int(total)), share%int(total)
		left -= out[i]
	}
	for ; left > 0; left-- {
		most := -1
		for i := range carried {
			if out[i] < carried[i] && (most < 0 || cut[i] > cut[most]) {
				most = i
			}
		}
		if most < 0 {
			return nil, fmt.Errorf("a score of %d does not fit the criteria", score)
		}
		out[most], cut[most] = out[most]+1, -1
	}
	return out, nil
}

// levelFor reads a level from the marks, as the activity page's sample does: all of them, some, or none.
func levelFor(marks, carried int16) string {
	switch marks {
	case carried:
		return levelDemo
	case 0:
		return levelFurther
	}
	return levelDev
}

// scoredAssessment is the teacher's assessment of a learner the sample only gives a score: the score shared among the
// criteria, a level read from each share. The sample writes feedback to one learner alone, so this carries none.
func scoredAssessment(criteria []pilotCriterion, score int16) (map[string]any, error) {
	carried := make([]int16, len(criteria))
	for i, c := range criteria {
		if c.marks == nil {
			return nil, fmt.Errorf("criterion %d carries no marks, so a score of %d cannot be shared", c.id, score)
		}
		carried[i] = *c.marks
	}
	marks, err := marksFor(score, carried)
	if err != nil {
		return nil, err
	}
	out := make([]map[string]any, len(criteria))
	for i, c := range criteria {
		out[i] = map[string]any{"criterion_id": c.id, "level": levelFor(marks[i], carried[i]), "marks": marks[i]}
	}
	return map[string]any{"outcome": "assessed", "feedback": "", "criteria": out}, nil
}

// returnedAssessment sends work back for improvement: words for the learner and a level on each criterion, no marks.
func returnedAssessment(criteria []pilotCriterion, feedback string) map[string]any {
	out := make([]map[string]any, len(criteria))
	for i, c := range criteria {
		out[i] = map[string]any{"criterion_id": c.id, "level": levelDev}
	}
	return map[string]any{"outcome": "returned", "feedback": feedback, "criteria": out}
}
