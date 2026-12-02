package pastpapers

import (
	"fmt"
	"slices"
	"strings"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Part is one part of a question ("(a)" and its words; a question in one part has no label).
type Part struct {
	Label string `json:"label"`
	Text  string `json:"text"`
}

// Expected is a number that earns marks when it appears in the learner's answer.
type Expected struct {
	Part  string  `json:"part"`
	Value float64 `json:"value"`
	Marks int     `json:"marks"`
}

// StoredQuestion is Question 1 as past_papers.free_question holds it; its figure is a site_assets key.
type StoredQuestion struct {
	Marks       int        `json:"marks"`
	Parts       []Part     `json:"parts"`
	Figure      *string    `json:"figure"`
	FigureLabel string     `json:"figure_label"`
	Expected    []Expected `json:"expected"`
	Solution    []string   `json:"solution"`
	Hint        string     `json:"hint"`
}

// Question is Question 1 as the page gets it: free to answer, marked on the page, with its worked solution.
type Question struct {
	Marks       int        `json:"marks"`
	Parts       []Part     `json:"parts"`
	FigureURL   *string    `json:"figure_url"`
	FigureLabel string     `json:"figure_label"`
	Expected    []Expected `json:"expected"`
	Solution    []string   `json:"solution"`
	Hint        string     `json:"hint"`
}

// Paper is a past paper's facts and its free question.
type Paper struct {
	Board       string   `json:"board"`
	Subject     string   `json:"subject"`
	Year        int      `json:"year"`
	Title       string   `json:"title"`
	BoardName   string   `json:"board_name"`
	Exam        string   `json:"exam"`
	SubjectName string   `json:"subject_name"`
	Level       string   `json:"level"`
	CrestURL    *string  `json:"crest_url"`
	Flag        string   `json:"flag"`
	TotalMarks  int      `json:"total_marks"`
	Duration    string   `json:"duration"`
	Questions   int      `json:"questions"`
	Files       string   `json:"files"`
	Formulae    []string `json:"formulae"`
	Question    Question `json:"question"`
}

// Link is a board or subject in the sidebar, opening a paper.
type Link struct {
	Label  string `json:"label"`
	Href   string `json:"href"`
	Active bool   `json:"active"`
}

// Page is everything the past paper page shows.
type Page struct {
	Paper    Paper    `json:"paper"`
	Sub      string   `json:"sub"`
	HeroURL  *string  `json:"hero_url"`
	Benefits []string `json:"benefits"`
	Boards   []Link   `json:"boards"`
	Subjects []Link   `json:"subjects"`
}

// StoredPage is site content "past-papers": the line under the title, the hero photo (a site_assets
// key), what an account adds, and the order of the boards (by address; boards not named follow, by name).
type StoredPage struct {
	Sub      string   `json:"sub"`
	Photo    *string  `json:"photo"`
	Benefits []string `json:"benefits"`
	Boards   []string `json:"boards"`
}

func href(board, subject string, year int32) string {
	return fmt.Sprintf("/past-papers/%s/%s/%d", board, subject, year)
}

// boardLinks names each board with papers once, opening its newest paper in the subject being read, or
// its newest paper of any subject. The shelf is ordered board, subject name, newest year first.
func boardLinks(shelf []dbgen.PastPaperShelfRow, order []string, board, subject string) []Link {
	best := map[string]dbgen.PastPaperShelfRow{}
	for _, p := range shelf {
		cur, seen := best[p.Board]
		sameSubject := p.Subject == subject && cur.Subject != subject
		if !seen || sameSubject || (cur.Subject != subject && p.Year > cur.Year) {
			best[p.Board] = p
		}
	}
	rows := make([]dbgen.PastPaperShelfRow, 0, len(best))
	for _, p := range best {
		rows = append(rows, p)
	}
	rank := func(b string) int {
		if i := slices.Index(order, b); i >= 0 {
			return i
		}
		return len(order)
	}
	slices.SortFunc(rows, func(a, b dbgen.PastPaperShelfRow) int {
		if d := rank(a.Board) - rank(b.Board); d != 0 {
			return d
		}
		return strings.Compare(a.BoardLabel, b.BoardLabel)
	})
	links := make([]Link, len(rows))
	for i, p := range rows {
		links[i] = Link{Label: p.BoardLabel, Href: href(p.Board, p.Subject, p.Year), Active: p.Board == board}
	}
	return links
}

// subjectLinks names each subject the board has papers in, by name, opening its newest paper.
func subjectLinks(shelf []dbgen.PastPaperShelfRow, board, subject string) []Link {
	links := []Link{}
	for _, p := range shelf {
		if p.Board != board || slices.ContainsFunc(links, func(l Link) bool { return l.Label == p.SubjectName }) {
			continue
		}
		links = append(links, Link{Label: p.SubjectName, Href: href(p.Board, p.Subject, p.Year), Active: p.Subject == subject})
	}
	return links
}
