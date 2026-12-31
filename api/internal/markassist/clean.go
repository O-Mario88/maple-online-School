package markassist

import (
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/O-Mario88/maple-online-School/api/internal/safety"
)

const (
	nameHidden   = "[name]"
	schoolHidden = "[school]"
	// A shorter word of somebody else's name is left alone: "Jo" or "Ali" inside a sum's words hides nothing.
	minNameWord = 3
)

var titles = map[string]bool{"mr": true, "mrs": true, "ms": true, "miss": true, "dr": true, "tr": true, "prof": true, "rev": true, "sr": true, "teacher": true, "madam": true, "sir": true}

// People are the names that must not leave Maple with a piece of work.
type People struct {
	Learner string
	// Others are the classmates, teachers and guardians the learner may write about.
	Others  []string
	Schools []string
}

// cleaner takes the names out of text.
type cleaner struct{ rules []rule }

type rule struct {
	find *regexp.Regexp
	with string
}

func newCleaner(p People) cleaner {
	var c cleaner
	add := func(words []string, flags, with string) {
		if len(words) == 0 {
			return
		}
		// \b knows only ASCII letters, so the edges are spelled out for names such as Ndagirĩ.
		c.rules = append(c.rules, rule{regexp.MustCompile(flags + `(^|[^\p{L}\p{N}])(?:` + strings.Join(words, "|") + `)($|[^\p{L}\p{N}])`), "${1}" + with + "${2}"})
	}
	var schools, own, others []string
	for _, s := range p.Schools {
		if s = strings.TrimSpace(s); s != "" {
			schools = append(schools, regexp.QuoteMeta(s))
		}
	}
	for _, word := range nameWords(p.Learner, 2) {
		own = append(own, regexp.QuoteMeta(word))
	}
	// Another person's name is taken out only as a name is written, since many are words too: Grace, Mark, Joy.
	for _, name := range p.Others {
		for _, word := range nameWords(name, minNameWord) {
			others = append(others, regexp.QuoteMeta(word), regexp.QuoteMeta(strings.ToUpper(word)))
		}
	}
	add(schools, "(?i)", schoolHidden)
	add(own, "(?i)", nameHidden)
	add(others, "", nameHidden)
	return c
}

func nameWords(name string, min int) []string {
	var out []string
	for _, word := range strings.Fields(name) {
		word = strings.Trim(word, ".,()'\"")
		if utf8.RuneCountInString(word) >= min && !titles[strings.ToLower(word)] {
			out = append(out, word)
		}
	}
	return out
}

func (c cleaner) text(s string) string {
	s = safety.HideContacts(s)
	for _, r := range c.rules {
		// Twice, because two names side by side share the space between them.
		s = r.find.ReplaceAllString(r.find.ReplaceAllString(s, r.with), r.with)
	}
	return s
}

func (c cleaner) all(in []string) []string {
	out := make([]string, 0, len(in))
	for _, s := range in {
		out = append(out, c.text(s))
	}
	return out
}

// Clean is the work without the names of the people and schools in it, their phone numbers, addresses or links. It
// changes nothing in w.
func Clean(w Work, p People) Work {
	c := newCleaner(p)
	w.Title, w.Task, w.MarkingGuide, w.Misconceptions = c.text(w.Title), c.all(w.Task), c.all(w.MarkingGuide), c.all(w.Misconceptions)
	lines := make([]Line, 0, len(w.Lines))
	for _, l := range w.Lines {
		l.Text = c.text(l.Text)
		lines = append(lines, l)
	}
	criteria := make([]Criterion, 0, len(w.Criteria))
	for _, k := range w.Criteria {
		k.Name, k.LooksFor = c.text(k.Name), c.text(k.LooksFor)
		descriptors := make(map[string]string, len(k.Descriptors))
		for level, text := range k.Descriptors {
			descriptors[level] = c.text(text)
		}
		k.Descriptors = descriptors
		criteria = append(criteria, k)
	}
	w.Lines, w.Criteria = lines, criteria
	return w
}
