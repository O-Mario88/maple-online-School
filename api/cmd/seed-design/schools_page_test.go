package main

import (
	"encoding/json"
	"testing"
)

const sampleSchools = `{
  "eyebrow": "For schools & institutions",
  "title": "Better Learning.\nHigher Results.", "highlight": "Results.", "sub": "For your school.",
  "promises": ["Supports in-class and after-school learning"],
  "photo": {"$asset": "src/mock/images/Schools-Hero.jpg"},
  "note": null,
  "features": [{"icon": "live", "tint": "blue", "title": "Live Classes", "detail": "Expert teachers"}],
  "calculator": {"title": "Cost Calculator", "sub": "See what Maple costs", "studentsLabel": "Number of students", "students": 300, "button": "Calculate cost", "note": "Per learner, a month."},
  "plans": [{"id": "school-standard", "name": "School Standard", "monthly": 3000, "currency": "UGX", "blurb": "Per learner."}],
  "preview": {"title": "Curriculum Template Preview", "sub": "A glimpse."},
  "schemes": [{"track": "NCDC", "country": "Uganda", "level": "Primary", "className": "P7", "subject": "Mathematics",
    "topics": [{"position": 1, "title": "Understanding Fractions", "objectives": ["Name fractions"]}]}],
  "setup": {"title": "Start 15-Minute School Setup", "sub": "In 15 minutes.", "steps": [{"title": "Create school account", "detail": "Basic school details"}], "cta": "Start 15-Minute Setup"},
  "demo": null
}`

func TestTheSampleSchoolsPageBecomesItsContentAndCurriculum(t *testing.T) {
	s, schemes, assets, err := schoolsFromExport(json.RawMessage(sampleSchools))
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
		if _, _, _, err := schoolsFromExport(json.RawMessage(raw)); err == nil {
			t.Errorf("%s: want an error", raw)
		}
	}
}
