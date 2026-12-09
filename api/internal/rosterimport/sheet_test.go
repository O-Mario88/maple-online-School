package rosterimport

import (
	"archive/zip"
	"bytes"
	"slices"
	"testing"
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
	ready := Person{First: "Mary", Last: "Atim", Email: "mary.atim@gmail.com"}
	if got := ready.Status(false); got != StatusReady {
		t.Errorf("ready: %q", got)
	}
	if got := (Person{First: "John", Last: "Achieng"}).Status(false); got != StatusNoEmail {
		t.Errorf("no email: %q", got)
	}
	if got := (Person{First: "John", Last: "Achieng", Email: "john@"}).Status(false); got != StatusNoEmail {
		t.Errorf("a broken email: %q", got)
	}
	if got := ready.Status(true); got != StatusDuplicate {
		t.Errorf("duplicate: %q", got)
	}
	if got := (Person{Last: "Akol", Email: "a@b.ug"}).Status(false); got != StatusMissing {
		t.Errorf("no first name: %q", got)
	}
}
