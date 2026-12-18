package main

import (
	"encoding/json"
	"testing"
	"time"
)

const sampleLibraryHub = `{
  "books": [
    {"id": "p6-ict", "title": "ICT: Spreadsheets & Databases (S3)", "subject": "ICT", "level": "Senior 3", "type": "E-books", "language": "English",
     "rating": 4.7, "cover": {"$asset": "assets/images/mock/lib-rec-5.png"}, "uploader": "Ms. Nambasa", "views": 9000, "likes": 700, "comments": 40, "topic": "Electronic Spreadsheets"},
    {"id": "fractions", "title": "Mathematics: Quadratic Equations & Graphs (S3)", "subject": "Mathematics", "level": "Senior 3", "type": "E-books", "language": "English",
     "rating": 4.9, "cover": {"$asset": "assets/images/mock/lib-t-fractions.png"}, "uploader": "Ms. Achieng", "views": 7645, "likes": 688, "comments": 53, "topic": "Quadratic Equations"},
    {"id": "solar-system", "title": "Physics: Linear Motion & Forces (S3)", "subject": "Physics", "level": "Senior 3", "type": "Videos", "language": "Luganda",
     "rating": 4.9, "cover": {"$asset": "assets/images/mock/lib-t-solar-system.png"}, "uploader": "Mr. Okello", "views": 2300, "likes": 230, "comments": 89},
    {"id": "model-essays", "title": "NCDC Model Essays & Marking Guide (S4)", "subject": "English", "level": "Senior 4", "type": "Teacher Guides", "language": "English",
     "rating": 4.8, "cover": null, "uploader": "Mr. Okello", "views": 100, "likes": 1, "comments": 2},
    {"id": "ple", "title": "UNEB PLE Mathematics Practice Pack (P7)", "subject": "Mathematics", "level": "Primary 7", "type": "Practice Papers", "language": "English",
     "rating": 4.8, "cover": null, "uploader": "Mr. Okello", "views": 50, "likes": 1, "comments": 2}
  ],
  "subjects": [{"name": "Mathematics", "count": "1,342 resources"}, {"name": "ICT", "count": "986 resources"}],
  "continue": [{"id": "fractions", "progress": 0.68}],
  "completed": [{"id": "solar-system", "on": "Oct 20, 2026"}],
  "recommended": ["fractions"],
  "popular": ["solar-system", "p6-ict"],
  "newArrivals": ["fractions", "p6-ict"],
  "teacherPicks": ["model-essays"],
  "myLibrary": [
    {"title": "My Books", "meta": "24 books saved"}, {"title": "Bookmarks", "meta": "18 bookmarks"},
    {"title": "Notes & Highlights", "meta": "36 notes"}, {"title": "Recently Viewed", "meta": "8 items"}
  ]
}`

func TestTheDesignLibraryBecomesBooksWithTheirFiguresAndTheLearnersReading(t *testing.T) {
	l, err := libraryFromExport([]byte(sampleLibraryHub))
	if err != nil {
		t.Fatal(err)
	}
	if len(l.books) != 5 {
		t.Fatalf("books: %d", len(l.books))
	}
	ict, maths, physics, guide, paper := l.books[0], l.books[1], l.books[2], l.books[3], l.books[4]
	if ict.kind != "textbook" || physics.kind != "video" || guide.kind != "slides" || paper.kind != "mock_exam" {
		t.Errorf("kinds: %s %s %s %s", ict.kind, physics.kind, guide.kind, paper.kind)
	}
	if physics.language != "lg" || ict.language != "en" || ict.schoolLevel != "secondary" || paper.schoolLevel != "primary" {
		t.Errorf("language and school level: %s %s %s %s", physics.language, ict.language, ict.schoolLevel, paper.schoolLevel)
	}
	if maths.cover != "library/lib-t-fractions.png" || l.assets[maths.cover] != "assets/images/mock/lib-t-fractions.png" || guide.cover != "" {
		t.Errorf("covers: %q %v %q", maths.cover, l.assets, guide.cover)
	}
	if physics.monthViews <= ict.monthViews || ict.monthViews == 0 || maths.monthViews != 0 || physics.monthViews > physics.views {
		t.Errorf("this month's views rank the popular shelf: %d %d %d", physics.monthViews, ict.monthViews, maths.monthViews)
	}
	if !(maths.publishedAgo < ict.publishedAgo && ict.publishedAgo < physics.publishedAgo && physics.publishedAgo < guide.publishedAgo) {
		t.Errorf("new arrivals are the newest, in order, then the rest in the sample's order: %v %v %v %v", maths.publishedAgo, ict.publishedAgo, physics.publishedAgo, guide.publishedAgo)
	}
	if !maths.featured || ict.featured {
		t.Errorf("Maple features the books the sample recommends: %v %v", maths.featured, ict.featured)
	}
	if maths.topic != "Quadratic Equations" || physics.topic != "" {
		t.Errorf("topics: %q %q", maths.topic, physics.topic)
	}
	if len(l.subjects) != 2 || l.subjects[0].name != "Mathematics" || l.subjects[0].resources != 1342 || l.subjects[1].resources != 986 {
		t.Errorf("subjects: %+v", l.subjects)
	}
	if l.saved != 24 || l.bookmarks != 18 || l.notes != 36 {
		t.Errorf("my library: %d %d %d", l.saved, l.bookmarks, l.notes)
	}
	if len(l.reading) != 2 || l.reading[0].id != "fractions" || l.reading[0].percent != 68 || l.reading[0].finished {
		t.Errorf("reading in progress: %+v", l.reading)
	}
	done := l.reading[1]
	if done.id != "solar-system" || !done.finished || done.ago != 24*time.Hour || done.percent != 100 {
		t.Errorf("finished reading, a day before the sample's today: %+v", done)
	}
	if len(l.picks) != 1 || l.picks[0] != "model-essays" {
		t.Errorf("teacher picks: %v", l.picks)
	}
}

func TestTheDesignLibraryMustNameItsBooks(t *testing.T) {
	if _, err := libraryFromExport([]byte(`{"books": [], "popular": ["nope"]}`)); err == nil {
		t.Error("a library with no books")
	}
	if _, err := libraryFromExport([]byte(`{"books": [{"id": "a", "title": "A", "subject": "Mathematics", "level": "Senior 3", "type": "E-books", "language": "English"}], "popular": ["nope"]}`)); err == nil {
		t.Error("a shelf naming a book the library lacks")
	}
}

// The learner home's book in progress is the library's: the first book Continue Reading lists, read as far.
func TestTheHomesBookLeadsTheLibrarysContinueReading(t *testing.T) {
	lib := func(raw string) sampleLibrary {
		var l sampleLibrary
		if err := json.Unmarshal([]byte(raw), &l); err != nil {
			t.Fatal(err)
		}
		return l
	}
	var home sampleLearnerHome
	if err := json.Unmarshal([]byte(`{"reading": {"title": "Our Changing Earth", "subject": "Geography", "percent": 65}}`), &home); err != nil {
		t.Fatal(err)
	}
	books := `"books": [{"id": "earth", "title": "Our Changing Earth"}, {"id": "maths", "title": "Maths"}]`
	if err := homeBookLeadsLibrary(home, lib(`{`+books+`, "continue": [{"id": "earth", "progress": 0.65}, {"id": "maths", "progress": 0.5}]}`)); err != nil {
		t.Errorf("the home's book first: %v", err)
	}
	for _, cont := range []string{
		`[{"id": "maths", "progress": 0.5}, {"id": "earth", "progress": 0.65}]`,
		`[{"id": "earth", "progress": 0.4}]`,
		`[]`,
	} {
		if err := homeBookLeadsLibrary(home, lib(`{`+books+`, "continue": `+cont+`}`)); err == nil {
			t.Errorf("accepted %s", cont)
		}
	}
	if err := homeBookLeadsLibrary(sampleLearnerHome{}, lib(`{`+books+`, "continue": []}`)); err != nil {
		t.Errorf("a home reading nothing: %v", err)
	}
}

func TestTheTeacherAndParentShareTheSampleLibraryShelf(t *testing.T) {
	got := libraryShelfOwners(feedPeople{learner: 1, teacher: 2, parent: 3, head: 4})
	if len(got) != 2 || got[0] != 2 || got[1] != 3 {
		t.Errorf("the design draws the same Digital Library for the teacher and the parent: %v", got)
	}
}
