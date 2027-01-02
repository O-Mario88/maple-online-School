// Package originality finds the wording learners' typed work shares, for their teacher to look at. It says what two
// pieces have in common and never who copied, whether AI wrote it, or what mark to give.
package originality

import (
	"cmp"
	"math"
	"slices"
	"strings"
	"unicode"
)

const (
	// run is how many words in a row must be the same to count: fewer are only how people write.
	run = 5
	// MinWords is the least of a learner's own words worth comparing. Short answers to one question are alike anyway.
	MinWords = 25
	// minShared and minPercent are how much must be shared before a teacher is shown it.
	minShared  = 20
	minPercent = 30
	// maxWords is how much of one piece is read, and maxMatches and maxPassages how much is shown.
	maxWords    = 5000
	maxMatches  = 3
	maxPassages = 3
	maxPassage  = 240
)

// Work is one learner's typed work.
type Work struct {
	ID   int64
	Name string
	Text string
}

// Match is another learner's work that shares wording with this one.
type Match struct {
	SubmissionID int64  `json:"submission_id"`
	StudentName  string `json:"student_name"`
	// Percent is how much of this learner's own words also stand in the other's work.
	Percent int `json:"percent"`
	// Passages are the longest shared stretches, as this learner wrote them, longest first.
	Passages []string `json:"passages"`
}

// Result is what was found for one piece of work.
type Result struct {
	// Compared is false where too little was typed to compare.
	Compared bool    `json:"compared"`
	Matches  []Match `json:"matches"`
}

type word struct{ from, to int }

type piece struct {
	Work
	words []word
	runs  []string // the run starting at each word, "" where it is the task's own wording
	given []bool   // whether each word is part of the task's own wording
	own   int      // words that aren't the task's
}

// Compare reads every piece of work against the others. given is the wording the task itself gave them, which doesn't
// count as shared.
func Compare(works []Work, given string) map[int64]Result {
	task := map[string]bool{}
	for _, r := range runsOf(given, wordsOf(given)) {
		task[r] = true
	}
	pieces := make([]piece, len(works))
	holders := map[string][]int{}
	for i, w := range works {
		pieces[i] = read(w, task)
		if pieces[i].own < MinWords {
			continue
		}
		seen := map[string]bool{}
		for _, r := range pieces[i].runs {
			if r != "" && !seen[r] {
				seen[r] = true
				holders[r] = append(holders[r], i)
			}
		}
	}
	found := make(map[int64]Result, len(works))
	for i, p := range pieces {
		found[p.ID] = Result{Compared: p.own >= MinWords, Matches: []Match{}}
		if p.own >= MinWords {
			found[p.ID] = Result{Compared: true, Matches: p.matches(i, pieces, holders)}
		}
	}
	return found
}

func read(w Work, task map[string]bool) piece {
	p := piece{Work: w, words: wordsOf(w.Text)}
	p.runs = runsOf(w.Text, p.words)
	p.given = make([]bool, len(p.words))
	for i, r := range p.runs {
		if task[r] {
			p.runs[i] = ""
			for w := i; w < i+run; w++ {
				p.given[w] = true
			}
		}
	}
	for _, g := range p.given {
		if !g {
			p.own++
		}
	}
	return p
}

func (p piece) matches(at int, all []piece, holders map[string][]int) []Match {
	shared := make([][]bool, len(all))
	// done is how far each other's words are marked already, so a long copied stretch is marked once.
	done := make([]int, len(all))
	for i, r := range p.runs {
		if r == "" {
			continue
		}
		for _, other := range holders[r] {
			if other == at {
				continue
			}
			if shared[other] == nil {
				shared[other] = make([]bool, len(p.words))
			}
			for w := max(i, done[other]); w < i+run; w++ {
				shared[other][w] = true
			}
			done[other] = i + run
		}
	}
	out := []Match{}
	for other, same := range shared {
		if same == nil {
			continue
		}
		n := 0
		for w, s := range same {
			if s && !p.given[w] {
				n++
			}
		}
		percent := int(math.Round(100 * float64(n) / float64(p.own)))
		if n >= minShared && percent >= minPercent {
			out = append(out, Match{SubmissionID: all[other].ID, StudentName: all[other].Name, Percent: percent, Passages: p.passages(same)})
		}
	}
	slices.SortFunc(out, func(a, b Match) int {
		return cmp.Or(cmp.Compare(b.Percent, a.Percent), cmp.Compare(a.SubmissionID, b.SubmissionID))
	})
	return out[:min(len(out), maxMatches)]
}

// passages are the longest stretches marked, as they were written.
func (p piece) passages(same []bool) []string {
	type stretch struct{ from, to int }
	var all []stretch
	for i := 0; i < len(same); i++ {
		if !same[i] {
			continue
		}
		from := i
		for i+1 < len(same) && same[i+1] {
			i++
		}
		all = append(all, stretch{from, i})
	}
	slices.SortStableFunc(all, func(a, b stretch) int { return cmp.Compare(b.to-b.from, a.to-a.from) })
	out := []string{}
	for _, s := range all[:min(len(all), maxPassages)] {
		text := strings.Join(strings.Fields(p.Text[p.words[s.from].from:p.words[s.to].to]), " ")
		if letters := []rune(text); len(letters) > maxPassage {
			text = strings.TrimSpace(string(letters[:maxPassage])) + "…"
		}
		out = append(out, text)
	}
	return out
}

// wordsOf is where each word or number of a text stands, leaving out marks and signs.
func wordsOf(text string) []word {
	var out []word
	from := -1
	for i, r := range text {
		in := unicode.IsLetter(r) || unicode.IsDigit(r) || unicode.Is(unicode.Mn, r)
		switch {
		case in && from < 0:
			from = i
		case !in && from >= 0:
			out, from = append(out, word{from, i}), -1
		}
		if len(out) == maxWords {
			return out
		}
	}
	if from >= 0 {
		out = append(out, word{from, len(text)})
	}
	return out
}

// runsOf is the run of words starting at each word, in small letters; none for the last few.
func runsOf(text string, words []word) []string {
	if len(words) < run {
		return nil
	}
	low := make([]string, len(words))
	for i, w := range words {
		low[i] = strings.ToLower(text[w.from:w.to])
	}
	out := make([]string, len(words)-run+1)
	for i := range out {
		out[i] = strings.Join(low[i:i+run], " ")
	}
	return out
}
