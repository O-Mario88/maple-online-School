package schoolprofile

import (
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

// Form is School Profile's form: what the school's leaders edit, as the page shows it. Curricula, the exam boards
// and the exams a centre runs are Maple's to change; a saved or published form keeps the listing's.
type Form struct {
	Name         string         `json:"name"`
	Type         string         `json:"type"`
	Ownership    string         `json:"ownership"`
	Established  string         `json:"established"`
	Registration string         `json:"registration"`
	Description  string         `json:"description"`
	Country      string         `json:"country"`
	District     string         `json:"district"`
	Town         string         `json:"town"`
	Address      string         `json:"address"`
	Map          *Pin           `json:"map"`
	Curricula    []string       `json:"curricula"`
	Levels       []string       `json:"levels"`
	Programs     []string       `json:"programs"`
	Facilities   []string       `json:"facilities"`
	Admissions   AdmissionsForm `json:"admissions"`
	External     bool           `json:"external"`
	Contact      Contact        `json:"contact"`
}

// Pin is where the school is on the map.
type Pin struct {
	Lat float64 `json:"lat"`
	Lng float64 `json:"lng"`
}

// AdmissionsForm holds the admissions dates as the page writes them ("20 Dec 2026") and the fees per term in UGX.
type AdmissionsForm struct {
	Opens        string   `json:"opens"`
	Deadline     string   `json:"deadline"`
	FeeMin       *int64   `json:"fee_min"`
	FeeMax       *int64   `json:"fee_max"`
	Requirements []string `json:"requirements"`
}

// Contact is what the listing shows families who want to reach the school.
type Contact struct {
	Phone   string `json:"phone"`
	Email   string `json:"email"`
	Website string `json:"website"`
}

const (
	descriptionMin = 50
	descriptionMax = 500
	firstYear      = 1900
	shortText      = 200
	listMax        = 24
	dayLayout      = "2 Jan 2006"
)

// The choices the page offers, as the approved design lists them.
var (
	schoolTypes  = []string{"Primary School", "Secondary School", "Primary & Secondary", "Tertiary Institution"}
	ownerships   = []string{"Private", "Government", "Government-aided", "Faith-based", "Community"}
	countries    = []string{"Uganda", "Kenya", "Tanzania", "Rwanda"}
	districts    = []string{"Wakiso", "Kampala", "Mukono", "Jinja", "Entebbe Municipality"}
	curricula    = []string{"UNEB", "Cambridge", "IB"}
	levels       = []string{"Primary", "O-Level", "A-Level"}
	programs     = []string{"STEM", "Sciences", "Arts", "Business", "ICT", "Agriculture", "Music", "Sports"}
	facilityList = []string{"Robotics lab", "Computer labs", "Science laboratories", "Library", "Boarding houses", "Sports field", "Music room", "Chapel"}
	fourDigits   = regexp.MustCompile(`^\d{4}$`)
)

// options are the page's choices, with any the school already has that the lists don't name.
func options(f Form) map[string][]string {
	with := func(list []string, have ...string) []string {
		out := slices.Clone(list)
		for _, h := range have {
			if h != "" && !slices.Contains(out, h) {
				out = append(out, h)
			}
		}
		return out
	}
	return map[string][]string{
		"types": with(schoolTypes, f.Type), "ownership": with(ownerships, f.Ownership),
		"countries": with(countries, f.Country), "districts": with(districts, f.District),
		"curricula": with(curricula, f.Curricula...), "levels": with(levels, f.Levels...),
		"programs": with(programs, f.Programs...), "facilities": with(facilityList, f.Facilities...),
	}
}

// basicProblems is what to fix in the basic information, as the page words it; empty when it can be published.
func basicProblems(f Form, thisYear int) []string {
	blank := func(s string) bool { return strings.TrimSpace(s) == "" }
	year, _ := strconv.Atoi(f.Established)
	desc := len([]rune(strings.TrimSpace(f.Description)))
	checks := []struct {
		bad  bool
		what string
	}{
		{blank(f.Name), "Enter the school’s name"},
		{blank(f.Type), "Choose the school type"},
		{blank(f.Ownership), "Choose the ownership"},
		{!fourDigits.MatchString(f.Established) || year < firstYear || year > thisYear, fmt.Sprintf("Enter a year between %d and %d", firstYear, thisYear)},
		{desc < descriptionMin, fmt.Sprintf("Write at least %d characters about your school", descriptionMin)},
		{len([]rune(f.Description)) > descriptionMax, fmt.Sprintf("Keep the description to %d characters", descriptionMax)},
		{blank(f.Country), "Choose the country"},
		{blank(f.District), "Choose the district"},
		{blank(f.Town), "Enter the town or city"},
		{blank(f.Address), "Enter the physical address"},
	}
	out := []string{}
	for _, c := range checks {
		if c.bad {
			out = append(out, c.what)
		}
	}
	return out
}

// tidy trims the form, drops empty and repeated list entries, and refuses a form too long to keep.
func tidy(f Form) (Form, error) {
	for _, s := range []*string{&f.Name, &f.Type, &f.Ownership, &f.Established, &f.Registration, &f.Description,
		&f.Country, &f.District, &f.Town, &f.Address, &f.Admissions.Opens, &f.Admissions.Deadline,
		&f.Contact.Phone, &f.Contact.Email, &f.Contact.Website} {
		*s = strings.TrimSpace(*s)
	}
	if len([]rune(f.Description)) > descriptionMax+100 {
		return f, invalid(fmt.Sprintf("Keep the description to %d characters.", descriptionMax))
	}
	for _, s := range []string{f.Name, f.Type, f.Ownership, f.Registration, f.Country, f.District, f.Town, f.Address,
		f.Contact.Phone, f.Contact.Email, f.Contact.Website} {
		if len([]rune(s)) > shortText {
			return f, invalid(fmt.Sprintf("Keep each field to %d characters.", shortText))
		}
	}
	var err error
	for _, l := range []*[]string{&f.Levels, &f.Programs, &f.Facilities, &f.Admissions.Requirements} {
		if *l, err = cleanList(*l); err != nil {
			return f, err
		}
	}
	if f.Map != nil && (f.Map.Lat < -90 || f.Map.Lat > 90 || f.Map.Lng < -180 || f.Map.Lng > 180) {
		return f, invalid("The map pin isn't a place on Earth.")
	}
	for _, fee := range []*int64{f.Admissions.FeeMin, f.Admissions.FeeMax} {
		if fee != nil && *fee < 0 {
			return f, invalid("Fees can't be below zero.")
		}
	}
	return f, nil
}

func cleanList(in []string) ([]string, error) {
	out := []string{}
	for _, s := range in {
		s = strings.TrimSpace(s)
		if s != "" && !slices.Contains(out, s) {
			if len([]rune(s)) > shortText {
				return nil, invalid(fmt.Sprintf("Keep each item to %d characters.", shortText))
			}
			out = append(out, s)
		}
	}
	if len(out) > listMax {
		return nil, invalid(fmt.Sprintf("Choose at most %d of each.", listMax))
	}
	return out, nil
}

// listing is a form checked for publishing, with its year and dates read.
type listing struct {
	Form
	year            int
	opens, deadline *time.Time
	feeMin, feeMax  *int64
}

// readyToPublish checks the form as Publish Updates does, returning everything still to do in one sentence each.
func readyToPublish(f Form, policyAccepted, performanceVerified bool, today time.Time) (listing, []string) {
	l := listing{Form: f, feeMin: f.Admissions.FeeMin, feeMax: f.Admissions.FeeMax}
	reasons := []string{}
	if len(basicProblems(f, today.Year())) > 0 {
		reasons = append(reasons, "Fix the highlighted fields in Basic Information.")
	}
	l.year, _ = strconv.Atoi(f.Established)
	day := func(s string) (*time.Time, bool) {
		if s == "" {
			return nil, true
		}
		d, err := time.Parse(dayLayout, s)
		return &d, err == nil
	}
	var ok1, ok2 bool
	l.opens, ok1 = day(f.Admissions.Opens)
	l.deadline, ok2 = day(f.Admissions.Deadline)
	switch {
	case !ok1 || !ok2:
		reasons = append(reasons, "Write the admissions dates like 20 Dec 2026.")
	case l.opens != nil && l.deadline != nil && l.deadline.Before(*l.opens):
		reasons = append(reasons, "The admissions deadline comes before applications open.")
	}
	if l.feeMin != nil && l.feeMax != nil && *l.feeMax < *l.feeMin {
		reasons = append(reasons, "The highest fee is below the lowest.")
	}
	if !policyAccepted {
		reasons = append(reasons, "Accept the School Network policies.")
	}
	if !performanceVerified {
		reasons = append(reasons, "Maple must verify your published results before they appear.")
	}
	return l, reasons
}
