package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// sampleTeacherLibrary is the Resource Library sample as the design export writes it, cut down.
const sampleTeacherLibrary = `{
  "storageUsed": "3.2 GB of 10 GB used",
  "categories": [
    {"id": "all", "countLabel": "248 files"}, {"id": "worksheets", "countLabel": "64 files"},
    {"id": "past-papers", "countLabel": "52 files"}, {"id": "slides", "countLabel": "38 files"},
    {"id": "videos", "countLabel": "28 files"}, {"id": "docs", "countLabel": "42 files"}],
  "leftFolders": [
    {"title": "My Resources", "sub": "12 folders"}, {"title": "Shared with Me", "sub": "5 folders"},
    {"title": "School Department", "sub": "8 folders"}, {"title": "Class Resources", "sub": "6 folders"},
    {"title": "Co-Teaching Collections", "sub": "9 folders"}, {"title": "Favorites", "sub": "0 items"}],
  "subFolders": [
    {"title": "Algebra Worksheets", "filesLabel": "12 files", "folderColor": "#2D4A6E", "badgeBg": "#2D4A6E"},
    {"title": "Functions Slides", "filesLabel": "8 files", "folderColor": "#FCD34D", "badgeBg": "#EA580C"},
    {"title": "Past Papers 2020–2024", "filesLabel": "24 files", "folderColor": "#FCD34D", "badgeBg": "#DC3545"},
    {"title": "Exam Revision", "filesLabel": "10 files", "folderColor": "#FCD34D", "badgeBg": "#D97706"}],
  "files": [
    {"subject": "Mathematics", "level": "Senior 4", "title": "O-Level Maths\nPast Paper 2023.pdf", "meta": "PDF • 2.4 MB", "date": "12 Oct 2026", "kind": "pdf"},
    {"subject": "Mathematics", "level": "Senior 4", "title": "Algebra Worksheet\n1.docx", "meta": "DOCX • 350 KB", "date": "8 Oct 2026", "kind": "docx"},
    {"subject": "Mathematics", "level": "Senior 4", "title": "Solving Equations\nVideo Lesson.mp4", "meta": "MP4 • 120 MB", "date": "5 Oct 2026", "kind": "mp4",
     "videoThumb": {"$asset": "assets/images/mock/teacher-home-live.jpg"}, "videoDuration": "15:24"}],
  "selectedFile": {
    "title": "Functions Worksheet 3.docx", "meta": "DOCX • 420 KB • 8 Oct 2026", "type": "Worksheet",
    "subject": "Mathematics", "level": "O-Level", "tags": ["Functions", "Practice", "Worksheet"],
    "description": "Practice questions on functions.",
    "sharedFaces": [{"$asset": "assets/images/mock/teacher-home-sarah.png"}, {"$asset": "assets/images/mock/teacher-home-daniel.png"},
                    {"$asset": "assets/images/mock/teacher-home-aisha.png"}],
    "sharedExtra": "+3"},
  "collections": [
    {"title": "Mathematics Department", "stats": "124 resources • 6 teachers", "color": "#2D4A6E", "icon": "people",
     "faces": [{"$asset": "assets/images/mock/teacher-home-sarah.png"}, {"$asset": "assets/images/mock/teacher-home-daniel.png"},
               {"$asset": "assets/images/mock/teacher-home-grace.png"}], "extraCount": "+3"},
    {"title": "Holiday Learning Pack", "stats": "32 resources • 3 teachers", "color": "#D97706", "icon": "sparkle",
     "faces": [{"$asset": "assets/images/mock/teacher-home-sarah.png"}, {"$asset": "assets/images/mock/teacher-home-emmanuel.png"},
               {"$asset": "assets/images/mock/teacher-home-peter.png"}]}],
  "popularResources": [
    {"title": "Algebra Worksheet 1.docx", "meta": "350 KB • 8 Oct 2026"},
    {"title": "O-Level Maths Past Paper 2023.pdf", "meta": "2.4 MB • 12 Oct 2026"}]
}`

func TestTheSampleResourceLibraryIsReadAsRecords(t *testing.T) {
	lib, err := teacherLibraryFromExport(json.RawMessage(sampleTeacherLibrary), "assets/images/mock/teacher-home-sarah.png")
	if err != nil {
		t.Fatal(err)
	}
	if lib.storage != 3_200_000_000 {
		t.Errorf("storage: %d", lib.storage)
	}
	if lib.categories["all"] != 248 || lib.categories["worksheets"] != 64 || lib.categories["docs"] != 42 {
		t.Errorf("categories: %v", lib.categories)
	}
	if lib.sections["mine"] != 12 || lib.sections["collections"] != 9 || lib.sections["favorites"] != 0 {
		t.Errorf("sections: %v", lib.sections)
	}
	want := []libFolderSeed{{"Algebra Worksheets", 12, "blue", "notes"}, {"Functions Slides", 8, "yellow", "slides"},
		{"Past Papers 2020–2024", 24, "yellow", "pdf"}, {"Exam Revision", 10, "yellow", "revision"}}
	for i, f := range want {
		if lib.folders[i] != f {
			t.Errorf("folder %d: %+v, want %+v", i, lib.folders[i], f)
		}
	}

	kampala := time.FixedZone("EAT", 3*60*60)
	paper := lib.files[0]
	if paper.name != "O-Level Maths Past Paper 2023.pdf" || paper.title != "O-Level Maths Past Paper 2023" || paper.size != 2_400_000 ||
		paper.contentType != "mock_exam" || paper.mime != "application/pdf" || !paper.at.Equal(time.Date(2026, 10, 12, 9, 0, 0, 0, kampala)) {
		t.Errorf("past paper: %+v", paper)
	}
	for _, f := range lib.files {
		if f.subject != "Mathematics" || f.level != "Senior 4" {
			t.Errorf("%s is for %q %q", f.name, f.subject, f.level)
		}
	}
	if w := lib.files[1]; w.size != 350_000 || w.contentType != "worksheet" {
		t.Errorf("worksheet: %+v", w)
	}
	if v := lib.files[2]; v.duration != 924 || v.thumb != "assets/images/mock/teacher-home-live.jpg" || v.contentType != "video" || v.mime != "video/mp4" {
		t.Errorf("video: %+v", v)
	}

	sel := lib.selected
	if sel.name != "Functions Worksheet 3.docx" || sel.size != 420_000 || sel.contentType != "worksheet" || len(sel.tags) != 3 || sel.subject != "Mathematics" {
		t.Errorf("selected: %+v", sel)
	}
	// Shared with: the owner and five colleagues, the two whose faces show first.
	if len(lib.sharedWith) != 5 || lib.sharedWith[0] != "daniel" || lib.sharedWith[1] != "aisha" {
		t.Errorf("shared with: %v", lib.sharedWith)
	}
	if c := lib.collections[0]; c.title != "Mathematics Department" || c.resources != 124 || len(c.members) != 5 || c.members[0] != "daniel" || c.members[1] != "grace" || c.color != "blue" {
		t.Errorf("collection: %+v", c)
	}
	if c := lib.collections[1]; len(c.members) != 2 || c.color != "amber" || c.icon != "sparkle" {
		t.Errorf("a collection of three teachers: %+v", c)
	}
	if lib.colleagues[0] != "daniel" || len(lib.colleagues) != 5 {
		t.Errorf("colleagues, in the order the sample first shows them: %v", lib.colleagues)
	}
	if len(lib.popular) != 2 || lib.popular[0] != "Algebra Worksheet 1.docx" {
		t.Errorf("popular: %v", lib.popular)
	}
}

func TestEachSampleFileHasAPlaceholderOfItsKind(t *testing.T) {
	for _, mime := range []string{"application/pdf", "image/png", "video/mp4",
		"application/vnd.openxmlformats-officedocument.wordprocessingml.document"} {
		data, err := placeholderFile("Algebra Worksheet 1.docx", mime)
		if err != nil || len(data) == 0 {
			t.Errorf("%s: %v", mime, err)
		}
	}
	if data, _ := placeholderFile("Trigonometry Summary.png", "image/png"); string(data[1:4]) != "PNG" {
		t.Errorf("a picture is a PNG")
	}
}

func TestTheExportedSampleLibraryReads(t *testing.T) {
	path := os.Getenv("DESIGN_PAGES")
	if path == "" {
		t.Skip("DESIGN_PAGES not set")
	}
	raw, err := os.ReadFile(filepath.Clean(path))
	if err != nil {
		t.Fatal(err)
	}
	var pages pagesExport
	if err := json.Unmarshal(raw, &pages); err != nil {
		t.Fatal(err)
	}
	var teacher struct {
		Library json.RawMessage `json:"teacherLibrary"`
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil {
		t.Fatal(err)
	}
	lib, err := teacherLibraryFromExport(teacher.Library, "assets/images/mock/teacher-home-sarah.png")
	if err != nil {
		t.Fatal(err)
	}
	if len(lib.files) != 8 || len(lib.collections) != 4 || len(lib.colleagues) != 5 {
		t.Errorf("the sample: %d files, %d collections, %d colleagues", len(lib.files), len(lib.collections), len(lib.colleagues))
	}
}
