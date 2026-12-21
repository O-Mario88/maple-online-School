package prospectus

import (
	"strings"
	"testing"
	"time"
)

func TestContentIsTidiedAndRefusedWhenItCannotBeShown(t *testing.T) {
	tidied, err := tidy(Content{
		Name: "  Lakeview  ", Sports: []string{" Football ", "Football", ""}, Clubs: nil,
		Projects:   []Project{{Title: " Solar pump ", Area: " Physics "}},
		Facilities: []Facility{{Title: "Library"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if tidied.Name != "Lakeview" || len(tidied.Sports) != 1 || tidied.Clubs == nil || tidied.Projects[0].Title != "Solar pump" || tidied.Projects[0].Area != "Physics" || tidied.Resources == nil {
		t.Errorf("tidied: %+v", tidied)
	}
	long := strings.Repeat("a", 121)
	for name, c := range map[string]Content{
		"a tagline over 120":              {Tagline: long},
		"about over 500":                  {About: strings.Repeat("a", 501)},
		"a project without a title":       {Projects: []Project{{Area: "Physics"}}},
		"two projects with one title":     {Projects: []Project{{Title: "Pump"}, {Title: "pump "}}},
		"two facilities with one title":   {Facilities: []Facility{{Title: "Library"}, {Title: "library"}}},
		"a resource with no file":         {Resources: []Resource{{Title: "Handbook"}}},
		"more students than any school's": {Students: maxPeople + 1},
		"fewer staff than none":           {Staff: -1},
	} {
		if _, err := tidy(c); err == nil {
			t.Errorf("%s was accepted", name)
		}
	}
}

func TestWhatIsMissingBeforeMapleCanReview(t *testing.T) {
	if got := missing(Content{}); len(got) != 2 {
		t.Errorf("a name and a description are asked for: %v", got)
	}
	if got := missing(Content{Name: "Lakeview", About: strings.Repeat("a", aboutMin)}); len(got) != 0 {
		t.Errorf("nothing else is: %v", got)
	}
}

func TestLinksSizesAndDatesDoNotMakeAProspectusDifferent(t *testing.T) {
	url := "https://example.test/a"
	a := Content{Name: "Lakeview", Projects: []Project{{Title: "Pump", Photo: "asset:a.jpg"}}, Resources: []Resource{{Title: "Handbook", Media: "m"}}}
	b := Content{Name: "Lakeview", Projects: []Project{{Title: "Pump", Photo: "asset:a.jpg", PhotoURL: &url}},
		Resources: []Resource{{Title: "Handbook", Media: "m", URL: url, Size: 9, UpdatedAt: time.Now()}}}
	if !same(a, b) {
		t.Error("the same words and files are the same prospectus")
	}
	b.Projects[0].Published = true
	if same(a, b) {
		t.Error("publishing a project changes it")
	}
}
