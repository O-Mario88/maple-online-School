package rosterimport

import (
	"archive/zip"
	"bytes"
	"slices"
	"testing"
	"time"
)

func TestReadSheetReadsACSVWithItsHeaderAndSkipsBlankLines(t *testing.T) {
	csv := "First Name,Last Name,Class\r\nDaniel,Okello,P4A\r\n\r\n,,\r\nMary,Atim,P4A\r\n"
	s, err := ReadSheet("Primary 4 Students.csv", []byte(csv))
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(s.Columns, []string{"First Name", "Last Name", "Class"}) {
		t.Errorf("columns: %q", s.Columns)
	}
	if len(s.Rows) != 2 || s.Rows[1][0] != "Mary" {
		t.Errorf("rows: %q", s.Rows)
	}
}

func TestReadSheetReadsASemicolonCSVAndAByteOrderMark(t *testing.T) {
	s, err := ReadSheet("list.csv", []byte("\xef\xbb\xbfFirst Name;Last Name\nGrace;Akol\n"))
	if err != nil {
		t.Fatal(err)
	}
	if s.Columns[0] != "First Name" || s.Rows[0][1] != "Akol" {
		t.Errorf("sheet: %q %q", s.Columns, s.Rows)
	}
}

func TestReadSheetRefusesAFileWithNoRows(t *testing.T) {
	if _, err := ReadSheet("empty.csv", []byte("First Name,Last Name\n")); err == nil {
		t.Error("a header alone was accepted")
	}
	if _, err := ReadSheet("notes.txt", []byte("hello")); err == nil {
		t.Error("a text file was accepted")
	}
}

// xlsx builds a one-sheet workbook the way Excel writes it: shared strings, an inline string and numbers.
func xlsx(t *testing.T) []byte {
	t.Helper()
	var buf bytes.Buffer
	z := zip.NewWriter(&buf)
	files := map[string]string{
		"xl/workbook.xml": `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
			`<sheets><sheet name="Learners" sheetId="1" r:id="rId1"/></sheets></workbook>`,
		"xl/_rels/workbook.xml.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
			`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/learners.xml"/></Relationships>`,
		"xl/sharedStrings.xml": `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
			`<si><t>First Name</t></si><si><t>Last Name</t></si><si><t>Date of Birth</t></si><si><r><t>Pet</t></r><r><t>er</t></r></si></sst>`,
		"xl/worksheets/learners.xml": `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>` +
			`<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>` +
			`<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" t="inlineStr"><is><t>Opio</t></is></c><c r="C2"><v>41896</v></c></row>` +
			`<row r="4"><c r="B4" t="inlineStr"><is><t>Akol</t></is></c></row>` +
			`</sheetData></worksheet>`,
	}
	for name, body := range files {
		f, err := z.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := f.Write([]byte(body)); err != nil {
			t.Fatal(err)
		}
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestReadSheetReadsTheFirstWorksheetOfAnXLSX(t *testing.T) {
	s, err := ReadSheet("Admissions.xlsx", xlsx(t))
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(s.Columns, []string{"First Name", "Last Name", "Date of Birth"}) {
		t.Errorf("columns: %q", s.Columns)
	}
	want := [][]string{{"Peter", "Opio", "41896"}, {"", "Akol", ""}}
	if len(s.Rows) != len(want) || !slices.Equal(s.Rows[0], want[0]) || !slices.Equal(s.Rows[1], want[1]) {
		t.Errorf("rows: %q", s.Rows)
	}
}

func TestDetectMappingMatchesTheUsualHeadings(t *testing.T) {
	got := DetectMapping([]string{"First Name", "Surname", "DOB", "Sex", "Class", "Parent Phone", "Email", "Adm No", "Notes"})
	want := []string{FieldFirst, FieldLast, FieldBirth, FieldGender, FieldClass, FieldPhone, FieldEmail, FieldAdmission, FieldSkip}
	if !slices.Equal(got, want) {
		t.Errorf("mapping: %q", got)
	}
	// A field is filled from one column: a second "email" column is skipped.
	if got := DetectMapping([]string{"Email", "Parent Email"}); !slices.Equal(got, []string{FieldEmail, FieldSkip}) {
		t.Errorf("two email columns: %q", got)
	}
}

func TestPersonFromARowCleansWhatTheSchoolTyped(t *testing.T) {
	mapping := []string{FieldFirst, FieldLast, FieldBirth, FieldGender, FieldClass, FieldPhone, FieldEmail}
	p := PersonFrom(mapping, []string{" Peter ", "Opio", "14/09/2014", "m", "P4C", "+256 700 112 233", " Peter.Opio@Gmail.com"}, nil)
	want := Person{First: "Peter", Last: "Opio", Birth: "2014-09-14", Gender: "Male", Class: "P4C", Phone: "+256 700 112 233", Email: "peter.opio@gmail.com"}
	if p != want {
		t.Errorf("person: %+v", p)
	}
	// Excel keeps dates as day numbers; 41896 is 14 September 2014.
	if p := PersonFrom([]string{FieldBirth}, []string{"41896"}, nil); p.Birth != "2014-09-14" {
		t.Errorf("an Excel date: %q", p.Birth)
	}
	// What the school fixed on Maple wins over the file.
	if p := PersonFrom(mapping, []string{"John", "Achieng", "", "", "", "", ""}, map[string]string{FieldEmail: "john@x.ug"}); p.Email != "john@x.ug" {
		t.Errorf("a fixed email: %q", p.Email)
	}
}

func TestStatusOfAPerson(t *testing.T) {
	today := time.Date(2026, time.December, 31, 0, 0, 0, 0, time.UTC)
	classes := ClassNames{own: map[string]bool{"blue": true}, levels: []string{"p4", "s1", "grade7", "g7"}}
	ready := Person{First: "Mary", Last: "Atim", Email: "mary.atim@gmail.com"}
	with := func(change func(*Person)) Person {
		p := ready
		change(&p)
		return p
	}
	for _, c := range []struct {
		name      string
		person    Person
		duplicate bool
		want      string
		fields    []string
	}{
		{"ready", ready, false, StatusReady, nil},
		{"no email", with(func(p *Person) { p.Email = "" }), false, StatusNoEmail, []string{FieldEmail}},
		{"a broken email", with(func(p *Person) { p.Email = "john@" }), false, StatusCheck, []string{FieldEmail}},
		{"already at the school", ready, true, StatusDuplicate, nil},
		{"no first name", with(func(p *Person) { p.First = "" }), false, StatusMissing, nil},
		{"a day that is no date", with(func(p *Person) { p.Birth = "31/02/2007" }), false, StatusCheck, []string{FieldBirth}},
		{"born tomorrow", with(func(p *Person) { p.Birth = "2027-01-01" }), false, StatusCheck, []string{FieldBirth}},
		{"a class there is none of", with(func(p *Person) { p.Class = "S9" }), false, StatusCheck, []string{FieldClass}},
		{"a class whose number only begins like one", with(func(p *Person) { p.Class = "S12" }), false, StatusCheck, []string{FieldClass}},
		{"a stream of a class", with(func(p *Person) { p.Class = "Primary 4 Blue" }), false, StatusReady, nil},
		{"a Kenyan grade", with(func(p *Person) { p.Class = "Grade 7" }), false, StatusReady, nil},
		{"the school's own name for a class", with(func(p *Person) { p.Class = "Blue" }), false, StatusReady, nil},
		{"everything wrong at once", with(func(p *Person) { p.Birth, p.Class, p.Email = "soon", "S9", "" }), false, StatusCheck, []string{FieldBirth, FieldClass, FieldEmail}},
	} {
		problems := c.person.Problems(AudienceStudents, classes, today)
		var fields []string
		for _, p := range problems {
			fields = append(fields, p.Field)
		}
		if got := c.person.Status(c.duplicate, problems); got != c.want || !slices.Equal(fields, c.fields) {
			t.Errorf("%s: %q %v, want %q %v", c.name, got, fields, c.want, c.fields)
		}
	}
}
