package teachapply

import (
	"strings"
	"testing"
	"time"
)

var today = time.Date(2026, 12, 5, 0, 0, 0, 0, time.UTC)

// complete is an application with every required answer, as a teacher would send it.
func complete() Answers {
	return Answers{
		DialCode: "+256", Phone: "772 345 678", Country: "UG", City: "Kampala", BirthDate: "1990-04-12", Gender: "male",
		Bio:      "Passionate mathematics teacher with 6 years of classroom experience.",
		Subjects: []string{"Mathematics", "Physics"}, Curricula: []string{"uneb"}, Levels: []string{"lower_secondary", "a_level"},
		Modes: []string{"live", "recorded"}, Languages: []string{"english"}, Experience: "6_10", Occupation: "classroom_teacher",
		Education: []Education{{Level: "bachelors", Title: "B.Ed. in Mathematics", Institution: "Makerere University", Year: 2018}},
		Work:      []Work{{Institution: "Greenhill High School", Role: "Mathematics Teacher", From: 2018}},
	}
}

func TestADraftMayBeIncompleteButNotWrong(t *testing.T) {
	if p := (Answers{}).Problem(today); p != "" {
		t.Errorf("an empty draft is fine: %q", p)
	}
	if p := (Answers{City: "Gulu", Subjects: []string{"Biology"}}).Problem(today); p != "" {
		t.Errorf("a partly filled draft is fine: %q", p)
	}
	wrong := map[string]Answers{
		"a gender that isn't offered":        {Gender: "other"},
		"a curriculum that isn't one":        {Curricula: []string{"uneb", "made_up"}},
		"a level that isn't one":             {Levels: []string{"university"}},
		"a mode that isn't one":              {Modes: []string{"webinars"}},
		"a language that isn't one":          {Languages: []string{"french"}},
		"an unknown experience bracket":      {Experience: "lots"},
		"an unknown occupation":              {Occupation: "astronaut"},
		"a country that isn't a code":        {Country: "Uganda"},
		"a dial code without a plus":         {DialCode: "256"},
		"a phone number with letters":        {Phone: "07ab 123"},
		"a birth date that isn't one":        {BirthDate: "12/04/1990"},
		"a bio over 300 characters":          {Bio: strings.Repeat("a", 301)},
		"too many subjects":                  {Subjects: strings.Fields(strings.Repeat("Maths ", 13))},
		"an education level that isn't one":  {Education: []Education{{Level: "honours"}}},
		"a year in the future":               {Education: []Education{{Year: 2030}}},
		"experience ending before it starts": {Work: []Work{{From: 2020, To: 2018}}},
		"too many qualifications":            {Education: make([]Education, maxRows+1)},
	}
	for name, a := range wrong {
		if a.Problem(today) == "" {
			t.Errorf("%s: want a problem", name)
		}
	}
}

func TestOnlyACompleteApplicationIsReady(t *testing.T) {
	docs := map[string]int{"government_id": 1, "academic": 1}
	if missing := complete().Missing(docs, true, today); len(missing) != 0 {
		t.Fatalf("a complete application is ready: %v", missing)
	}
	cases := map[string]struct {
		edit  func(a *Answers)
		docs  map[string]int
		photo bool
		want  string
	}{
		"no phone":                    {func(a *Answers) { a.Phone = "" }, docs, true, "your phone number"},
		"a number with no code":       {func(a *Answers) { a.DialCode = "" }, docs, true, "your phone number's dialling code"},
		"no subjects":                 {func(a *Answers) { a.Subjects = nil }, docs, true, "subjects"},
		"no teaching mode":            {func(a *Answers) { a.Modes = nil }, docs, true, "how you'll teach"},
		"other language unnamed":      {func(a *Answers) { a.Languages = []string{"other"} }, docs, true, "other language"},
		"no qualification":            {func(a *Answers) { a.Education = nil }, docs, true, "qualification"},
		"a half-filled qualification": {func(a *Answers) { a.Education[0].Institution = "" }, docs, true, "qualification"},
		"no teaching experience":      {func(a *Answers) { a.Work = nil }, docs, true, "teaching experience"},
		"under 18":                    {func(a *Answers) { a.BirthDate = "2010-01-01" }, docs, true, "18"},
		"no photo":                    {func(*Answers) {}, docs, false, "photo"},
		"no government ID":            {func(*Answers) {}, map[string]int{"academic": 1}, true, "government ID"},
		"no academic certificate":     {func(*Answers) {}, map[string]int{"government_id": 1}, true, "academic certificate"},
	}
	for name, c := range cases {
		a := complete()
		a.Education = append([]Education(nil), a.Education...)
		c.edit(&a)
		missing := a.Missing(c.docs, c.photo, today)
		if !strings.Contains(strings.Join(missing, "; "), c.want) {
			t.Errorf("%s: want %q among %v", name, c.want, missing)
		}
	}
}

func TestAnswersAreTidiedBeforeTheyAreKept(t *testing.T) {
	a := Answers{City: "  Kampala ", Phone: "772-345 678", Subjects: []string{" Physics", "Physics", "", "Maths"}, Languages: []string{"english", "english"}}
	got := a.Tidy()
	if got.City != "Kampala" || got.Phone != "772345678" {
		t.Errorf("trimmed and digits only: %+v", got)
	}
	if strings.Join(got.Subjects, ",") != "Physics,Maths" || len(got.Languages) != 1 {
		t.Errorf("blank and repeated choices dropped, order kept: %v %v", got.Subjects, got.Languages)
	}
	if a.City != "  Kampala " {
		t.Errorf("the original is left as it was")
	}
}
