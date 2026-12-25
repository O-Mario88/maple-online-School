package prospectus

import (
	"fmt"
	"reflect"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

// Content is what a school says of itself. A photo is named by where it is kept: "asset:" and its key once Maple has
// put it on the profile, "media:" and its id while only the school has it. The links, sizes and kinds are filled in
// for the page and never stored.
type Content struct {
	Name       string     `json:"name"`
	Tagline    string     `json:"tagline"`
	About      string     `json:"about"`
	Cover      string     `json:"cover"`
	CoverURL   *string    `json:"cover_url"`
	Students   int        `json:"students"`
	Staff      int        `json:"staff"`
	Projects   []Project  `json:"projects"`
	Resources  []Resource `json:"resources"`
	Facilities []Facility `json:"facilities"`
	Sports     []string   `json:"sports"`
	Clubs      []string   `json:"clubs"`
}

// Project is a project learners made; it is shown only while published.
type Project struct {
	Title      string  `json:"title"`
	Area       string  `json:"area"`
	ClassLabel string  `json:"class_label"`
	Photo      string  `json:"photo"`
	PhotoURL   *string `json:"photo_url"`
	Published  bool    `json:"published"`
}

// Resource is a file the school shares. UpdatedAt is when the file itself was last changed.
type Resource struct {
	Title     string    `json:"title"`
	Media     string    `json:"media"`
	FileName  string    `json:"file_name"`
	UpdatedAt time.Time `json:"updated_at"`
	Type      string    `json:"content_type"`
	Size      int       `json:"size_bytes"`
	URL       string    `json:"url"`
}

// Facility is a part of the campus.
type Facility struct {
	Title     string  `json:"title"`
	Photo     string  `json:"photo"`
	PhotoURL  *string `json:"photo_url"`
	Available bool    `json:"available"`
}

const (
	nameMax       = 200
	taglineMax    = 120
	aboutMin      = 50
	aboutMax      = 500
	maxPeople     = 100_000
	titleMax      = 120
	facilityMax   = 80
	areaMax       = 60
	classMax      = 40
	fileNameMax   = 200
	itemMax       = 60
	listMax       = 24
	resourcesMax  = 12
	assetRef      = "asset:"
	mediaRef      = "media:"
	missingName   = "Give your institution’s name."
	missingAbout  = "Write at least 50 characters about your school."
	twiceMessage  = "Two %s are called “%s”. Give each its own name."
	titleMessage  = "Give each %s a name of at most %d characters."
	tooManyOfThem = "Show at most %d %s."
)

// tidy trims the content, drops empty and repeated activities, and refuses what the profile could not show.
func tidy(c Content) (Content, error) {
	c.Name, c.Tagline, c.About = strings.TrimSpace(c.Name), strings.TrimSpace(c.Tagline), strings.TrimSpace(c.About)
	switch {
	case utf8.RuneCountInString(c.Name) > nameMax:
		return c, invalid(fmt.Sprintf("Keep the name to %d characters.", nameMax))
	case utf8.RuneCountInString(c.Tagline) > taglineMax:
		return c, invalid(fmt.Sprintf("Keep the tagline to %d characters.", taglineMax))
	case utf8.RuneCountInString(c.About) > aboutMax:
		return c, invalid(fmt.Sprintf("Keep the description to %d characters.", aboutMax))
	case c.Students < 0 || c.Students > maxPeople || c.Staff < 0 || c.Staff > maxPeople:
		return c, invalid(fmt.Sprintf("Give the number of students and staff, up to %d.", maxPeople))
	}
	var err error
	if c.Projects, err = tidyProjects(c.Projects); err != nil {
		return c, err
	}
	if c.Resources, err = tidyResources(c.Resources); err != nil {
		return c, err
	}
	if c.Facilities, err = tidyFacilities(c.Facilities); err != nil {
		return c, err
	}
	if c.Sports, err = tidyList(c.Sports, "sports"); err != nil {
		return c, err
	}
	c.Clubs, err = tidyList(c.Clubs, "clubs")
	return c, err
}

// titles checks the names of a list's items: each there, short enough and used once.
func titles(list []string, one, many string, longest, most int) error {
	if len(list) > most {
		return invalid(fmt.Sprintf(tooManyOfThem, most, many))
	}
	seen := map[string]bool{}
	for _, t := range list {
		if t == "" || utf8.RuneCountInString(t) > longest {
			return invalid(fmt.Sprintf(titleMessage, one, longest))
		}
		if seen[strings.ToLower(t)] {
			return invalid(fmt.Sprintf(twiceMessage, many, t))
		}
		seen[strings.ToLower(t)] = true
	}
	return nil
}

// each is a copy of the list with fn done to every item, never nil.
func each[T any](list []T, fn func(T) T) []T {
	out := make([]T, 0, len(list))
	for _, x := range list {
		out = append(out, fn(x))
	}
	return out
}

func names[T any](list []T, of func(T) string) []string {
	out := make([]string, 0, len(list))
	for _, x := range list {
		out = append(out, of(x))
	}
	return out
}

func tidyProjects(in []Project) ([]Project, error) {
	out := each(in, func(p Project) Project {
		p.Title, p.Area, p.ClassLabel = strings.TrimSpace(p.Title), strings.TrimSpace(p.Area), strings.TrimSpace(p.ClassLabel)
		return p
	})
	for _, p := range out {
		if utf8.RuneCountInString(p.Area) > areaMax || utf8.RuneCountInString(p.ClassLabel) > classMax {
			return nil, invalid(fmt.Sprintf("Keep a project’s subject to %d characters and its class to %d.", areaMax, classMax))
		}
	}
	return out, titles(names(out, func(p Project) string { return p.Title }), "project", "projects", titleMax, listMax)
}

func tidyResources(in []Resource) ([]Resource, error) {
	out := each(in, func(r Resource) Resource {
		r.Title, r.FileName = strings.TrimSpace(r.Title), strings.TrimSpace(r.FileName)
		return r
	})
	for _, r := range out {
		if r.Media == "" || r.FileName == "" || utf8.RuneCountInString(r.FileName) > fileNameMax {
			return nil, invalid("Choose the file of each resource, with a name of its own.")
		}
	}
	return out, titles(names(out, func(r Resource) string { return r.Title }), "resource", "resources", titleMax, resourcesMax)
}

func tidyFacilities(in []Facility) ([]Facility, error) {
	out := each(in, func(f Facility) Facility {
		f.Title = strings.TrimSpace(f.Title)
		return f
	})
	return out, titles(names(out, func(f Facility) string { return f.Title }), "facility", "facilities", facilityMax, listMax)
}

func tidyList(in []string, what string) ([]string, error) {
	out := []string{}
	for _, x := range in {
		x = strings.TrimSpace(x)
		if x == "" || slices.ContainsFunc(out, func(y string) bool { return strings.EqualFold(x, y) }) {
			continue
		}
		if utf8.RuneCountInString(x) > itemMax {
			return nil, invalid(fmt.Sprintf("Keep the name of each of your %s to %d characters.", what, itemMax))
		}
		out = append(out, x)
	}
	if len(out) > listMax {
		return nil, invalid(fmt.Sprintf(tooManyOfThem, listMax, what))
	}
	return out, nil
}

// missing is what Maple needs before it can review the prospectus.
func missing(c Content) []string {
	need := []string{}
	if c.Name == "" {
		need = append(need, missingName)
	}
	if utf8.RuneCountInString(c.About) < aboutMin {
		need = append(need, missingAbout)
	}
	return need
}

// bare is the content as it is stored: no links, sizes or kinds, and lists that are never nil.
func bare(c Content) Content {
	c.CoverURL = nil
	c.Projects = each(c.Projects, func(p Project) Project { p.PhotoURL = nil; return p })
	c.Facilities = each(c.Facilities, func(f Facility) Facility { f.PhotoURL = nil; return f })
	c.Resources = each(c.Resources, func(r Resource) Resource { r.URL, r.Type, r.Size = "", "", 0; return r })
	c.Sports, c.Clubs = each(c.Sports, strings.TrimSpace), each(c.Clubs, strings.TrimSpace)
	return c
}

// same is whether two prospectuses say and show the same.
func same(a, b Content) bool {
	plain := func(c Content) Content {
		c = bare(c)
		c.Resources = each(c.Resources, func(r Resource) Resource { r.UpdatedAt = time.Time{}; return r })
		return c
	}
	return reflect.DeepEqual(plain(a), plain(b))
}

// photos are every picture the content names.
func (c Content) photos() []string {
	out := []string{c.Cover}
	out = append(out, names(c.Projects, func(p Project) string { return p.Photo })...)
	out = append(out, names(c.Facilities, func(f Facility) string { return f.Photo })...)
	return slices.DeleteFunc(out, func(ref string) bool { return ref == "" })
}

func (c Content) files() []string {
	return names(c.Resources, func(r Resource) string { return r.Media })
}
