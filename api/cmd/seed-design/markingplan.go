package main

import (
	"errors"
	"fmt"
	"strings"
	"time"
)

// The follow-up the marking sample plans for the learner it has open (Edwin's marking workspace of 24 December 2026,
// sections 10 and 11). This file has what is read from the sample and what is sent; markingplan_seed.go stores what the
// plan offers and has the teacher schedule it through Maple's API.

// The kinds of thing a plan sets, as the sample names them.
const (
	planVideo     = "Video lesson"
	planBook      = "Book or textbook"
	planExercise  = "Exercise"
	planSquad     = "Study Squad"
	planTask      = "Independent reassessment"
	planRetention = "Retention assessment"
)

// planKinds are the kinds the sample's plan sets, with the API's name for each. The book is offered beside them and not
// set: the sample's Follow-up list has none.
var planKinds = []struct{ sample, api string }{
	{planVideo, "video_lesson"}, {planExercise, "exercise"}, {planSquad, "study_squad"}, {planTask, "independent_reassessment"},
	{planRetention, "retention_assessment"},
}

type planResource struct {
	Title   string `json:"title"`
	Kind    string `json:"kind"`
	Minutes int    `json:"minutes"`
	Why     string `json:"why"`
}

type planFollowUp struct {
	Kind string `json:"kind"`
	Due  string `json:"due"`
}

// planStanding is where an item of the plan is to stand: its day, and how the server says it is getting on.
type planStanding struct{ on, status string }

// markingPlan is the part of the marking sample its follow-up plan is stored from.
type markingPlan struct {
	// Today is the day the sample's teacher is marking on; the sample's other days are read as days from it.
	Today      string `json:"today"`
	Submission struct {
		Working struct {
			Lines []struct {
				Text     string   `json:"text"`
				Comments []string `json:"comments"`
			} `json:"lines"`
		} `json:"working"`
	} `json:"submission"`
	// FollowUpsDone is every item of the plan with its day.
	FollowUpsDone []planFollowUp `json:"followUpsDone"`
	FollowUpPlan  struct {
		Gap struct {
			Subtopic     string `json:"subtopic"`
			Difficulty   string `json:"difficulty"`
			Intervention string `json:"intervention"`
		} `json:"gap"`
		Resources []planResource `json:"resources"`
		Schedule  struct {
			Start        string `json:"start"`
			Deadline     string `json:"deadline"`
			Reassessment string `json:"reassessment"`
			Retention    string `json:"retention"`
		} `json:"schedule"`
		Criteria  []string `json:"criteria"`
		ToLearner string   `json:"toLearner"`
		ToParent  string   `json:"toParent"`
	} `json:"followUpPlan"`
}

func (m markingPlan) resource(kind string) (planResource, bool) {
	for _, r := range m.FollowUpPlan.Resources {
		if r.Kind == kind {
			return r, true
		}
	}
	return planResource{}, false
}

// checkPlan refuses a sample whose plan could not be offered, scheduled or marked.
func (m markingPlan) checkPlan() error {
	for _, kind := range []string{planVideo, planBook, planExercise, planSquad, planTask} {
		if r, ok := m.resource(kind); !ok || r.Title == "" || r.Minutes <= 0 {
			return fmt.Errorf("the marking sample's plan offers no %s, or one with no title or length", kind)
		}
	}
	if len(m.FollowUpPlan.Criteria) == 0 {
		return errors.New("the marking sample's plan has no success criteria")
	}
	if len(m.Submission.Working.Lines) == 0 || len(m.Submission.Working.Lines[0].Comments) == 0 {
		return errors.New("the marking sample has no comment on the learner's working")
	}
	_, err := m.planStandings(time.Now())
	return err
}

// planDay is a day of the sample moved to the day the database is seeded: as many days from now as it is from the
// sample's own today.
func (m markingPlan) planDay(day string, now time.Time) (string, error) {
	today, err := time.Parse(time.DateOnly, m.Today)
	if err != nil {
		return "", fmt.Errorf("the day the marking sample is on: %w", err)
	}
	on, err := time.Parse(time.DateOnly, day)
	if err != nil {
		return "", fmt.Errorf("a day of the marking sample's plan: %w", err)
	}
	return now.AddDate(0, 0, int(on.Sub(today).Hours()/24)).Format(time.DateOnly), nil
}

// planStandings is the day and the standing of each item the plan sets. The sample's finished plan gives every item its
// day. Of how each stands the card shows the practice still scheduled; the video before it is watched, as the learner's
// own Follow-up page has it, and the retention review is a day to come.
func (m markingPlan) planStandings(now time.Time) (map[string]planStanding, error) {
	out := make(map[string]planStanding, len(planKinds))
	for _, k := range planKinds {
		for _, f := range m.FollowUpsDone {
			if f.Kind != k.sample {
				continue
			}
			on, err := m.planDay(f.Due, now)
			if err != nil {
				return nil, err
			}
			out[k.sample] = planStanding{on, "scheduled"}
		}
		if _, ok := out[k.sample]; !ok {
			return nil, fmt.Errorf("the marking sample's follow-ups have no %s", k.sample)
		}
	}
	out[planVideo] = planStanding{out[planVideo].on, "completed"}
	out[planRetention] = planStanding{out[planRetention].on, "upcoming"}
	return out, nil
}

// planBody is the plan as the teacher schedules it, for the learner who takes the sample learner's place. refs is the
// reference each kind was offered under.
func (m markingPlan) planBody(refs map[string]string, learner, sampleLearner string, now time.Time) (map[string]any, error) {
	p := m.FollowUpPlan
	first, _, _ := strings.Cut(learner, " ")
	body := map[string]any{
		"subtopic": p.Gap.Subtopic, "difficulty": p.Gap.Difficulty, "intervention": p.Gap.Intervention, "priority": "normal", "compulsory": true,
		"success_criteria": p.Criteria, "learner_message": p.ToLearner, "parent_guidance": strings.ReplaceAll(p.ToParent, sampleLearner, first),
		// The four the design has ticked.
		"notices": []string{"notify_learner", "learner_calendar", "learning_plan", "teacher_queue"},
	}
	for field, day := range map[string]string{"starts_on": p.Schedule.Start, "due_on": p.Schedule.Deadline, "reassess_on": p.Schedule.Reassessment, "retention_on": p.Schedule.Retention} {
		on, err := m.planDay(day, now)
		if err != nil {
			return nil, err
		}
		body[field] = on
	}
	kinds, resources := []string{}, []string{}
	for _, k := range planKinds {
		kinds = append(kinds, k.api)
		if ref := refs[k.sample]; ref != "" {
			resources = append(resources, ref)
		}
	}
	body["kinds"], body["resources"] = kinds, resources
	return body, nil
}

// profitQuestions are the questions of the sample's practice: percentage profit worked out on the full cost. They are
// Maple's own.
var profitQuestions = []practiceQuestion{
	{kind: "multiple_choice", prompt: "A trader buys a bag of maize for UGX 80,000 and pays UGX 10,000 for transport. What is the total cost?",
		options: []string{"UGX 70,000", "UGX 80,000", "UGX 90,000", "UGX 100,000"}, answer: 2,
		explanation: "Transport is part of the cost: 80,000 + 10,000 = 90,000."},
	{kind: "multiple_choice", prompt: "The same bag, which cost UGX 90,000 in all, is sold for UGX 108,000. What is the profit?",
		options: []string{"UGX 18,000", "UGX 28,000", "UGX 98,000", "UGX 108,000"}, answer: 0,
		explanation: "Profit = sales − total cost: 108,000 − 90,000 = 18,000."},
	{kind: "multiple_choice", prompt: "Which amount do you divide the profit by to find the percentage profit?",
		options: []string{"The selling price", "The total cost", "The transport cost", "The number of bags"}, answer: 1,
		explanation: "Percentage profit compares the profit with all the money spent."},
	{kind: "multiple_choice", prompt: "Total cost UGX 90,000, profit UGX 18,000. What is the percentage profit?",
		options: []string{"5%", "16.67%", "18%", "20%"}, answer: 3,
		explanation: "18,000 ÷ 90,000 × 100 = 20%. Dividing by the sales of 108,000 would give 16.67%, which is not the percentage profit."},
	{kind: "multiple_choice", prompt: "Beans cost UGX 150,000 with transport and sell for UGX 180,000. Maize costs UGX 100,000 with transport and sells for UGX 125,000. Which has the higher percentage profit?",
		options: []string{"Beans, 20%", "Beans, 30%", "Maize, 25%", "They are the same"}, answer: 2,
		explanation: "Beans: 30,000 ÷ 150,000 × 100 = 20%. Maize: 25,000 ÷ 100,000 × 100 = 25%."},
}
