package kicd

import (
	"strings"
	"testing"
)

// Every shipped file is a whole subject read from KICD's design: its strands and sub-strands are numbered 1 to n,
// and where the design states a yearly total, the suggested lessons add up to it.
func TestShippedFilesLoadWhole(t *testing.T) {
	names, err := Files("ke-cbe")
	if err != nil {
		t.Fatal(err)
	}
	if len(names) != 104 {
		t.Fatalf("%d files, want the 104 subjects read whole", len(names))
	}
	for _, name := range names {
		f, err := Load(name)
		if err != nil {
			t.Errorf("%v", err)
			continue
		}
		if !strings.HasPrefix(f.Subject, "KE_") {
			t.Errorf("%s: subject %q is not one of Kenya's own", name, f.Subject)
		}
	}
}

func TestCodesNameTheGradeAndSubject(t *testing.T) {
	f := File{Class: "Grade 4", Subject: "KE_INT_SCI"}
	if got := f.TopicCode(Strand{Number: 2}); got != "ke-int-sci-g4-2" {
		t.Errorf("topic code %q", got)
	}
	if got := f.SubStrandCode(Strand{Number: 2}, SubStrand{Number: 11}); got != "ke-int-sci-g4-2-11" {
		t.Errorf("sub-strand code %q", got)
	}
}

func valid() File {
	return File{Level: "Upper Primary", Class: "Grade 4", Subject: "KE_MATH",
		Design: Design{Code: "kicd-g4-mathematics", Title: "KICD Grade 4 Mathematics Curriculum Design",
			URL: "https://drive.google.com/file/d/x/preview"},
		Total: 18,
		Strands: []Strand{
			{Number: 1, Name: "Numbers", SubStrands: []SubStrand{{Number: 1, Name: "Whole Numbers", Lessons: 10}}},
			{Number: 2, Name: "Measurement", SubStrands: []SubStrand{{Number: 1, Name: "Length", Lessons: 8}}},
		}}
}

func TestValidateRefusesWhatIsNotWhole(t *testing.T) {
	if err := valid().Validate(); err != nil {
		t.Fatalf("a whole file is refused: %v", err)
	}
	for _, c := range []struct {
		name string
		edit func(*File)
		want string
	}{
		{"a strand missing", func(f *File) { f.Strands[1].Number = 3 }, "numbered 1 to"},
		{"a sub-strand missing", func(f *File) { f.Strands[0].SubStrands[0].Number = 2 }, "numbered 1 to"},
		{"a strand with no sub-strands", func(f *File) { f.Strands[1].SubStrands = nil }, "no sub-strands"},
		{"lessons off the design's total", func(f *File) { f.Total = 20 }, "add up to 18"},
		{"a total with a count missing", func(f *File) { f.Strands[1].SubStrands[0].Lessons = 0 }, "add up to"},
		{"another country's subject", func(f *File) { f.Subject = "MATH" }, "Kenya's"},
		{"a design not on the web", func(f *File) { f.Design.URL = "file:///tmp/x.pdf" }, "https"},
		{"no class", func(f *File) { f.Class = "" }, "class is required"},
		{"a strand too long", func(f *File) { f.Strands[0].Name = strings.Repeat("x", 101) }, "longer than 100"},
		{"too many lessons", func(f *File) { f.Total = 0; f.Strands[0].SubStrands[0].Lessons = 401 }, "lessons"},
	} {
		f := valid()
		f.Strands = []Strand{
			{Number: 1, Name: "Numbers", SubStrands: []SubStrand{{Number: 1, Name: "Whole Numbers", Lessons: 10}}},
			{Number: 2, Name: "Measurement", SubStrands: []SubStrand{{Number: 1, Name: "Length", Lessons: 8}}},
		}
		c.edit(&f)
		err := f.Validate()
		if err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: got %v, want an error with %q", c.name, err, c.want)
		}
	}
}

func TestParseRefusesUnknownFields(t *testing.T) {
	if _, err := Parse([]byte("level: Upper Primary\nterm: 1\n")); err == nil {
		t.Error("a field KICD's designs don't give, such as a term, is refused")
	}
}
