package main

import (
	"encoding/json"
	"math"
	"strings"
	"testing"
)

// The sample learner course in the export's shape (camelCase, pictures as $asset).
const sampleLearnerCourseJSON = `{
  "id": "fractions-and-decimals", "subject": "Mathematics", "level": "Primary 7",
  "subjectIcon": {"$asset": "src/mock/images/course-subject.png"},
  "title": "Fractions and Decimals", "sub": "Fractions and decimals in real life.", "progress": 0.6,
  "hero": {"$asset": "src/mock/images/course-hero.png"}, "heroPhone": {"$asset": "src/mock/images/course-hero-phone.jpg"},
  "stats": [
    {"icon": {"$asset": "src/mock/images/course-stat-lessons.png"}, "value": "12", "label": "Lessons"},
    {"icon": {"$asset": "src/mock/images/course-stat-time.png"}, "value": "3h 20m", "label": "Total time"},
    {"icon": {"$asset": "src/mock/images/course-stat-trophy.png"}, "value": "75%", "label": "Class average"},
    {"icon": {"$asset": "src/mock/images/course-stat-ends.png"}, "value": "Ends in", "label": "6 weeks"}],
  "modules": [
    {"n": 1, "title": "Understanding Fractions", "progress": 1, "icon": {"$asset": "src/mock/images/course-module-1.png"}},
    {"n": 2, "title": "Equivalent Fractions", "progress": 0.6, "icon": {"$asset": "src/mock/images/course-module-2.png"}},
    {"n": 3, "title": "Adding and Subtracting Fractions", "progress": 0, "icon": {"$asset": "src/mock/images/course-module-3.png"}},
    {"n": 4, "title": "Decimals and Place Value", "progress": 0, "icon": {"$asset": "src/mock/images/course-module-4.png"}},
    {"n": 5, "title": "Operations with Decimals", "progress": 0, "icon": {"$asset": "src/mock/images/course-module-5.png"}},
    {"n": 6, "title": "Real-Life Problem Solving", "progress": 0, "icon": {"$asset": "src/mock/images/course-module-6.png"}}],
  "current": {"title": "Module 2: Equivalent Fractions", "sub": "Equivalent fractions.", "size": "120 MB • 4 lessons",
    "outcomes": ["Understand equivalent fractions", "Simplify fractions"], "skills": ["computation", "critical"],
    "lessons": [
      {"title": "1. What are Equivalent Fractions?", "kind": "Video lesson", "length": "12 min", "status": "done",
       "thumb": {"$asset": "src/mock/images/course-lesson-1.png"}, "domain": "knowledge"},
      {"title": "2. Finding Equivalent Fractions", "kind": "Video lesson", "length": "15 min", "status": "current",
       "thumb": {"$asset": "src/mock/images/course-lesson-2.png"}, "domain": "skills"},
      {"title": "3. Simplifying Fractions", "kind": "Video lesson", "length": "14 min", "status": "todo",
       "thumb": {"$asset": "src/mock/images/course-lesson-3.png"}, "domain": "skills"},
      {"title": "4. Practice and Real-Life Examples", "kind": "Practice", "length": "10 questions", "status": "todo",
       "thumb": {"$asset": "src/mock/images/course-lesson-4.png"}, "domain": "values"}]},
  "resources": [
    {"title": "Module Notes", "meta": "PDF • 2 MB", "icon": {"$asset": "src/mock/images/course-file-1.png"}},
    {"title": "Workbook", "meta": "PDF • 4 MB", "icon": {"$asset": "src/mock/images/course-file-2.png"}}],
  "progressBreakdown": {"completed": 4, "inProgress": 2, "notStarted": 6},
  "squad": {"learners": 12, "faces": {"$asset": "src/mock/images/course-squad.png"}, "more": 5},
  "badges": [{"title": "Lesson Streak", "detail": "3 days", "icon": {"$asset": "src/mock/images/course-badge-1.png"}}]
}`

// What the sample's icon images draw instead, as the export lists it.
var sampleCourseArt = map[string]iconArt{
	"src/mock/images/course-module-1.png": {Icon: "layers", Tone: "blue"},
	"src/mock/images/course-module-2.png": {Icon: "layers", Tone: "blue"},
	"src/mock/images/course-module-3.png": {Icon: "plus", Tone: "blue"},
	"src/mock/images/course-module-4.png": {Icon: "percent", Tone: "blue"},
	"src/mock/images/course-module-5.png": {Icon: "calculator", Tone: "blue"},
	"src/mock/images/course-module-6.png": {Icon: "bulb", Tone: "blue"},
	"src/mock/images/course-file-1.png":   {Icon: "doc", Tone: "red"},
	"src/mock/images/course-file-2.png":   {Icon: "notes", Tone: "blue"},
	"src/mock/images/course-badge-1.png":  {Icon: "bolt", Tone: "amber"},
}

// lessonFigures works a lesson out as the course page does: done once attended for its recording's
// length, and how much of the recording that covers.
func lessonFigures(l courseLessonSeed) (done, started bool, watched int) {
	attended := l.attended > 0
	done = attended && (l.seconds == 0 || l.attended*60 >= l.seconds)
	switch {
	case done:
		watched = l.seconds
	case attended:
		watched = l.attended * 60
	}
	return done, attended && !done, watched
}

func pct(watched, seconds int) int { return int(math.Round(float64(watched) * 100 / float64(seconds))) }

func TestTheSampleLearnerCourseReproducesItsFigures(t *testing.T) {
	c, err := learnerCourseFromExport(json.RawMessage(sampleLearnerCourseJSON), sampleCourseArt)
	if err != nil {
		t.Fatal(err)
	}
	if c.title != "Fractions and Decimals" || c.subject != "Mathematics" || c.level != "P7" || c.description != "Fractions and decimals in real life." {
		t.Errorf("the class: %q %q %q %q", c.title, c.subject, c.level, c.description)
	}
	if len(c.topics) != 6 || c.topics[0].name != "Understanding Fractions" || c.current != 1 {
		t.Fatalf("the modules become the topics in their order: %d, current %d", len(c.topics), c.current)
	}
	lessons, seconds, watched, done, started := 0, 0, 0, 0, 0
	for i, topic := range c.topics {
		tSeconds, tWatched := 0, 0
		for _, l := range topic.lessons {
			d, s, w := lessonFigures(l)
			lessons++
			seconds, watched, tSeconds, tWatched = seconds+l.seconds, watched+w, tSeconds+l.seconds, tWatched+w
			if d {
				done++
			}
			if s {
				started++
			}
		}
		want := []int{100, 60, 0, 0, 0, 0}[i]
		if got := pct(tWatched, tSeconds); got != want {
			t.Errorf("module %d progress = %d%%, the sample says %d%%", i+1, got, want)
		}
		if topic.icon == nil {
			t.Errorf("module %d has no icon", i+1)
		}
	}
	if lessons != 12 || int(math.Round(float64(seconds)/60)) != 200 || pct(watched, seconds) != 60 || done != 4 || started != 2 {
		t.Errorf("the course: %d lessons, %ds, %d%%, %d done, %d started", lessons, seconds, pct(watched, seconds), done, started)
	}
	two := c.topics[1]
	for i, want := range []int{12, 15, 14} {
		if got := int(math.Round(float64(two.lessons[i].seconds) / 60)); got != want {
			t.Errorf("lesson %d shows %d min, the sample %d", i+1, got, want)
		}
	}
	if p := two.lessons[3]; p.kind != "practice" || p.questions != 10 || p.domain != "values" || p.attended != 0 {
		t.Errorf("the practice: %+v", p)
	}
	if two.description != "Equivalent fractions." || len(two.skills) != 2 || len(two.outcomes) != 2 {
		t.Errorf("the current module's guide: %+v", two)
	}
	// Class average: the learner's 4 and the classmates' lessons make 75% of 12 lessons for 12 learners.
	total := 4
	for _, n := range c.classmates {
		total += n
	}
	if len(c.classmates) != 11 || pct(total, 12*12) != 75 {
		t.Errorf("classmates %v make %d%%", c.classmates, pct(total, 12*12))
	}
	if c.figures.endsInWeeks != 6 || c.cohort != 12 || c.squadMembers != 5 || len(c.badges) != 1 || len(c.files) != 2 || c.files[1].bytes != 4<<20 {
		t.Errorf("the rest: %+v %d %d %+v %+v", c.figures, c.cohort, c.squadMembers, c.badges, c.files)
	}
	if *c.topics[3].icon != (iconArt{Icon: "percent", Tone: "blue"}) || *c.badges[0].icon != (iconArt{Icon: "bolt", Tone: "amber"}) {
		t.Errorf("the icons: %+v %+v", c.topics[3].icon, c.badges[0].icon)
	}
	if c.files[0].kind != "notes" || c.files[1].kind != "textbook" {
		t.Errorf("a file's kind follows its icon: %+v", c.files)
	}
	if *c.pictures.Subjects["Mathematics"].Hero != "course/course-hero.png" {
		t.Errorf("the pictures: %+v", c.pictures)
	}
	if c.assets[squadFacesKey] != "src/mock/images/course-squad.png" {
		t.Errorf("the squad's faces are kept to cut: %v", c.assets)
	}
}

func TestASampleLearnerCourseNeedsItsModules(t *testing.T) {
	for name, raw := range map[string]string{
		"no modules":       `{"title": "Fractions", "subject": "Mathematics", "level": "Primary 7", "modules": []}`,
		"an unknown level": `{"title": "Fractions", "subject": "Mathematics", "level": "Year 9", "modules": [{"title": "One"}]}`,
		"no title":         `{"title": "", "subject": "Mathematics", "level": "Primary 7", "modules": [{"title": "One"}]}`,
		"no figures":       `{"title": "Fractions", "subject": "Mathematics", "level": "Primary 7", "modules": [{"title": "One"}]}`,
	} {
		if _, err := learnerCourseFromExport(json.RawMessage(raw), nil); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
}

// A class's squad holds learners of the class (a learner who is not in the class cannot read its squad), so a
// sample whose squad is bigger than the class's other learners cannot be stored as drawn.
func TestASampleCourseSquadFitsInItsClass(t *testing.T) {
	tooMany := strings.Replace(sampleLearnerCourseJSON, `"more": 5}`, `"more": 7}`, 1)
	if tooMany == sampleLearnerCourseJSON {
		t.Fatal("the sample has no squad to enlarge")
	}
	if _, err := learnerCourseFromExport(json.RawMessage(tooMany), sampleCourseArt); err == nil || !strings.Contains(err.Error(), "squad") {
		t.Errorf("a squad of 13 in a class with 11 other learners: %v", err)
	}
}
