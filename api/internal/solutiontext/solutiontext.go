// Package solutiontext reads the text a learner's typed work is kept as. It is plain text with light marks, never
// HTML, so it can be shown to a teacher safely; the app draws the same marks (mobile/src/lib/solution-text.ts).
//
// A line is a title ("# "), a heading ("## "), a bullet ("• "), a numbered item ("1. "), an equation on its own
// ("$$ "), a figure ("![what it shows](graph)") or a paragraph. Within a line: **bold**, *italic*, __underlined__,
// $maths$, ^{raised}, _{lowered}, \frac{over}{under}, {red:coloured} and [a page](https://…). A backslash before a
// mark makes it an ordinary character, and a mark that is never closed is itself.
package solutiontext

import (
	"regexp"
	"strings"
)

// Kind is what a line is.
type Kind int

const (
	Paragraph Kind = iota
	Title
	Heading
	Bullet
	Number
	Equation
	Figure
)

// Style is how a run of text is drawn.
type Style struct {
	Bold, Italic, Underline, Math, Sup, Sub bool
	Colour, Href                            string
}

// Run is text drawn one way, or a fraction when Num and Den are set.
type Run struct {
	Text     string
	Num, Den []Run
	Style
}

// Block is one line of the work.
type Block struct {
	Kind  Kind
	Runs  []Run
	Label string // a numbered item's number
	// A figure names a picture of the assignment and says what it shows.
	Figure, Alt string
}

// Colours are the pens a learner can write with.
var Colours = map[string]bool{"blue": true, "red": true, "green": true, "orange": true, "purple": true, "grey": true}

const (
	marks = `\*_$^{}[]`
	// maxDepth is how far marks may sit inside marks; anything deeper is ordinary text.
	maxDepth = 6
	// maxReach is how far a mark may run before it is closed, so a long line of unclosed marks still reads quickly.
	maxReach = 4000
)

var (
	numbered = regexp.MustCompile(`^(\d{1,3})\. (.*)$`)
	figure   = regexp.MustCompile(`^!\[([^\]]*)\]\(([a-z][a-z0-9-]*)\)$`)
	page     = regexp.MustCompile(`^https?://[^\s()<>"]+$`)
)

// Parse reads work into its lines, leaving out the empty ones.
func Parse(text string) []Block {
	out := []Block{}
	for _, raw := range strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n") {
		if line := strings.TrimSpace(raw); line != "" {
			out = append(out, block(line))
		}
	}
	return out
}

func block(line string) Block {
	for _, p := range []struct {
		mark string
		kind Kind
	}{{"# ", Title}, {"## ", Heading}, {"• ", Bullet}} {
		if rest, ok := strings.CutPrefix(line, p.mark); ok {
			return Block{Kind: p.kind, Runs: inline(rest, Style{}, 0)}
		}
	}
	if rest, ok := strings.CutPrefix(line, "$$"); ok {
		return Block{Kind: Equation, Runs: inline(strings.TrimSpace(rest), Style{Math: true}, 0)}
	}
	if m := figure.FindStringSubmatch(line); m != nil {
		return Block{Kind: Figure, Alt: m[1], Figure: m[2]}
	}
	if m := numbered.FindStringSubmatch(line); m != nil {
		return Block{Kind: Number, Label: m[1], Runs: inline(m[2], Style{}, 0)}
	}
	return Block{Kind: Paragraph, Runs: inline(line, Style{}, 0)}
}

// inline reads the marks within a line.
func inline(s string, st Style, depth int) []Run {
	var out []Run
	var plain strings.Builder
	flush := func() {
		if plain.Len() > 0 {
			out = append(out, Run{Text: plain.String(), Style: st})
			plain.Reset()
		}
	}
	for i := 0; i < len(s); {
		if s[i] == '\\' && i+1 < len(s) && strings.IndexByte(marks, s[i+1]) >= 0 {
			plain.WriteByte(s[i+1])
			i += 2
			continue
		}
		if depth < maxDepth && strings.IndexByte(`\*_$^{[`, s[i]) >= 0 {
			if runs, n := marked(s[i:], st, depth); n > 0 {
				flush()
				out = append(out, runs...)
				i += n
				continue
			}
		}
		plain.WriteByte(s[i])
		i++
	}
	flush()
	return out
}

// marked reads the mark s opens with, and how much of s it takes; 0 when it isn't a whole mark.
func marked(s string, st Style, depth int) ([]Run, int) {
	paired := func(mark string, set func(*Style)) ([]Run, int) {
		end := closing(s, len(mark), mark)
		if end <= len(mark) {
			return nil, 0
		}
		in := st
		set(&in)
		return inline(s[len(mark):end], in, depth+1), end + len(mark)
	}
	braced := func(open int, set func(*Style)) ([]Run, int) {
		end := closing(s, open, "}")
		if end <= open {
			return nil, 0
		}
		in := st
		set(&in)
		return inline(s[open:end], in, depth+1), end + 1
	}
	switch {
	case strings.HasPrefix(s, "**"):
		return paired("**", func(x *Style) { x.Bold = true })
	case strings.HasPrefix(s, "__"):
		return paired("__", func(x *Style) { x.Underline = true })
	case s[0] == '*' && len(s) > 1 && s[1] != ' ':
		return paired("*", func(x *Style) { x.Italic = true })
	case s[0] == '$':
		return paired("$", func(x *Style) { x.Math = true })
	case strings.HasPrefix(s, "^{"):
		return braced(2, func(x *Style) { x.Sup = true })
	case strings.HasPrefix(s, "_{"):
		return braced(2, func(x *Style) { x.Sub = true })
	case strings.HasPrefix(s, `\frac{`):
		return fraction(s, st, depth)
	case s[0] == '{':
		name, _, ok := strings.Cut(s[1:min(len(s), 10)], ":")
		if !ok || !Colours[name] {
			return nil, 0
		}
		return braced(len(name)+2, func(x *Style) { x.Colour = name })
	case s[0] == '[':
		end := closing(s, 1, "](")
		if end < 0 {
			return nil, 0
		}
		size := strings.IndexByte(s[end:], ')')
		if size < 0 || !page.MatchString(s[end+2:end+size]) {
			return nil, 0
		}
		in := st
		in.Href = s[end+2 : end+size]
		return inline(s[1:end], in, depth+1), end + size + 1
	}
	return nil, 0
}

func fraction(s string, st Style, depth int) ([]Run, int) {
	const open = len(`\frac{`)
	mid := closing(s, open, "}")
	if mid < 0 || mid+1 >= len(s) || s[mid+1] != '{' {
		return nil, 0
	}
	end := closing(s, mid+2, "}")
	if end < 0 {
		return nil, 0
	}
	return []Run{{Num: inline(s[open:mid], st, depth+1), Den: inline(s[mid+2:end], st, depth+1), Style: st}}, end + 1
}

// closing finds mark in s from from, passing over escaped characters and whole {…} groups; -1 when it isn't there.
func closing(s string, from int, mark string) int {
	depth := 0
	for i := from; i < min(len(s), from+maxReach); i++ {
		switch {
		case s[i] == '\\' && i+1 < len(s) && strings.IndexByte(marks, s[i+1]) >= 0:
			i++
		case depth == 0 && strings.HasPrefix(s[i:], mark):
			return i
		case s[i] == '{':
			depth++
		case s[i] == '}' && depth > 0:
			depth--
		}
	}
	return -1
}

var (
	raised  = strings.NewReplacer("0", "⁰", "1", "¹", "2", "²", "3", "³", "4", "⁴", "5", "⁵", "6", "⁶", "7", "⁷", "8", "⁸", "9", "⁹", "+", "⁺", "−", "⁻", "-", "⁻", "n", "ⁿ")
	lowered = strings.NewReplacer("0", "₀", "1", "₁", "2", "₂", "3", "₃", "4", "₄", "5", "₅", "6", "₆", "7", "₇", "8", "₈", "9", "₉", "+", "₊", "−", "₋", "-", "₋")
)

// Plain is the work as words alone, one line to a line.
func Plain(blocks []Block) string {
	lines := make([]string, 0, len(blocks))
	for _, b := range blocks {
		switch b.Kind {
		case Figure:
			lines = append(lines, "["+b.Alt+"]")
		case Bullet:
			lines = append(lines, "• "+PlainRuns(b.Runs))
		case Number:
			lines = append(lines, b.Label+". "+PlainRuns(b.Runs))
		default:
			lines = append(lines, PlainRuns(b.Runs))
		}
	}
	return strings.Join(lines, "\n")
}

// PlainRuns is a line's words, with raised and lowered figures and fractions as they are written on one line.
func PlainRuns(runs []Run) string {
	var b strings.Builder
	for _, r := range runs {
		switch {
		case r.Num != nil || r.Den != nil:
			b.WriteString(part(PlainRuns(r.Num)) + "/" + part(PlainRuns(r.Den)))
		case r.Sup:
			b.WriteString(raised.Replace(r.Text))
		case r.Sub:
			b.WriteString(lowered.Replace(r.Text))
		default:
			b.WriteString(r.Text)
		}
	}
	return b.String()
}

// part is the top or bottom of a fraction on one line, in brackets when it is a sum of its own.
func part(s string) string {
	if strings.ContainsAny(s, " +") {
		return "(" + s + ")"
	}
	return s
}
