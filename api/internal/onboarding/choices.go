package onboarding

import (
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"unicode/utf8"
)

const (
	maxName  = 255
	maxMotto = 120
	maxText  = 200
	// The colours a new school starts with, as the wizard shows them.
	defaultPrimary   = "#223A58"
	defaultSecondary = "#D97706"
)

// schoolType is a type step one offers and the level Maple records for it; level "" is a type Maple can't take.
type schoolType struct{ name, level, refusal string }

var schoolTypes = []schoolType{
	{name: "Primary School", level: "primary"},
	{name: "Secondary School", level: "secondary"},
	{name: "Primary & Secondary", level: "both"},
	{name: "Nursery School", refusal: "Maple teaches from Primary 4 up, so it can't take a nursery school yet."},
}

// country is a country step one offers; code "" is one Maple isn't open in yet.
type country struct{ name, code string }

var countries = []country{
	{"Uganda", "UG"}, {"Kenya", "KE"}, {"Tanzania", ""}, {"Rwanda", "RW"}, {"Nigeria", ""}, {"Ghana", ""},
}

// curricula are the templates step two offers. Maple has built Uganda's; the rest it sets up with the school. Uganda's
// goes by its own name: UNEB is the body that examines it, not the curriculum. Its key stays "uneb", as stored.
var curricula = []Curriculum{
	{Key: "uneb", Name: "Uganda CBC", Body: "Uganda competency-based curriculum\n(Primary & Secondary)", Ready: true},
	{Key: "kcse", Name: "KCSE", Body: "Kenya National Curriculum\n(Primary & Secondary)"},
	{Key: "waec", Name: "WAEC", Body: "West African Examinations Council\n(Primary & Secondary)"},
	{Key: "igcse", Name: "IGCSE", Body: "Cambridge International\n(Primary & Secondary)"},
	{Key: "ib", Name: "IB", Body: "International Baccalaureate\n(Primary & Secondary)"},
	{Key: "custom", Name: "Custom", Body: "Create your own\ncurriculum structure"},
}

var colour = regexp.MustCompile(`^#[0-9A-Fa-f]{6}$`)

func typeNames() []string {
	out := make([]string, len(schoolTypes))
	for i, t := range schoolTypes {
		out[i] = t.name
	}
	return out
}

func countryNames() []string {
	out := make([]string, len(countries))
	for i, c := range countries {
		out[i] = c.name
	}
	return out
}

func countryName(code string) string {
	for _, c := range countries {
		if c.code != "" && c.code == code {
			return c.name
		}
	}
	return code
}

func typeOfLevel(level string) string {
	for _, t := range schoolTypes {
		if t.level != "" && t.level == level {
			return t.name
		}
	}
	return ""
}

func curriculumNamed(key string) (Curriculum, bool) {
	for _, c := range curricula {
		if c.Key == key {
			return c, true
		}
	}
	return Curriculum{}, false
}

// profileForm is step one as the page sends it. School is the school being edited; 0 creates one.
type profileForm struct {
	School    int64   `json:"school"`
	Name      string  `json:"name"`
	Type      string  `json:"type"`
	Country   string  `json:"country"`
	City      string  `json:"city"`
	Address   string  `json:"address"`
	Motto     string  `json:"motto"`
	Website   string  `json:"website"`
	Primary   string  `json:"primary"`
	Secondary string  `json:"secondary"`
	Logo      *string `json:"logo"`
	Banner    *string `json:"banner"`
	// ExamCentreNumber is the board's number for the school as an examination centre; nil leaves it as it is.
	ExamCentreNumber *string `json:"exam_centre_number"`
}

// checked is a step one Maple can take: the form tidied, with the level and country code it records.
type checked struct {
	profileForm
	level, code string
}

// check tidies step one and refuses what Maple can't take, as the page words it.
func check(f profileForm) (checked, error) {
	for _, s := range []*string{&f.Name, &f.Type, &f.Country, &f.City, &f.Address, &f.Motto, &f.Website, &f.Primary, &f.Secondary} {
		*s = strings.TrimSpace(*s)
	}
	c := checked{profileForm: f}
	switch {
	case f.Name == "":
		return c, invalid("Enter the school’s name.")
	case utf8.RuneCountInString(f.Name) > maxName:
		return c, invalid(fmt.Sprintf("Keep the school’s name to %d characters.", maxName))
	case f.City == "":
		return c, invalid("Enter the city or town.")
	case f.Address == "":
		return c, invalid("Enter the school’s address.")
	case utf8.RuneCountInString(f.City) > maxText || utf8.RuneCountInString(f.Address) > maxText:
		return c, invalid(fmt.Sprintf("Keep the city and address to %d characters each.", maxText))
	case utf8.RuneCountInString(f.Motto) > maxMotto:
		return c, invalid(fmt.Sprintf("Keep the motto to %d characters.", maxMotto))
	case !colour.MatchString(f.Primary) || !colour.MatchString(f.Secondary):
		return c, invalid("Choose each colour as # and six hex digits, like #223A58.")
	case f.Website != "" && !website(f.Website):
		return c, invalid("Enter the website in full, like https://www.yourschool.ac.ug.")
	}
	var err error
	if f.ExamCentreNumber != nil {
		number, err := tidyNumber(*f.ExamCentreNumber)
		if err != nil {
			return c, err
		}
		c.ExamCentreNumber = &number
	}
	if c.level, err = levelOf(f.Type); err != nil {
		return c, err
	}
	c.code, err = codeOf(f.Country)
	return c, err
}

func levelOf(name string) (string, error) {
	for _, t := range schoolTypes {
		if t.name != name {
			continue
		}
		if t.level == "" {
			return "", invalid(t.refusal)
		}
		return t.level, nil
	}
	return "", invalid("Choose the school type.")
}

func codeOf(name string) (string, error) {
	for _, c := range countries {
		if c.name != name {
			continue
		}
		if c.code == "" {
			return "", invalid(fmt.Sprintf("Maple isn’t open to schools in %s yet.", name))
		}
		return c.code, nil
	}
	return "", invalid("Choose the country.")
}

func website(s string) bool {
	u, err := url.Parse(s)
	return err == nil && (u.Scheme == "https" || u.Scheme == "http") && strings.Contains(u.Host, ".") && len(s) <= maxText
}

// Place is the level, country code and curriculum track Maple records for a school type and country step one
// offers, or why Maple can't take the school. The design seed uses it so the sample school is one the wizard takes.
func Place(schoolType, country string) (level, code, track string, err error) {
	if level, err = levelOf(schoolType); err != nil {
		return "", "", "", err
	}
	if code, err = codeOf(country); err != nil {
		return "", "", "", err
	}
	return level, code, tracks[code], nil
}
