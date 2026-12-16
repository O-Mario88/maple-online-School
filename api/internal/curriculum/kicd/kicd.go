// Package kicd reads Kenya's KICD strands and sub-strands from the files Maple ships and writes them into the
// curriculum tables (docs/kenya-kicd-subjects.md). Each file is one grade and subject, read from KICD's own
// curriculum design: a strand becomes a topic of the grade's Kenya CBE version and a sub-strand its subtopic, with
// the suggested lessons the design gives. KICD gives no term or semester split, so a strand has no term. Only
// subjects read whole are shipped; a file is checked in full before anything is written, and an import never deletes.
package kicd

import (
	"bytes"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"path"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"

	"gopkg.in/yaml.v3"
)

// Data holds the strand files Maple ships: data/<set>/g<grade>/<subject>.yaml.
//
//go:embed data
var Data embed.FS

// Limits a file is checked against; the column limits are in migrations 00072 and 00296.
const (
	maxName    = 255
	maxStrand  = 100
	maxLessons = 400
	maxTitle   = 300
	maxNote    = 300
)

var (
	codePattern    = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}$`)
	subjectPattern = regexp.MustCompile(`^KE_[A-Z0-9_]+$`)
	gradePattern   = regexp.MustCompile(`^Grade ([0-9]{1,2})$`)
)

// File is one grade and subject's strands, as KICD's curriculum design gives them.
type File struct {
	Level   string   `yaml:"level"`   // Kenya CBE education level, e.g. Upper Primary
	Class   string   `yaml:"class"`   // e.g. Grade 4
	Subject string   `yaml:"subject"` // Maple's code for the Kenyan subject, e.g. KE_MATH
	Design  Design   `yaml:"design"`
	Total   int      `yaml:"total"` // the design's own yearly total of suggested lessons, when it states one
	Strands []Strand `yaml:"strands"`
}

// Design is the KICD curriculum design the file was read from.
type Design struct {
	Code  string `yaml:"code"`
	Title string `yaml:"title"`
	URL   string `yaml:"url"`
}

// Strand is one of the design's strands, numbered as the design numbers it (1.0 is strand 1).
type Strand struct {
	Number     int         `yaml:"number"`
	Name       string      `yaml:"name"`
	SubStrands []SubStrand `yaml:"sub_strands"`
}

// SubStrand is one of a strand's sub-strands (1.2 is strand 1's sub-strand 2), with its suggested lessons if the
// design gives them.
type SubStrand struct {
	Number  int    `yaml:"number"`
	Name    string `yaml:"name"`
	Lessons int    `yaml:"lessons"`
}

// Note is what the design's source record says about it.
func (d Design) Note() string {
	return "KICD's design: " + d.URL + ". Strands read by machine on 16 Dec 2026; check them against the design."
}

func (f File) prefix() string {
	grade := strings.TrimPrefix(f.Class, "Grade ")
	return strings.ToLower(strings.ReplaceAll(f.Subject, "_", "-")) + "-g" + grade
}

// TopicCode is the strand's topic code on its version, e.g. ke-math-g4-1.
func (f File) TopicCode(s Strand) string { return f.prefix() + "-" + strconv.Itoa(s.Number) }

// SubStrandCode is the sub-strand's subtopic code, e.g. ke-math-g4-1-2.
func (f File) SubStrandCode(s Strand, x SubStrand) string {
	return f.TopicCode(s) + "-" + strconv.Itoa(x.Number)
}

// Periods is the strand's suggested lessons, or 0 when the design doesn't give every sub-strand's.
func (s Strand) Periods() int {
	total := 0
	for _, x := range s.SubStrands {
		if x.Lessons == 0 {
			return 0
		}
		total += x.Lessons
	}
	return total
}

// Parse reads a file, refusing fields it does not know.
func Parse(data []byte) (File, error) {
	var f File
	dec := yaml.NewDecoder(bytes.NewReader(data))
	dec.KnownFields(true)
	if err := dec.Decode(&f); err != nil {
		return File{}, fmt.Errorf("read strands: %w", err)
	}
	return f, nil
}

// Validate checks everything that can be checked without the database.
func (f File) Validate() error {
	var errs []error
	add := func(format string, args ...any) { errs = append(errs, fmt.Errorf(format, args...)) }
	for _, field := range []struct{ name, value string }{{"level", f.Level}, {"class", f.Class}} {
		if strings.TrimSpace(field.value) == "" {
			add("%s is required", field.name)
		}
	}
	if f.Class != "" && !gradePattern.MatchString(f.Class) {
		add("class %q is not a grade such as Grade 4", f.Class)
	}
	if !subjectPattern.MatchString(f.Subject) {
		add("subject %q is not one of Kenya's own subject codes (KE_…)", f.Subject)
	}
	errs = append(errs, f.Design.validate()...)
	if len(f.Strands) == 0 {
		add("no strands")
	}
	lessons := 0
	for i, s := range f.Strands {
		if s.Number != i+1 {
			add("strand %d: strands must be numbered 1 to %d as the design numbers them", s.Number, len(f.Strands))
		}
		errs = append(errs, s.validate()...)
		for _, x := range s.SubStrands {
			lessons += x.Lessons
		}
	}
	if f.Total != 0 {
		complete := true
		for _, s := range f.Strands {
			complete = complete && s.Periods() > 0
		}
		if !complete || lessons != f.Total {
			add("the design's total is %d, but the suggested lessons add up to %d with every count read: %v",
				f.Total, lessons, complete)
		}
	}
	return errors.Join(errs...)
}

func (d Design) validate() []error {
	var errs []error
	if !codePattern.MatchString(d.Code) {
		errs = append(errs, fmt.Errorf("design code %q must be lower-case letters, digits and hyphens", d.Code))
	}
	if n := utf8.RuneCountInString(d.Title); n == 0 || n > maxTitle {
		errs = append(errs, fmt.Errorf("design title must be 1 to %d characters", maxTitle))
	}
	if !strings.HasPrefix(d.URL, "https://") {
		errs = append(errs, fmt.Errorf("design url %q must be an https address", d.URL))
	}
	if utf8.RuneCountInString(d.Note()) > maxNote {
		errs = append(errs, fmt.Errorf("design url is too long for its note"))
	}
	return errs
}

func (s Strand) validate() []error {
	var errs []error
	add := func(format string, args ...any) {
		errs = append(errs, fmt.Errorf("strand %d: "+format, append([]any{s.Number}, args...)...))
	}
	if n := utf8.RuneCountInString(strings.TrimSpace(s.Name)); n == 0 || n > maxStrand {
		add("name is empty or longer than %d characters", maxStrand)
	}
	if len(s.SubStrands) == 0 {
		add("no sub-strands")
	}
	for i, x := range s.SubStrands {
		if x.Number != i+1 {
			add("sub-strands must be numbered 1 to %d as the design numbers them", len(s.SubStrands))
		}
		if n := utf8.RuneCountInString(strings.TrimSpace(x.Name)); n == 0 || n > maxName {
			add("sub-strand %d: name must be 1 to %d characters", x.Number, maxName)
		}
		if x.Lessons < 0 || x.Lessons > maxLessons {
			add("sub-strand %d: lessons must be between 1 and %d", x.Number, maxLessons)
		}
	}
	return errs
}

// Files lists a set's files (data/<set>/…/*.yaml) in a stable order.
func Files(set string) ([]string, error) {
	root := path.Join("data", set)
	var names []string
	err := fs.WalkDir(Data, root, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if !d.IsDir() && strings.HasSuffix(p, ".yaml") {
			names = append(names, p)
		}
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("list strand set %q: %w", set, err)
	}
	sort.Strings(names)
	return names, nil
}

// Load reads and checks one shipped file.
func Load(name string) (File, error) {
	data, err := Data.ReadFile(name)
	if err != nil {
		return File{}, fmt.Errorf("open %s: %w", name, err)
	}
	f, err := Parse(data)
	if err != nil {
		return File{}, fmt.Errorf("%s: %w", name, err)
	}
	if err := f.Validate(); err != nil {
		return File{}, fmt.Errorf("%s: %w", name, err)
	}
	return f, nil
}
