// Package syllabus reads a class and subject's syllabus from a file and writes it into the curriculum tables
// (docs/curriculum-primary.md §4; docs/curriculum-cbc.md phase 2b). A file gives each topic the way the Lower
// Secondary syllabuses do: term, periods, competency, learning outcomes tagged by kind, suggested activities, a sample
// assessment strategy and the framework elements it develops, with the source book and pages. Files are checked in
// full before anything is written, and an import never deletes.
package syllabus

import (
	"bytes"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"path"
	"regexp"
	"slices"
	"sort"
	"strings"
	"unicode/utf8"

	"gopkg.in/yaml.v3"
)

// Data holds the syllabus files Maple ships: data/<set>/<class>/<subject>.yaml.
//
//go:embed data
var Data embed.FS

// Limits a file is checked against; the column limits are in migration 00072.
const (
	maxName       = 255
	maxCompetency = 600
	maxOutcome    = 600
	maxLine       = 600
	maxPages      = 40
	maxStrand     = 100
	maxPeriods    = 400
	maxCode       = 50 // curriculum_topiccompetency.code
)

var (
	codePattern  = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}$`)
	pagesPattern = regexp.MustCompile(`^[0-9ivxlc]+([–,-] ?[0-9ivxlc]+)*$`)
	outcomeKinds = []string{"k", "u", "s", "v", "gs"}
)

// File is one class and subject's syllabus.
type File struct {
	Level    string    `yaml:"level"`   // education level, e.g. Primary
	Version  string    `yaml:"version"` // the level's curriculum version label
	Class    string    `yaml:"class"`   // class level name, e.g. P7
	Subject  string    `yaml:"subject"` // subject name as Maple offers it at the class
	Source   string    `yaml:"source"`  // the source document's code, unless a topic names its own
	Topics   []Topic   `yaml:"topics"`
	Projects []Project `yaml:"projects"` // the subject's Project Work for the year
}

// Criterion is one rubric criterion: what it assesses (a learning outcome's code, or none for a generic skill),
// what to look for, and what each of Maple's three formative levels looks like.
type Criterion struct {
	Name            string `yaml:"name"`
	Outcome         string `yaml:"outcome"`
	Evidence        string `yaml:"evidence"`
	FurtherPractice string `yaml:"further_practice"`
	Developing      string `yaml:"developing"`
	Demonstrating   string `yaml:"demonstrating"`
}

// Integration is a topic's Activity of Integration: a real-life situation the learner solves by bringing the
// topic's learning outcomes together, assessed against its rubric.
type Integration struct {
	Title        string      `yaml:"title"`
	Situation    string      `yaml:"situation"`
	Support      string      `yaml:"support"`
	Tasks        []string    `yaml:"tasks"`
	Output       string      `yaml:"output"`
	Materials    string      `yaml:"materials"`
	Minutes      int         `yaml:"minutes"`
	Evidence     []string    `yaml:"evidence"` // activity evidence kinds
	Outcomes     []string    `yaml:"outcomes"` // the topic's outcome codes it assesses
	Skills       []string    `yaml:"skills"`   // generic skill codes it assesses
	Issues       []string    `yaml:"issues"`   // cross-cutting issue codes it raises
	TeacherNotes string      `yaml:"teacher_notes"`
	Objective    string      `yaml:"objective"`
	Criteria     []Criterion `yaml:"criteria"`
}

// Milestone is one step of a project.
type Milestone struct {
	Title       string `yaml:"title"`
	Description string `yaml:"description"`
	Evidence    string `yaml:"evidence"` // milestone evidence kind
}

// Project is a piece of Project Work: an individual project across one or more topics of the subject.
type Project struct {
	Code         string      `yaml:"code"`
	Title        string      `yaml:"title"`
	Type         string      `yaml:"type"`
	Problem      string      `yaml:"problem"`
	Background   string      `yaml:"background"`
	Delivers     string      `yaml:"delivers"`
	Materials    string      `yaml:"materials"`
	Weeks        int         `yaml:"weeks"`
	Objectives   []string    `yaml:"objectives"`
	Safety       string      `yaml:"safety"`
	Reflection   string      `yaml:"reflection"`
	Topics       []string    `yaml:"topics"`   // topic codes
	Outcomes     []string    `yaml:"outcomes"` // outcome codes of those topics
	Skills       []string    `yaml:"skills"`
	Issues       []string    `yaml:"issues"`
	TeacherNotes string      `yaml:"teacher_notes"`
	Objective    string      `yaml:"objective"`
	Milestones   []Milestone `yaml:"milestones"`
	Criteria     []Criterion `yaml:"criteria"`
}

// Topic is one syllabus topic.
type Topic struct {
	Code        string       `yaml:"code"`
	Name        string       `yaml:"name"`
	Term        int          `yaml:"term"`
	Periods     int          `yaml:"periods"`
	Strand      string       `yaml:"strand"`
	Source      string       `yaml:"source"`
	Pages       string       `yaml:"pages"`
	Competency  string       `yaml:"competency"`
	Subtopics   []Subtopic   `yaml:"subtopics"`
	Outcomes    []Outcome    `yaml:"outcomes"`
	Activities  []string     `yaml:"activities"`
	Assessment  []string     `yaml:"assessment"`
	Skills      []string     `yaml:"skills"` // generic skill codes
	Values      []string     `yaml:"values"` // value codes
	Issues      []string     `yaml:"issues"` // cross-cutting issue codes
	Integration *Integration `yaml:"integration"`
}

// Subtopic is a named part of a topic.
type Subtopic struct {
	Code string `yaml:"code"`
	Name string `yaml:"name"`
}

// Outcome is a learning outcome: what the learner should be able to do.
type Outcome struct {
	Code     string   `yaml:"code"`
	Text     string   `yaml:"text"`
	Kinds    []string `yaml:"kinds"`
	Subtopic string   `yaml:"subtopic"`
	Pages    string   `yaml:"pages"`
}

// SourceOf is the document a topic comes from.
func (f File) SourceOf(t Topic) string {
	if t.Source != "" {
		return t.Source
	}
	return f.Source
}

// Parse reads a file, refusing fields it does not know.
func Parse(data []byte) (File, error) {
	var f File
	dec := yaml.NewDecoder(bytes.NewReader(data))
	dec.KnownFields(true)
	if err := dec.Decode(&f); err != nil {
		return File{}, fmt.Errorf("read syllabus: %w", err)
	}
	return f, nil
}

// Validate checks everything that can be checked without the database.
func (f File) Validate() error {
	var errs []error
	add := func(format string, args ...any) { errs = append(errs, fmt.Errorf(format, args...)) }
	for _, field := range []struct{ name, value string }{
		{"level", f.Level}, {"version", f.Version}, {"class", f.Class}, {"subject", f.Subject},
	} {
		if strings.TrimSpace(field.value) == "" {
			add("%s is required", field.name)
		}
	}
	if len(f.Topics) == 0 {
		add("no topics")
	}
	topics := map[string]bool{}
	outcomes := map[string]bool{}
	for i, t := range f.Topics {
		where := fmt.Sprintf("topic %d (%s)", i+1, t.Code)
		if !codePattern.MatchString(t.Code) {
			add("%s: code must be lower-case letters, digits and hyphens", where)
		}
		if topics[t.Code] {
			add("%s: code used twice", where)
		}
		topics[t.Code] = true
		errs = append(errs, t.validate(where, f.SourceOf(t), outcomes)...)
	}
	errs = append(errs, f.validateAssessment()...)
	return errors.Join(errs...)
}

func (t Topic) validate(where, source string, outcomes map[string]bool) []error {
	var errs []error
	add := func(format string, args ...any) { errs = append(errs, fmt.Errorf(where+": "+format, args...)) }
	text(add, "name", t.Name, maxName)
	text(add, "competency", t.Competency, maxCompetency)
	if t.Term < 1 || t.Term > 3 {
		add("term must be 1, 2 or 3")
	}
	if t.Periods < 1 || t.Periods > maxPeriods {
		add("periods must be between 1 and %d", maxPeriods)
	}
	if utf8.RuneCountInString(t.Strand) > maxStrand {
		add("strand is longer than %d characters", maxStrand)
	}
	if source == "" {
		add("no source document")
	}
	pages(add, "pages", t.Pages)
	if len(t.Outcomes) == 0 {
		add("no learning outcomes")
	}
	lines(add, "activities", t.Activities)
	lines(add, "assessment", t.Assessment)
	if len(t.Skills) == 0 {
		add("no generic skills")
	}
	subtopics := map[string]bool{}
	for _, s := range t.Subtopics {
		if !codePattern.MatchString(s.Code) || !strings.HasPrefix(s.Code, t.Code+"-") {
			add("subtopic %q: code must start with %s-", s.Code, t.Code)
		}
		if subtopics[s.Code] {
			add("subtopic %q: code used twice", s.Code)
		}
		subtopics[s.Code] = true
		text(add, "subtopic "+s.Code+" name", s.Name, maxName)
	}
	for _, o := range t.Outcomes {
		errs = append(errs, o.validate(where, t.Code, subtopics, outcomes)...)
	}
	return errs
}

func (o Outcome) validate(where, topic string, subtopics, seen map[string]bool) []error {
	var errs []error
	add := func(format string, args ...any) {
		errs = append(errs, fmt.Errorf(where+": outcome %q: "+format, append([]any{o.Code}, args...)...))
	}
	if !codePattern.MatchString(o.Code) || !strings.HasPrefix(o.Code, topic+"-") || len(o.Code) > maxCode {
		add("code must start with %s- and be at most %d characters", topic, maxCode)
	}
	if seen[o.Code] {
		add("code used twice")
	}
	seen[o.Code] = true
	text(add, "text", o.Text, maxOutcome)
	if len(o.Kinds) == 0 {
		add("no kinds")
	}
	for _, k := range o.Kinds {
		if !slices.Contains(outcomeKinds, k) {
			add("kind %q is not one of %s", k, strings.Join(outcomeKinds, ", "))
		}
	}
	if o.Subtopic != "" && !subtopics[o.Subtopic] {
		add("no subtopic %q", o.Subtopic)
	}
	if o.Pages != "" {
		pages(add, "pages", o.Pages)
	}
	return errs
}

func text(add func(string, ...any), name, value string, limit int) {
	n := utf8.RuneCountInString(strings.TrimSpace(value))
	if n == 0 {
		add("%s is required", name)
	} else if n > limit {
		add("%s is longer than %d characters", name, limit)
	}
}

func pages(add func(string, ...any), name, value string) {
	if !pagesPattern.MatchString(value) || len(value) > maxPages {
		add("%s %q must be printed page numbers such as 135 or 135–137", name, value)
	}
}

func lines(add func(string, ...any), name string, values []string) {
	if len(values) == 0 {
		add("no %s", name)
	}
	for _, v := range values {
		text(add, name, v, maxLine)
	}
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
		return nil, fmt.Errorf("list syllabus set %q: %w", set, err)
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
