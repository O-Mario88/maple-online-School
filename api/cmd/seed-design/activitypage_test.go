package main

import (
	"encoding/json"
	"strings"
	"testing"
)

// A cut of the activity page's sample as the app exports it.
const activityPageExport = `{"activityPage": {
  "title": "Starting a School Business", "minutes": 45, "marks": 20, "due": "2026-12-28T23:59:00+03:00",
  "art": {"$asset": "assets/images/mock/act-hero-stall.png"},
  "situation": {"text": "Maize or beans?", "table": {"title": "Business details",
    "columns": [{"label": "Maize", "picture": {"$asset": "assets/images/mock/act-maize.png"}}, {"label": "Beans", "picture": {"$asset": "assets/images/mock/act-beans.png"}}],
    "rows": [{"label": "Purchase price per bag", "short": "Buy per bag", "cells": [{"amount": 80000, "currency": "UGX"}, {"amount": 100000, "currency": "UGX"}]},
             {"label": "Maximum demand", "short": "Demand", "cells": [{"text": "5 bags"}, {"text": "3 bags"}]}]}},
  "outcomes": ["Calculate total costs", "Compare percentage profit"],
  "criteria": [{"name": "Calculations", "marks": 6, "look": "Total cost and profit."}, {"name": "Justification", "marks": 4, "look": "A choice your figures support."},
               {"name": "Part 2 · Changed costs", "marks": 2, "look": "Your decision checked again."}],
  "tasks": ["Calculate the total expenditure.", "Recommend a business."],
  "work": {"step": "reflect", "understand": {"task": "Choose one.", "information": "UGX 400,000."}, "plan": {"strategies": ["table"], "why": "", "steps": ["Cost a bag."], "prediction": ""},
           "solve": {"answers": ["85,000 and 110,000.", "Beans."], "changes": [], "checks": ["units"]}, "reflect": {"sense": "Yes."}},
  "teacher": {"name": "Mr Daniel Kato", "role": "Mathematics", "face": {"$asset": "assets/images/mock/act-teacher-kato.jpg"}},
  "squad": {"slug": "business-arithmetic", "name": "Business Arithmetic", "members": [
    {"name": "Amina N.", "face": {"$asset": "assets/images/mock/act-face-amina.jpg"}}, {"name": "Daniel O.", "face": {"$asset": "assets/images/mock/role-daniel.png"}}]},
  "partTwo": {"title": "What if the cost changes?", "intro": "Transport has increased.", "heading": "Revisit your decision", "tableNote": "Prices before the change",
    "change": {"picture": {"$asset": "assets/images/mock/act-beans.png"}, "label": "Transport per bag of beans", "currency": "UGX", "from": 10000, "to": 15000},
    "questions": [{"kind": "text", "prompt": "Which calculations will change?", "placeholder": "Explain..."}],
    "answers": [{"text": "Only the beans change."}]},
  "discussion": {"pinned": {"text": "Transport now costs UGX 15,000 per bag of beans. Would you change your recommendation? Why?"}},
  "results": {"score": 9, "max": 12, "feedback": "Daniel, you made a strong case for maize.",
    "breakdown": [{"name": "Calculations", "marks": 4, "max": 6, "note": "Use total cost."}, {"name": "Justification", "marks": 4, "max": 4, "note": "Your figures support your choice."},
                  {"name": "Part 2 · Changed costs", "marks": 0, "max": 2, "note": "Recheck the new transport cost."}]}
}}`

func activityPageFixture(t *testing.T) activityPageSample {
	t.Helper()
	a, err := activityPageFromExport(pagesExport{Pages: map[string]json.RawMessage{"learner": json.RawMessage(activityPageExport)}})
	if err != nil {
		t.Fatal(err)
	}
	return a
}

func TestTheActivityPagesSampleBecomesTheActivityATeacherSets(t *testing.T) {
	a := activityPageFixture(t)
	body := a.activityBody(activityPlace{level: 5, subject: 7, topics: []int64{13}, outcomes: []int64{64, 65}})

	if body["title"] != "Starting a School Business" || body["scenario"] != "Maize or beans?" || body["publish"] != true {
		t.Errorf("the activity: %v", body)
	}
	if body["hero_picture"] != "/api/v1/site/assets/activity/act-hero-stall.png" {
		t.Errorf("the head's picture = %v, want one of the site's own", body["hero_picture"])
	}
	if goals, _ := body["learning_goals"].([]string); len(goals) != 2 || goals[0] != "Calculate total costs" {
		t.Errorf("what the learner will learn = %v", body["learning_goals"])
	}
	raw, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	text := string(raw)
	// Every picture is served by the site; none is the app's own file.
	if strings.Contains(text, "$asset") || strings.Contains(text, "assets/images") {
		t.Errorf("the body names an app file: %s", text)
	}
	for _, want := range []string{`"picture":"/api/v1/site/assets/activity/act-maize.png"`, `"amount":80000`, `"text":"5 bags"`, `"table_note":"Prices before the change"`,
		`"from":10000`, `"to":15000`, `"prompt":"Transport now costs UGX 15,000 per bag of beans. Would you change your recommendation? Why?"`} {
		if !strings.Contains(text, want) {
			t.Errorf("the body has no %s: %s", want, text)
		}
	}
	// The criteria carry the sample's marks, and the one the second part is marked on is kept until it is handed in.
	rubric, _ := body["rubric"].(map[string]any)
	criteria, _ := rubric["criteria"].([]map[string]any)
	if len(criteria) != 3 {
		t.Fatalf("criteria = %v", rubric["criteria"])
	}
	// The work is assessed on the curriculum's outcomes through the criteria that show them, so a follow-up can be set.
	if criteria[0]["competency_id"] != int64(64) || criteria[1]["competency_id"] != int64(65) || criteria[2]["competency_id"] != nil {
		t.Errorf("the criteria's outcomes = %v, %v, %v", criteria[0]["competency_id"], criteria[1]["competency_id"], criteria[2]["competency_id"])
	}
	total := 0
	for i, c := range criteria {
		total += int(c["max_marks"].(int16))
		if second := c["second_part"].(bool); second != (i == 2) {
			t.Errorf("criterion %d second part = %v", i, second)
		}
	}
	if total != 12 {
		t.Errorf("the criteria carry %d marks, want the sample's 12", total)
	}
}

func TestTheActivityPagesPicturesAreStoredUnderTheirOwnKeys(t *testing.T) {
	a := activityPageFixture(t)
	got := a.pictures()
	want := map[string]string{
		"activity/act-hero-stall.png": "assets/images/mock/act-hero-stall.png",
		"activity/act-maize.png":      "assets/images/mock/act-maize.png",
		"activity/act-beans.png":      "assets/images/mock/act-beans.png",
		"activity/act-face-amina.jpg": "assets/images/mock/act-face-amina.jpg",
		"activity/role-daniel.png":    "assets/images/mock/role-daniel.png",
		"people/act-teacher-kato.jpg": "assets/images/mock/act-teacher-kato.jpg",
	}
	if len(got) != len(want) {
		t.Fatalf("pictures = %v", got)
	}
	for key, path := range want {
		if got[key] != path {
			t.Errorf("picture %s = %q, want %q", key, got[key], path)
		}
	}
}

func TestTheSamplesMarksBecomeTheTeachersAssessment(t *testing.T) {
	a := activityPageFixture(t)
	six, four, two := int16(6), int16(4), int16(2)
	body, err := a.assessmentBody([]pilotCriterion{{id: 31, marks: &six}, {id: 32, marks: &four}, {id: 33, marks: &two}}, "Ronald Ochieng")
	if err != nil {
		t.Fatal(err)
	}
	if body["outcome"] != "assessed" || body["feedback"] != "Ronald, you made a strong case for maize." || body["scores"] != nil {
		t.Errorf("the assessment: %v", body)
	}
	criteria := body["criteria"].([]map[string]any)
	for i, want := range []struct {
		id      int64
		marks   int16
		level   string
		comment string
	}{{31, 4, levelDev, "Use total cost."}, {32, 4, levelDemo, "Your figures support your choice."}, {33, 0, levelFurther, "Recheck the new transport cost."}} {
		c := criteria[i]
		if c["criterion_id"] != want.id || c["marks"] != want.marks || c["level"] != want.level || c["comment"] != want.comment {
			t.Errorf("criterion %d = %v, want %+v", i, c, want)
		}
	}
	// Marks the rubric does not carry are a mistake in the sample, never squeezed in.
	if _, err := a.assessmentBody([]pilotCriterion{{id: 31, marks: &two}, {id: 32, marks: &four}, {id: 33, marks: &two}}, "Ronald Ochieng"); err == nil {
		t.Error("4 marks on a criterion that carries 2 are accepted")
	}
	if _, err := a.assessmentBody([]pilotCriterion{{id: 31, marks: &six}}, "Ronald Ochieng"); err == nil {
		t.Error("a breakdown of three rows is accepted for one criterion")
	}
}

func TestTheSquadsPeopleAreNamedAsTheSampleNamesThem(t *testing.T) {
	a := activityPageFixture(t)
	if got := squadShortName("Ronald Ochieng"); got != "Ronald O." {
		t.Errorf("short name = %q", got)
	}
	full, err := practiceFullName("Amina N.")
	if err != nil || full != "Amina Nakato" {
		t.Errorf("Amina N. = %q, %v", full, err)
	}
	if _, err := practiceFullName("Amina X."); err == nil {
		t.Error("a surname no practice learner has is made up")
	}
	// The sample's learner is the squad member its feedback is written to; whoever signs in takes that place.
	if got := a.markedLearner(); got != "Daniel" {
		t.Errorf("the learner the feedback is written to = %q", got)
	}
	if !a.isMarkedLearner(a.Squad.Members[1]) || a.isMarkedLearner(a.Squad.Members[0]) {
		t.Error("the sample's learner is not found among the squad")
	}
	if got := a.feedbackTo("Ronald Ochieng"); got != "Ronald, you made a strong case for maize." {
		t.Errorf("the feedback to the learner who signs in = %q", got)
	}
	if got := handleFor("Mr Daniel Kato"); got != "daniel-kato" {
		t.Errorf("the teacher's page = %q", got)
	}
}
