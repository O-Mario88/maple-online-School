// Package teachapply keeps a teacher's application to teach on Maple: their answers, kept as a draft until
// they submit them, and the documents that prove who they are and what they have studied. Maple
// administrators approve an application (the account becomes a verified teacher) or decline it with a reason.
package teachapply

import (
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

// The limits on what an application holds.
const (
	maxBio      = 300
	maxText     = 120
	maxSubjects = 12
	maxRows     = 8
	firstYear   = 1950
	adultAge    = 18
)

// The choices each answer offers. The app shows their labels; the API keeps the keys.
var (
	genders     = []string{"male", "female", "unsaid"}
	curricula   = []string{"uneb", "kcse", "waec", "igcse", "ib", "common_core"}
	levels      = []string{"primary", "lower_secondary", "upper_secondary", "a_level", "adult"}
	modes       = []string{"live", "recorded", "tutoring"}
	languages   = []string{"english", "kiswahili", "luganda", "other"}
	experience  = []string{"under_1", "1_2", "3_5", "6_10", "over_10"}
	occupations = []string{"classroom_teacher", "private_tutor", "lecturer", "school_leader", "subject_expert", "other"}
	degrees     = []string{"certificate", "diploma", "bachelors", "postgraduate_diploma", "masters", "doctorate"}

	countryCode = regexp.MustCompile(`^[A-Z]{2}$`)
	dialCode    = regexp.MustCompile(`^\+[0-9]{1,4}$`)
	phoneDigits = regexp.MustCompile(`^[0-9]{6,14}$`)
	phoneMarks  = strings.NewReplacer(" ", "", "-", "", "(", "", ")", "", ".", "")
)

// Education is one qualification: its level, title, where it was studied and the year it was completed.
type Education struct {
	Level       string `json:"level"`
	Title       string `json:"title"`
	Institution string `json:"institution"`
	Year        int    `json:"year"`
}

// Certificate is a teaching certificate, licence or training, with the year it was awarded (0 if not given).
type Certificate struct {
	Name string `json:"name"`
	Year int    `json:"year"`
}

// Work is a place someone has taught; To is 0 while they still teach there.
type Work struct {
	Institution string `json:"institution"`
	Role        string `json:"role"`
	From        int    `json:"from"`
	To          int    `json:"to"`
}

// Answers is everything the application form asks. The name and email are the account's own.
type Answers struct {
	DialCode      string        `json:"dial_code"`
	Phone         string        `json:"phone"`
	Country       string        `json:"country"`
	City          string        `json:"city"`
	BirthDate     string        `json:"birth_date"`
	Gender        string        `json:"gender"`
	Bio           string        `json:"bio"`
	Subjects      []string      `json:"subjects"`
	Curricula     []string      `json:"curricula"`
	Levels        []string      `json:"levels"`
	Modes         []string      `json:"modes"`
	Languages     []string      `json:"languages"`
	OtherLanguage string        `json:"other_language"`
	Experience    string        `json:"experience"`
	Occupation    string        `json:"occupation"`
	Education     []Education   `json:"education"`
	Certificates  []Certificate `json:"certificates"`
	Work          []Work        `json:"work"`
}

// tidyList trims each choice and drops blank and repeated ones, keeping their order.
func tidyList(list []string) []string {
	out := []string{}
	for _, s := range list {
		s = strings.TrimSpace(s)
		if s != "" && !slices.Contains(out, s) {
			out = append(out, s)
		}
	}
	return out
}

// Tidy returns the answers trimmed, with the phone number as digits only and lists without blanks or
// repeats. The answers it was called on are left as they were.
func (a Answers) Tidy() Answers {
	t := a
	for _, s := range []*string{&t.DialCode, &t.Country, &t.City, &t.BirthDate, &t.Gender, &t.Bio, &t.OtherLanguage, &t.Experience, &t.Occupation} {
		*s = strings.TrimSpace(*s)
	}
	t.Phone = phoneMarks.Replace(strings.TrimSpace(a.Phone))
	t.Subjects, t.Curricula, t.Levels = tidyList(a.Subjects), tidyList(a.Curricula), tidyList(a.Levels)
	t.Modes, t.Languages = tidyList(a.Modes), tidyList(a.Languages)
	t.Education = make([]Education, len(a.Education))
	for i, e := range a.Education {
		t.Education[i] = Education{Level: strings.TrimSpace(e.Level), Title: strings.TrimSpace(e.Title), Institution: strings.TrimSpace(e.Institution), Year: e.Year}
	}
	t.Certificates = make([]Certificate, len(a.Certificates))
	for i, c := range a.Certificates {
		t.Certificates[i] = Certificate{Name: strings.TrimSpace(c.Name), Year: c.Year}
	}
	t.Work = make([]Work, len(a.Work))
	for i, w := range a.Work {
		t.Work[i] = Work{Institution: strings.TrimSpace(w.Institution), Role: strings.TrimSpace(w.Role), From: w.From, To: w.To}
	}
	return t
}

func oneOf(value string, choices []string) bool {
	return value == "" || slices.Contains(choices, value)
}

func allOf(values, choices []string) bool {
	for _, v := range values {
		if !slices.Contains(choices, v) {
			return false
		}
	}
	return true
}

func tooLong(s string, limit int) bool { return utf8.RuneCountInString(s) > limit }

// yearOK is a year from 1950 to this year, or 0 for "not given".
func yearOK(y int, today time.Time) bool { return y == 0 || (y >= firstYear && y <= today.Year()) }

// Problem is why the answers can't be kept even as a draft (a choice the form doesn't offer, a date that
// isn't one, too much text), or "" when they can. A draft may leave anything unanswered.
func (a Answers) Problem(today time.Time) string {
	choices := []struct {
		ok   bool
		what string
	}{
		{oneOf(a.Gender, genders), "gender"},
		{allOf(a.Curricula, curricula), "curricula"},
		{allOf(a.Levels, levels), "levels"},
		{allOf(a.Modes, modes), "teaching modes"},
		{allOf(a.Languages, languages), "languages"},
		{oneOf(a.Experience, experience), "years of experience"},
		{oneOf(a.Occupation, occupations), "occupation"},
	}
	for _, c := range choices {
		if !c.ok {
			return "Choose your " + c.what + " from the options given."
		}
	}
	switch {
	case a.Country != "" && !countryCode.MatchString(a.Country):
		return "Choose your country from the list."
	case a.DialCode != "" && !dialCode.MatchString(a.DialCode):
		return "Choose your country's dialling code."
	case a.Phone != "" && !phoneDigits.MatchString(phoneMarks.Replace(a.Phone)):
		return "Enter your phone number in digits, without the country code."
	case a.BirthDate != "" && !validDate(a.BirthDate):
		return "Enter your date of birth as a date."
	case tooLong(a.Bio, maxBio):
		return "Keep your short bio to 300 characters."
	case len(a.Subjects) > maxSubjects:
		return "Choose up to 12 subjects."
	case len(a.Education) > maxRows || len(a.Certificates) > maxRows || len(a.Work) > maxRows:
		return "Add up to 8 of each: qualifications, certificates and places you've taught."
	}
	for _, s := range append(append([]string{a.City, a.OtherLanguage}, a.Subjects...), a.texts()...) {
		if tooLong(s, maxText) {
			return "Keep each answer to 120 characters."
		}
	}
	return a.rowProblem(today)
}

func (a Answers) texts() []string {
	var out []string
	for _, e := range a.Education {
		out = append(out, e.Title, e.Institution)
	}
	for _, c := range a.Certificates {
		out = append(out, c.Name)
	}
	for _, w := range a.Work {
		out = append(out, w.Institution, w.Role)
	}
	return out
}

func (a Answers) rowProblem(today time.Time) string {
	for _, e := range a.Education {
		if !oneOf(e.Level, degrees) {
			return "Choose each qualification's level from the options given."
		}
		if !yearOK(e.Year, today) {
			return "A qualification's year must be between 1950 and this year."
		}
	}
	for _, c := range a.Certificates {
		if !yearOK(c.Year, today) {
			return "A certificate's year must be between 1950 and this year."
		}
	}
	for _, w := range a.Work {
		if !yearOK(w.From, today) || !yearOK(w.To, today) {
			return "Teaching experience years must be between 1950 and this year."
		}
		if w.To != 0 && w.From != 0 && w.To < w.From {
			return "Teaching experience can't end before it starts."
		}
	}
	return ""
}

func validDate(s string) bool {
	_, err := time.Parse(time.DateOnly, s)
	return err == nil
}

// ageOn is how old someone born on birth is on day.
func ageOn(birth, day time.Time) int {
	age := day.Year() - birth.Year()
	if day.YearDay() < birth.YearDay() {
		age--
	}
	return age
}

// Missing lists what still has to be answered or uploaded before the application can be submitted, in the
// form's order; it is empty when the application is ready. docs counts the documents of each kind.
func (a Answers) Missing(docs map[string]int, photo bool, today time.Time) []string {
	var out []string
	need := func(missing bool, what string) {
		if missing {
			out = append(out, what)
		}
	}
	need(a.Phone == "" || a.DialCode == "", "your phone number")
	need(a.Country == "", "your country of residence")
	need(a.City == "", "your city or town")
	birth, err := time.Parse(time.DateOnly, a.BirthDate)
	need(err != nil, "your date of birth")
	need(err == nil && ageOn(birth, today) < adultAge, "teachers on Maple must be 18 or older")
	need(a.Gender == "", "your gender")
	need(!photo, "a profile photo")
	need(a.Bio == "", "a short bio")
	need(len(a.Subjects) == 0, "the subjects you teach")
	need(len(a.Curricula) == 0, "the curricula you know")
	need(len(a.Levels) == 0, "the levels you teach")
	need(len(a.Modes) == 0, "how you'll teach")
	need(len(a.Languages) == 0, "the languages you teach in")
	need(slices.Contains(a.Languages, "other") && a.OtherLanguage == "", "the name of your other language")
	need(a.Experience == "", "your years of teaching experience")
	need(a.Occupation == "", "your current occupation")
	need(len(a.Education) == 0 || slices.ContainsFunc(a.Education, func(e Education) bool {
		return e.Level == "" || e.Title == "" || e.Institution == "" || e.Year == 0
	}), "each qualification's level, title, institution and year")
	need(slices.ContainsFunc(a.Certificates, func(c Certificate) bool { return c.Name == "" }), "each certificate's name")
	need(len(a.Work) == 0 || slices.ContainsFunc(a.Work, func(w Work) bool {
		return w.Institution == "" || w.Role == "" || w.From == 0
	}), "your teaching experience: where, your role and the year you started")
	need(docs["government_id"] == 0, "a copy of your government ID")
	need(docs["academic"] == 0, "an academic certificate")
	return out
}
