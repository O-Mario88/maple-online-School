package main

import (
	"encoding/json"
	"testing"
)

// A cut-down sample learner course in the export's shape (camelCase, pictures as $asset).
const sampleLearnerCourseJSON = `{
  "id": "fractions-and-decimals", "subject": "Mathematics", "level": "Primary 7",
  "subjectIcon": {"$asset": "src/mock/images/course-subject.png"},
  "title": "Fractions and Decimals", "sub": "Fractions and decimals in real life.", "progress": 0.6,
  "hero": {"$asset": "src/mock/images/course-hero.png"}, "heroPhone": {"$asset": "src/mock/images/course-hero-phone.jpg"},
  "stats": [{"icon": {"$asset": "src/mock/images/course-stat-lessons.png"}, "value": "12", "label": "Lessons"}],
  "modules": [
    {"n": 1, "title": "Understanding Fractions", "progress": 1, "icon": {"$asset": "src/mock/images/course-module-1.png"}},
    {"n": 2, "title": "Equivalent Fractions", "progress": 0.6, "icon": {"$asset": "src/mock/images/course-module-2.png"}},
    {"n": 3, "title": "Adding and Subtracting Fractions", "progress": 0, "icon": {"$asset": "src/mock/images/course-module-3.png"}}],
  "current": {"title": "Module 2: Equivalent Fractions", "sub": "Equivalent fractions.", "size": "120 MB • 3 lessons",
    "outcomes": ["Understand equivalent fractions", "Simplify fractions"], "skills": ["computation"],
    "lessons": [
      {"title": "1. What are Equivalent Fractions?", "kind": "Video lesson", "length": "12 min", "status": "done",
       "thumb": {"$asset": "src/mock/images/course-lesson-1.png"}, "domain": "knowledge"},
      {"title": "2. Finding Equivalent Fractions", "kind": "Video lesson", "length": "15 min", "status": "current",
       "thumb": {"$asset": "src/mock/images/course-lesson-2.png"}, "domain": "skills"},
      {"title": "3. Practice", "kind": "Practice", "length": "10 questions", "status": "todo",
       "thumb": {"$asset": "src/mock/images/course-lesson-3.png"}, "domain": "values"}]},
  "resources": [], "progressBreakdown": {"completed": 4, "inProgress": 2, "notStarted": 6},
  "squad": {"learners": 12, "faces": {"$asset": "src/mock/images/course-squad.png"}, "more": 7}, "badges": []
}`

func TestTheSampleLearnerCourseBecomesAClassOfCurriculumTopics(t *testing.T) {
	c, err := learnerCourseFromExport(json.RawMessage(sampleLearnerCourseJSON))
	if err != nil {
		t.Fatal(err)
	}
	if c.title != "Fractions and Decimals" || c.subject != "Mathematics" || c.level != "P7" {
		t.Errorf("the class, its subject and its level as the curriculum names it: %q %q %q", c.title, c.subject, c.level)
	}
	if len(c.topics) != 3 || c.topics[0].name != "Understanding Fractions" || c.topics[2].name != "Adding and Subtracting Fractions" {
		t.Fatalf("the modules become the topics in their order: %+v", c.topics)
	}
	two := c.topics[1]
	if len(two.outcomes) != 2 || two.outcomes[1] != "Simplify fractions" || len(c.topics[0].outcomes) != 0 {
		t.Errorf("the current module's outcomes go to its topic: %+v", c.topics)
	}
	if len(two.lessons) != 3 {
		t.Fatalf("the current module's lessons: %+v", two.lessons)
	}
	first, second, practice := two.lessons[0], two.lessons[1], two.lessons[2]
	if first.title != "What are Equivalent Fractions?" || first.seconds != 720 || !first.attended {
		t.Errorf("a done video lesson: its title without its number, its length and the learner's attendance: %+v", first)
	}
	if second.seconds != 900 || second.attended {
		t.Errorf("the lesson the learner is on isn't attended yet: %+v", second)
	}
	if practice.seconds != 0 || practice.attended {
		t.Errorf("a practice has no recording: %+v", practice)
	}
	one, three := c.topics[0].lessons, c.topics[2].lessons
	if len(one) != 1 || one[0].title != "Understanding Fractions" || !one[0].attended || len(three) != 1 || three[0].attended {
		t.Errorf("every other module has a lesson of its name, attended when the module is finished: %+v / %+v", one, three)
	}
	if c.pictures.Subjects["Mathematics"].Hero == nil || *c.pictures.Subjects["Mathematics"].Hero != "course/course-hero.png" ||
		*c.pictures.Subjects["Mathematics"].HeroPhone != "course/course-hero-phone.jpg" {
		t.Errorf("the subject's pictures are site keys: %+v", c.pictures.Subjects)
	}
	if len(c.pictures.Lessons) != 3 || c.pictures.Lessons[2] != "course/course-lesson-3.png" || c.assets["course/course-lesson-1.png"] != "src/mock/images/course-lesson-1.png" {
		t.Errorf("the lesson pictures are stored: %v %v", c.pictures.Lessons, c.assets)
	}
	if _, ok := c.assets["course/course-squad.png"]; ok {
		t.Errorf("what the course page hides isn't stored: %v", c.assets)
	}
}

func TestASampleLearnerCourseNeedsItsModules(t *testing.T) {
	for name, raw := range map[string]string{
		"no modules":       `{"title": "Fractions", "subject": "Mathematics", "level": "Primary 7", "modules": []}`,
		"an unknown level": `{"title": "Fractions", "subject": "Mathematics", "level": "Year 9", "modules": [{"title": "One"}]}`,
		"no title":         `{"title": "", "subject": "Mathematics", "level": "Primary 7", "modules": [{"title": "One"}]}`,
	} {
		if _, err := learnerCourseFromExport(json.RawMessage(raw)); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
}
