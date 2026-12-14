package main

import (
	"encoding/json"
	"testing"
)

// sampleSchoolLibrary is School admin › Library's sample as the design export writes it, cut down.
const sampleSchoolLibrary = `{"library": {
  "school": "Kampala Hill School",
  "stats": [
    {"value": "1,842", "label": "Total Resources"}, {"value": "432", "label": "Textbooks"},
    {"value": "1,248", "label": "Past Papers"}, {"value": "356", "label": "Lesson Plans"},
    {"value": "128", "label": "Schemes of Work"}, {"value": "213", "label": "Department Resources"}],
  "folders": [{"name": "Primary", "count": "6 folders", "tone": "blue"}, {"name": "Past Papers", "count": "12 folders", "tone": "red"}],
  "resources": [
    {"id": "r1", "title": "Primary 5 Mathematics Learner’s Book", "format": "PDF", "size": "12.5 MB", "kind": "Textbook", "cover": {"$asset": "assets/images/mock/lib-cover-1.png"}},
    {"id": "r4", "title": "Primary 6 English Lesson Plan - Term 1", "format": "DOC", "size": "1.1 MB", "kind": "Lesson Plan", "cover": {"$asset": "assets/images/mock/lib-cover-4.png"}},
    {"id": "r6", "title": "Primary School Schemes of Work", "format": "XLSX", "size": "2.3 MB", "kind": "Scheme of Work", "cover": {"$asset": "assets/images/mock/lib-cover-6.png"}}],
  "publicResources": [
    {"id": "p2", "title": "Fractions Made Simple (Video Series)", "format": "MP4", "size": "12 videos", "kind": "Video", "cover": {"$asset": "assets/images/mock/lib-cover-1.png"}, "owner": "Maple Public Library"},
    {"id": "p4", "title": "A’Level Biology Past Papers 2018–2025", "format": "PDF", "size": "31.2 MB", "kind": "Past Paper", "cover": {"$asset": "assets/images/mock/lib-cover-7.png"}, "owner": "Maple Public Library"}],
  "phoneMenu": [
    {"title": "Multimedia", "count": "89 resources"}, {"title": "My Uploads", "count": "67 resources"},
    {"title": "Shared with Teachers", "count": "412 resources"}]
}}`

func TestTheSampleSchoolLibraryIsReadAsRecords(t *testing.T) {
	lib, err := schoolLibraryFromExport(json.RawMessage(sampleSchoolLibrary))
	if err != nil {
		t.Fatal(err)
	}
	if len(lib.folders) != 2 || lib.folders[1] != (schoolFolderSeed{name: "Past Papers", tone: "red", folders: 12}) {
		t.Errorf("folders: %+v", lib.folders)
	}
	if len(lib.resources) != 3 {
		t.Fatalf("resources: %+v", lib.resources)
	}
	book, plan, scheme := lib.resources[0], lib.resources[1], lib.resources[2]
	if book.kind != "textbook" || book.mime != "application/pdf" || book.size != 12.5*(1<<20) || book.cover != "assets/images/mock/lib-cover-1.png" || book.subject != "Mathematics" {
		t.Errorf("the textbook: %+v", book)
	}
	if plan.kind != "lesson_plan" || plan.mime != docxMime || plan.subject != "English" {
		t.Errorf("the lesson plan, a Word file: %+v", plan)
	}
	if scheme.kind != "scheme_of_work" || scheme.mime != xlsxMime || scheme.subject != "" {
		t.Errorf("the scheme of work: %+v", scheme)
	}
	if book.level != "primary" || plan.level != "primary" || scheme.level != "primary" {
		t.Errorf("levels: %q %q %q", book.level, plan.level, scheme.level)
	}
	for title, want := range map[string]string{"P7 English Past Paper 2024": "primary", "LS Science Textbook Form 1": "lower_secondary",
		"O’Level Mathematics Past Papers (2020-2024)": "lower_secondary", "A’Level Biology Student’s Book": "upper_secondary", "Study Skills": ""} {
		if got := sampleLevel(title); got != want {
			t.Errorf("the level of %q: %q, want %q", title, got, want)
		}
	}
	if !book.at.After(plan.at) || !plan.at.After(scheme.at) {
		t.Errorf("the sample lists the newest first: %v %v %v", book.at, plan.at, scheme.at)
	}
	if len(lib.public) != 2 || lib.public[0].contentType != "video" || lib.public[0].mime != "video/mp4" || lib.public[1].contentType != "mock_exam" {
		t.Errorf("Maple's public resources: %+v", lib.public)
	}
	want := map[string]int64{"total": 1842, "textbook": 432, "past_paper": 1248, "lesson_plan": 356, "scheme_of_work": 128,
		"department": 213, "multimedia": 89, "uploads": 67, "shared_with_teachers": 412}
	for k, v := range want {
		if lib.counts[k] != v {
			t.Errorf("count %s: %d, want %d", k, lib.counts[k], v)
		}
	}
	// What the records don't hold is brought forward: the three files are a textbook, a lesson plan and a scheme.
	forward := lib.broughtForward()
	if forward["total"] != 1839 || forward["textbook"] != 431 || forward["lesson_plan"] != 355 || forward["scheme_of_work"] != 127 ||
		forward["past_paper"] != 1248 || forward["uploads"] != 64 || forward["multimedia"] != 89 || forward["department"] != 213 {
		t.Errorf("brought forward: %v", forward)
	}
}
