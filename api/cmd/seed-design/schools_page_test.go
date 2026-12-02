package main

import (
	"encoding/json"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

const sampleResultsWords = `{"title": "Real Results for Schools", "rise": "Average rise in marks this year", "active": "Learners handing in work this month",
  "passed": "Marked work passed (50% or more)", "attendance": "School-day attendance this term",
  "basis": "From {learners} learners in {schools} schools on Maple", "basisOne": "From {learners} learners in one school on Maple"}`

const sampleSchools = `{
  "eyebrow": "For schools & institutions",
  "title": "Better Learning.\nHigher Results.", "highlight": "Results.", "sub": "For your school.",
  "promises": ["Supports in-class and after-school learning"],
  "photo": {"$asset": "src/mock/images/Schools-Hero.jpg"},
  "note": null,
  "features": [{"icon": "live", "tint": "blue", "title": "Live Classes", "detail": "Expert teachers"}],
  "calculator": {"title": "Cost Calculator", "sub": "See what Maple costs", "studentsLabel": "Number of students", "students": 300, "button": "Calculate cost", "note": "Per learner, a month.",
    "resultsTitle": "Cost a month", "noStudents": "Enter how many students.", "perLearner": "per learner"},
  "plans": [{"id": "school-standard", "name": "School Standard", "monthly": 3000, "currency": "UGX", "blurb": "Per learner."}],
  "preview": {"title": "Curriculum Template Preview", "sub": "A glimpse.", "schemeLabel": "Scheme of work (sample)", "number": "No.", "topic": "Topic", "objectives": "Learning Objectives"},
  "meta": {"title": "Maple for Schools", "description": "For your school."},
  "photoLabel": "A teacher and learners at a laptop",
  "trusted": {"title": "Trusted by Schools", "sub": "Curricula and schools on Maple.", "viewAll": {"label": "View all", "href": "/network"},
    "items": [{"kind": "school", "name": "Greenhill Academy", "detail": "Jinja"}]},
  "schemes": [{"track": "NCDC", "country": "Uganda", "level": "Primary", "className": "P7", "subject": "Mathematics",
    "topics": [{"position": 1, "title": "Understanding Fractions", "objectives": ["Name fractions"]}]}],
  "setup": {"title": "Start 15-Minute School Setup", "sub": "In 15 minutes.", "steps": [{"title": "Create school account", "detail": "Basic school details"}], "cta": "Start 15-Minute Setup"},
  "demo": null,
  "results": {"title": "Real Results for Schools", "learners": 108, "schools": 6, "figures": [
    {"key": "rise", "value": 7, "label": "Average rise in marks this year"},
    {"key": "active", "value": 65, "label": "Learners handing in work this month"},
    {"key": "passed", "value": 87, "label": "Marked work passed (50% or more)"},
    {"key": "attendance", "value": 96, "label": "School-day attendance this term"}]}
}`

func TestTheSampleSchoolsPageBecomesItsContentAndCurriculum(t *testing.T) {
	s, schemes, assets, err := schoolsFromExport(json.RawMessage(sampleSchools), json.RawMessage(sampleResultsWords))
	if err != nil {
		t.Fatal(err)
	}
	if s.Title != "Better Learning.\nHigher Results." || s.Highlight != "Results." || len(s.Promises) != 1 || len(s.Features) != 1 {
		t.Errorf("the hero and the features: %+v", s)
	}
	if s.Photo == nil || *s.Photo != "schools/schools-hero.jpg" || assets["schools/schools-hero.jpg"] != "src/mock/images/Schools-Hero.jpg" || s.Note != nil {
		t.Errorf("the hero picture becomes a site image, and no note without one: %v %v %v", s.Photo, s.Note, assets)
	}
	if c := s.Calculator; c.StudentsLabel != "Number of students" || c.Students != 300 || c.Button != "Calculate cost" {
		t.Errorf("the calculator's words: %+v", c)
	}
	if len(s.Setup.Steps) != 1 || s.Setup.Cta != "Start 15-Minute Setup" || s.Demo != nil {
		t.Errorf("the setup card, and no demo link: %+v %v", s.Setup, s.Demo)
	}
	want := site.StoredResults{Title: "Real Results for Schools", Rise: "Average rise in marks this year", Active: "Learners handing in work this month",
		Passed: "Marked work passed (50% or more)", Attendance: "School-day attendance this term",
		Basis: "From {learners} learners in {schools} schools on Maple", BasisOne: "From {learners} learners in one school on Maple"}
	if s.Results != want {
		t.Errorf("the results card keeps its words; its figures are worked out from the records: %+v", s.Results)
	}
	if c := s.Calculator; c.ResultsTitle != "Cost a month" || c.NoStudents == "" || c.PerLearner != "per learner" {
		t.Errorf("the calculator's result words: %+v", c)
	}
	if p := s.Preview; p.SchemeLabel != "Scheme of work (sample)" || p.Number != "No." || p.Topic != "Topic" || p.Objectives != "Learning Objectives" {
		t.Errorf("the preview's table words: %+v", p)
	}
	if s.Meta.Title != "Maple for Schools" || s.PhotoLabel != "A teacher and learners at a laptop" {
		t.Errorf("the page's title and the photo's label: %+v %q", s.Meta, s.PhotoLabel)
	}
	if tr := s.Trusted; tr.Title != "Trusted by Schools" || tr.ViewAll == nil || tr.ViewAll.Href != "/network" {
		t.Errorf("the trusted strip keeps its words; its items come from the curriculum and the network: %+v", tr)
	}
	if len(schemes) != 1 || schemes[0].Track != "NCDC" || schemes[0].ClassName != "P7" || schemes[0].Topics[0].Objectives[0] != "Name fractions" {
		t.Errorf("the sample schemes become the design curriculum: %+v", schemes)
	}
}

func TestTheSampleSchoolsPageMustHaveATitleAndSchemes(t *testing.T) {
	for _, raw := range []string{
		`{}`,
		`{"title": "x", "schemes": []}`,
		`{"title": "x", "schemes": [{"track": "NCDC", "level": "Primary", "className": "P7", "subject": "Mathematics", "topics": []}]}`,
	} {
		if _, _, _, err := schoolsFromExport(json.RawMessage(raw), json.RawMessage(sampleResultsWords)); err == nil {
			t.Errorf("%s: want an error", raw)
		}
	}
}
