package main

import (
	"encoding/json"
	"testing"
)

func TestAProspectusKeepsItsProjectsInOrderAndRefusesAnEmptyOne(t *testing.T) {
	list, err := prospectusFromExport(json.RawMessage(`{"lakeview":{"teachers":87,"sports":["Football"],"clubs":["Debate"],
		"projects":[{"title":"Smart Irrigation","area":"Agriculture","classLabel":"Senior 3","photo":{"$asset":"assets/images/mock/prospectus-irrigation.jpg"}},
		{"title":"Solar Power","area":"Physics","classLabel":"Senior 4"}]}}`))
	if err != nil {
		t.Fatal(err)
	}
	p := list["lakeview"]
	if p.Teachers != 87 || len(p.Projects) != 2 || p.Projects[0].Title != "Smart Irrigation" || p.Projects[1].photoKey() != nil {
		t.Errorf("as the sample has it: %+v", p)
	}
	if k := p.Projects[0].photoKey(); k == nil || *k != networkPhotos+"prospectus-irrigation.jpg" {
		t.Errorf("the picture's key: %v", k)
	}
	if _, err := prospectusFromExport(nil); err == nil {
		t.Error("a missing sample is refused")
	}
	if _, err := prospectusFromExport(json.RawMessage(`{"lakeview":{"teachers":0}}`)); err == nil {
		t.Error("a school without its teachers is refused")
	}
}
