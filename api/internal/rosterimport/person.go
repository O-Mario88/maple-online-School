package rosterimport

// The fields a roster fills, by the names the Roster Manager shows them; which file column fills each (the mapping);
// the person a row describes, cleaned; and whether they are ready to import.

import (
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

// The fields, in the order the page offers them. A column mapped to FieldSkip is not read.
const (
	FieldFirst     = "First Name"
	FieldLast      = "Last Name"
	FieldBirth     = "Date of Birth"
	FieldGender    = "Gender"
	FieldClass     = "Class / Grade"
	FieldPhone     = "Parent Phone"
	FieldEmail     = "Parent Email"
	FieldAdmission = "Admission No."
	FieldSkip      = "Skip this column"
)

// Fields is every choice for a column, in order.
var Fields = []string{FieldFirst, FieldLast, FieldBirth, FieldGender, FieldClass, FieldPhone, FieldEmail, FieldAdmission, FieldSkip}

// A row's status, worked out each time it is read.
const (
	StatusReady     = "ready"
	StatusNoEmail   = "missing_email"
	StatusDuplicate = "duplicate"
	// StatusCheck is a row with something else wrong in it; Problems says what.
	StatusCheck = "check"
	// StatusMissing is a row without a first or last name: it can't be imported and isn't listed for review.
	StatusMissing = "missing"
)

// headings are the column names each field is recognised by, lower-cased with spaces and punctuation removed.
var headings = map[string][]string{
	FieldFirst:     {"firstname", "first", "givenname", "forename", "othernames"},
	FieldLast:      {"lastname", "last", "surname", "familyname"},
	FieldBirth:     {"dateofbirth", "dob", "birthdate", "birthday", "born"},
	FieldGender:    {"gender", "sex"},
	FieldClass:     {"classgrade", "class", "grade", "stream", "classname", "form"},
	FieldPhone:     {"parentphone", "phone", "guardianphone", "parentcontact", "telephone", "mobile", "phonenumber", "contact"},
	FieldEmail:     {"parentemail", "email", "guardianemail", "emailaddress", "parentemailaddress"},
	FieldAdmission: {"admissionno", "admissionnumber", "admno", "admissionnum", "studentid", "learnerid", "regno"},
}

var notLetters = regexp.MustCompile(`[^a-z0-9]+`)

func headingKey(h string) string { return notLetters.ReplaceAllString(strings.ToLower(h), "") }

// DetectMapping matches each column to a field by its heading; a field is filled from its first matching column.
func DetectMapping(columns []string) []string {
	out := make([]string, len(columns))
	used := map[string]bool{}
	for i, c := range columns {
		out[i] = FieldSkip
		key := headingKey(c)
		for _, f := range Fields[:len(Fields)-1] {
			if !used[f] && slices.Contains(headings[f], key) {
				out[i], used[f] = f, true
				break
			}
		}
	}
	return out
}

// ValidMapping is a mapping with a known field for every column and no field filled twice.
func ValidMapping(mapping []string, columns int) bool {
	if len(mapping) != columns {
		return false
	}
	seen := map[string]bool{}
	for _, f := range mapping {
		if !slices.Contains(Fields, f) || (f != FieldSkip && seen[f]) {
			return false
		}
		seen[f] = true
	}
	return true
}

// Person is what a row says about someone, cleaned.
type Person struct {
	First, Last, Birth, Gender, Class, Phone, Email, Admission string
}

// FullName is the person's first and last name.
func (p Person) FullName() string { return strings.TrimSpace(p.First + " " + p.Last) }

// PersonFrom reads a row through the mapping; fixes the school made on Maple (field to value) win over the file.
func PersonFrom(mapping, raw []string, fixes map[string]string) Person {
	values := map[string]string{}
	for i, f := range mapping {
		if f != FieldSkip && i < len(raw) {
			values[f] = raw[i]
		}
	}
	for f, v := range fixes {
		values[f] = v
	}
	return Person{
		First:     strings.TrimSpace(values[FieldFirst]),
		Last:      strings.TrimSpace(values[FieldLast]),
		Birth:     birthDate(values[FieldBirth]),
		Gender:    gender(values[FieldGender]),
		Class:     strings.TrimSpace(values[FieldClass]),
		Phone:     strings.TrimSpace(values[FieldPhone]),
		Email:     strings.ToLower(strings.TrimSpace(values[FieldEmail])),
		Admission: strings.TrimSpace(values[FieldAdmission]),
	}
}

var emailPattern = regexp.MustCompile(`^[^\s@]+@[^\s@]+\.[^\s@]+$`)

// ValidEmail is an address the page accepts (the same test as the page's own).
func ValidEmail(e string) bool { return emailPattern.MatchString(strings.TrimSpace(e)) }

// Problem is one field of a row that has to be corrected before the row is imported, and why.
type Problem struct {
	Field string `json:"field"`
	Why   string `json:"why"`
}

// earliestBirth is the first year anyone at a school could be born in; a date before it is a slip.
const earliestBirth = 1900

// Problems is everything wrong with the person's details, so a school can put a row right in one go. The birthday and
// class are a learner's; classes tells which class names there are.
func (p Person) Problems(audience string, classes ClassNames, today time.Time) []Problem {
	out := []Problem{}
	if audience == AudienceStudents {
		if born, ok := p.ISOBirthDate(); p.Birth != "" && !ok {
			out = append(out, Problem{FieldBirth, p.Birth + " is not a date. Write it like 2014-09-14."})
		} else if ok && (born.After(today) || born.Year() < earliestBirth) {
			out = append(out, Problem{FieldBirth, p.Birth + " can't be a birthday."})
		}
		if p.Class != "" && !classes.has(p.Class) {
			out = append(out, Problem{FieldClass, "There is no class called " + p.Class + "."})
		}
	}
	switch {
	case p.Email == "":
		out = append(out, Problem{FieldEmail, "Needs a parent email before it can be imported."})
	case !ValidEmail(p.Email):
		out = append(out, Problem{FieldEmail, p.Email + " is not an email address."})
	}
	if audience != AudienceStudents && len(out) > 0 && p.Email == "" {
		out[0].Why = "Needs an email before it can be imported."
	}
	return out
}

// Status is whether the person is ready to import: a name first, then not already at the school, then nothing wrong.
func (p Person) Status(duplicate bool, problems []Problem) string {
	switch {
	case p.First == "" || p.Last == "":
		return StatusMissing
	case duplicate:
		return StatusDuplicate
	case len(problems) == 0:
		return StatusReady
	case len(problems) == 1 && p.Email == "":
		return StatusNoEmail
	default:
		return StatusCheck
	}
}

const (
	isoDate = "2006-01-02"
	// Excel counts days from 30 December 1899; day numbers between these are dates a learner could be born on.
	excelFirstDay = 20000
	excelLastDay  = 80000
)

var excelEpoch = time.Date(1899, time.December, 30, 0, 0, 0, 0, time.UTC)

// birthDate reads the dates schools write (2014-09-14, 14/09/2014, 14-09-2014, 14 Sep 2014 or an Excel day
// number) as YYYY-MM-DD; anything else is kept as typed, and isn't stored as a birthday.
func birthDate(v string) string {
	v = strings.TrimSpace(v)
	if v == "" {
		return ""
	}
	if n, err := strconv.ParseFloat(v, 64); err == nil && n >= excelFirstDay && n <= excelLastDay {
		return excelEpoch.AddDate(0, 0, int(n)).Format(isoDate)
	}
	for _, layout := range []string{isoDate, "2/1/2006", "02/01/2006", "2-1-2006", "02-01-2006", "2 Jan 2006", "2 January 2006", "2006/01/02"} {
		if t, err := time.Parse(layout, v); err == nil {
			return t.Format(isoDate)
		}
	}
	return v
}

// ISOBirthDate is the birthday as a date, when it is one.
func (p Person) ISOBirthDate() (time.Time, bool) {
	t, err := time.Parse(isoDate, p.Birth)
	return t, err == nil
}

func gender(v string) string {
	switch strings.ToLower(strings.TrimSpace(v)) {
	case "m", "male", "boy":
		return "Male"
	case "f", "female", "girl":
		return "Female"
	default:
		return strings.TrimSpace(v)
	}
}
