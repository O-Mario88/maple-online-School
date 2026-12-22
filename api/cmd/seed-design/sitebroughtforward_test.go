package main

import (
	"encoding/json"
	"testing"
)

// D-14: the design's figures are read as the numbers they stand for, so what Maple had before its records began can be
// brought forward.
func TestTheDesignsFiguresAreReadAsNumbers(t *testing.T) {
	for in, want := range map[string]int64{"1M+": 1_000_000, "10K+": 10_000, "500+": 500, "150+": 150, "1,000,000+": 1_000_000, "12": 12} {
		if got, err := designFigure(in); err != nil || got != want {
			t.Errorf("%q: got %d %v, want %d", in, got, err, want)
		}
	}
	for _, bad := range []string{"", "many", "1.5M+"} {
		if _, err := designFigure(bad); err == nil {
			t.Errorf("%q is not a figure", bad)
		}
	}
}

const siteFiguresSample = `{
  "landing": {"stats": [{"value": "1M+"}, {"value": "10K+"}, {"value": "500+"}, {"value": "150+"}]},
  "aboutPage": {"stats": [{"metric": "learners", "value": "1,000,000+"}, {"metric": "resources", "value": "10,000+"}]},
  "catalogueFacets": {"total": 1660, "kinds": [{"value": "course", "count": 1230}, {"value": "live", "count": 430}]}
}`

func TestTheSitesFiguresComeFromTheHomepageAboutAndExplore(t *testing.T) {
	var raw json.RawMessage = []byte(siteFiguresSample)
	f, err := siteFiguresFromExport(raw)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]int64{"learners": 1_000_000, "teachers": 10_000, "schools": 500, "countries": 150, "resources": 10_000}
	for k, v := range want {
		if f.site[k] != v {
			t.Errorf("%s: got %d, want %d", k, f.site[k], v)
		}
	}
	if f.kinds["course"] != 1230 || f.kinds["live"] != 430 {
		t.Errorf("Explore's kinds: %v", f.kinds)
	}
}

func TestPagesThatDisagreeOnAFigureAreRefused(t *testing.T) {
	clash := `{"landing": {"stats": [{"value": "1M+"}]}, "aboutPage": {"stats": [{"metric": "learners", "value": "50,000+"}]},
		"catalogueFacets": {"total": 1, "kinds": [{"value": "course", "count": 1}]}}`
	if _, err := siteFiguresFromExport(json.RawMessage(clash)); err == nil {
		t.Error("the homepage and about page must agree on how many learners Maple has")
	}
	total := `{"landing": {"stats": []}, "aboutPage": {"stats": []}, "catalogueFacets": {"total": 3, "kinds": [{"value": "course", "count": 1}]}}`
	if _, err := siteFiguresFromExport(json.RawMessage(total)); err == nil {
		t.Error("Explore's total must be the sum of its kinds")
	}
}
