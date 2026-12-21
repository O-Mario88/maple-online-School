package main

import (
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
