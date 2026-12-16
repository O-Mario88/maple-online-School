package main

import (
	"encoding/json"
	"testing"
)

const samplePlan = `{
  "hero": {"$asset": "assets/images/mock/sdash-hero-boy-clean.jpg"},
  "goal": "UNEB UCE (Lower Secondary)", "goals": ["UNEB UACE (S5–S6)", "UNEB UCE (Lower Secondary)"],
  "level": "Senior 3 · Uganda NCDC",
  "target": "Oct 2027", "targets": ["Mar 2027", "Oct 2027"],
  "week": 7, "weeks": 24, "lengths": [12, 24, 36],
  "style": "Visual + Practice", "styles": ["Visual + Practice", "Practice first"],
  "phases": [{"title": "NCDC Topic Foundations", "from": 1, "to": 6, "about": "Core topics."}],
  "goalNote": "Master every syllabus outcome.",
  "focus": [{"id": "f1", "text": "S3 Maths · Quadratics", "done": true, "href": "/learn/lessons?subject=Mathematics"}],
  "subjects": [{"name": "Mathematics", "icon": "sigma", "tint": "#2D4A6E", "progress": 0.75, "next": "Topic 6"}],
  "recommended": ["vl-m4"],
  "schedule": [{"day": "Mon", "items": ["S3 Mathematics · 40 min (Period)"]}],
  "milestones": [{"id": "g1", "title": "Finish Build Foundations", "week": 6, "done": true, "progress": 1}],
  "sessions": [{"day": "Mon", "start": "15:00", "end": "15:45", "subject": "Mathematics", "topic": "Quadratic equations", "kind": "study"}],
  "tips": [{"id": "t1", "title": "Watch one Physics lesson daily", "sub": "Forces.", "subject": "Physics", "action": "lesson", "href": "/learn/lesson?id=vl-p1"}],
  "picks": {"vl-m4": "Practice"},
  "addable": ["ICT", "Geography"]
}`

func TestTheSamplePlanBecomesWhatMapleOffersAndTheLearnersOwnPlan(t *testing.T) {
	p, err := planFromExport(json.RawMessage(samplePlan))
	if err != nil {
		t.Fatal(err)
	}
	if p.template.Hero == nil || *p.template.Hero != "plan/sdash-hero-boy-clean.jpg" || p.assets["plan/sdash-hero-boy-clean.jpg"] != "assets/images/mock/sdash-hero-boy-clean.jpg" {
		t.Errorf("the hero, stored as a site picture: %v %v", p.template.Hero, p.assets)
	}
	tp := p.template
	if tp.Weeks != 24 || len(tp.Lengths) != 3 || tp.GoalNote != "Master every syllabus outcome." || len(tp.Phases) != 1 || len(tp.Tips) != 1 ||
		tp.Picks["vl-m4"] != "Practice" || len(tp.Addable) != 2 || len(tp.Schedule) != 1 || len(tp.Recommended) != 1 {
		t.Errorf("what Maple offers: %+v", tp)
	}
	m := p.mine
	if m.Goal != "UNEB UCE (Lower Secondary)" || m.Target != "Oct 2027" || m.Weeks != 24 || m.Style != "Visual + Practice" ||
		len(m.Focus) != 1 || !m.Focus[0].Done || len(m.Milestones) != 1 || len(m.Sessions) != 1 || len(m.Subjects) != 0 {
		t.Errorf("Daniel's own plan: %+v", m)
	}
	if len(p.before) != 1 || p.before[0].Name != "Mathematics" || p.before[0].Progress != 0.75 || p.before[0].Next != "Topic 6" {
		t.Errorf("each subject's progress brought forward and next topic: %+v", p.before)
	}
	// Week 7: the plan started six weeks before today.
	if p.week != 7 {
		t.Errorf("the plan's week: %d", p.week)
	}
}

func TestASamplePlanItCannotKeepIsRefused(t *testing.T) {
	var broken map[string]any
	_ = json.Unmarshal([]byte(samplePlan), &broken)
	broken["goal"] = "Not on offer"
	raw, _ := json.Marshal(broken)
	if _, err := planFromExport(raw); err == nil {
		t.Error("a goal that isn't on offer can't be saved")
	}
}
