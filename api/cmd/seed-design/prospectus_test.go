package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"testing"
)

func TestAProspectusKeepsItsProjectsInOrderAndRefusesAnEmptyOne(t *testing.T) {
	list, err := prospectusFromExport(json.RawMessage(`{"lakeview":{"teachers":87,"learnersBefore":1161,"cover":{"$asset":"assets/images/mock/prospectus-campus.jpg"},"grades":[{"candidates":392,"distinctions":82,"credits":180,"passes":75}],
		"fees":{"year":2027,"lines":[{"label":"Day","amountUGX":5400000}]},"sports":["Football"],"clubs":["Debate"],
		"projects":[{"title":"Smart Irrigation","area":"Agriculture","classLabel":"Senior 3","photo":{"$asset":"assets/images/mock/prospectus-irrigation.jpg"}},
		{"title":"Solar Power","area":"Physics","classLabel":"Senior 4"}]}}`))
	if err != nil {
		t.Fatal(err)
	}
	p := list["lakeview"]
	if p.Teachers != 87 || len(p.Projects) != 2 || p.Projects[0].Title != "Smart Irrigation" || assetKey(p.Projects[1].Photo) != nil {
		t.Errorf("as the sample has it: %+v", p)
	}
	if k := assetKey(p.Projects[0].Photo); k == nil || *k != networkPhotos+"prospectus-irrigation.jpg" {
		t.Errorf("the picture's key: %v", k)
	}
	if k := assetKey(p.Cover); k == nil || *k != networkPhotos+"prospectus-campus.jpg" {
		t.Errorf("the campus picture's key: %v", k)
	}
	if p.Grades[0].Credits != 180 || p.Fees.Lines[0].Amount != 5_400_000 || p.LearnersBefore != 1161 {
		t.Errorf("its grades, fees and last year's learners: %+v", p)
	}
	if _, err := prospectusFromExport(nil); err == nil {
		t.Error("a missing sample is refused")
	}
	if _, err := prospectusFromExport(json.RawMessage(`{"lakeview":{"teachers":0}}`)); err == nil {
		t.Error("a school without its teachers is refused")
	}
}

func TestASampleFileIsWhatItsNameSays(t *testing.T) {
	pdf, kind, err := resourceFile("Lakeview", sampleResource{Title: "School Prospectus", FileName: "Prospectus 2027.pdf"})
	if err != nil || kind != "application/pdf" || !bytes.HasPrefix(pdf, []byte("%PDF")) {
		t.Errorf("a PDF: %s %v", kind, err)
	}
	guides := sampleResource{Title: "Subject Course Guides", FileName: "Subject course guides.zip"}
	data, kind, err := resourceFile("Lakeview", guides)
	if err != nil || kind != "application/zip" {
		t.Fatalf("a ZIP: %s %v", kind, err)
	}
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil || len(z.File) != 1 || z.File[0].Name != "Subject course guides.pdf" {
		t.Errorf("the ZIP holds its document: %v", err)
	}
	if again, _, _ := resourceFile("Lakeview", guides); !bytes.Equal(again, data) {
		t.Error("the same sample makes the same file, so seeding again stores nothing new")
	}
	if _, _, err := resourceFile("Lakeview", sampleResource{Title: "Notes", FileName: "notes.docx"}); err == nil {
		t.Error("a file of another kind is refused")
	}
}
