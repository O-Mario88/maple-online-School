package practice

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// How the exam simulator's design names and lays out a paper: under its curriculum and class ("Uganda NCDC ›
// UNEB UCE › S4 Mathematics › 2023 Paper 1") with all of its sections, the teacher who filmed its walkthroughs
// and each question's walkthrough; and the learner's sitting left part-way, to pick up where they were. A paper
// with no curriculum keeps the Past Papers names.

// examBoard is the body that sets the papers: the boards' address segments are "uneb-…".
const examBoard = "UNEB"

// Section is one section of the paper as its cover lists it; only one is practised here.
type Section struct {
	Key       string `json:"key"`
	Title     string `json:"title"`
	Questions int    `json:"questions"`
	// Marks is what each of its questions carries, 0 where they differ.
	Marks int `json:"marks"`
}

// Walkthrough is a teacher's filmed walkthrough: its length, its opening caption, and whether the filmed board
// shows the worked steps.
type Walkthrough struct {
	Seconds int    `json:"seconds"`
	Caption string `json:"caption"`
	Board   bool   `json:"board"`
}

// Resume is a sitting left part-way: the open question, the checked answers, the flags and the time left.
type Resume struct {
	// Mode is practice or mock; in a mock no solution is open and the clock is the server's.
	Mode    string         `json:"mode"`
	Current int            `json:"current"`
	Answers map[string]int `json:"answers"`
	// Written is what they have written so far, by question number.
	Written     map[string]string `json:"written"`
	Flagged     []int             `json:"flagged"`
	SecondsLeft int               `json:"seconds_left"`
}

// describe adds the paper's names, sections, teacher, video still and walkthroughs, and the learner's sitting.
func (h *Handler) describe(ctx context.Context, p *Paper, user int64) error {
	var curriculum, class, teacher string
	var sections []byte
	var video pgtype.Text
	err := h.pool.QueryRow(ctx, `SELECT curriculum, class_level, sections, teacher_name, video_asset FROM practice_papers WHERE id = $1`, p.ID).
		Scan(&curriculum, &class, &sections, &teacher, &video)
	if errors.Is(err, pgx.ErrNoRows) {
		return errNotFound
	}
	if err != nil {
		return fmt.Errorf("read practice paper %d's layout: %w", p.ID, err)
	}
	if err := json.Unmarshal(sections, &p.Sections); err != nil {
		return fmt.Errorf("practice paper %d's sections are not valid: %w", p.ID, err)
	}
	if len(p.Sections) == 0 {
		p.Sections = []Section{{Key: p.Section, Title: p.Section, Questions: len(p.Questions), Marks: p.marksEach()}}
	}
	name(p, curriculum, class)
	if teacher != "" {
		p.Teacher = &teacher
	}
	p.VideoURL = figureURL(video)
	if err := h.walkthroughs(ctx, p); err != nil {
		return err
	}
	p.Resume, err = h.resume(ctx, p, user)
	return err
}

// name gives the paper its crumbs and headings: under its curriculum and class where it has them, else as Past
// Papers names it.
func name(p *Paper, curriculum, class string) {
	sitting := fmt.Sprintf("%d %s", p.Year, p.Paper)
	if curriculum == "" || class == "" {
		p.Crumbs = []string{"Past Papers", p.Exam + " " + p.SubjectName, sitting, p.Section}
		p.PhoneCrumbs = []string{"Past Papers", fmt.Sprintf("%s %s %d", p.Exam, p.SubjectShort, p.Year)}
		p.Heading, p.PhoneHeading = p.Title, p.ShortTitle
		return
	}
	exam := examBoard + " " + p.Exam
	short := strings.TrimSpace(strings.TrimPrefix(curriculum, "Uganda "))
	p.Crumbs = []string{curriculum, exam, class + " " + p.SubjectName, sitting}
	p.PhoneCrumbs = []string{short + " · " + exam, fmt.Sprintf("%s %s %d", class, p.SubjectShort, p.Year)}
	p.Heading = fmt.Sprintf("%s %s · %s", exam, p.SubjectName, sitting)
	p.PhoneHeading = fmt.Sprintf("%s %s · %s", p.Exam, p.SubjectShort, sitting)
}

func (h *Handler) walkthroughs(ctx context.Context, p *Paper) error {
	rows, err := h.pool.Query(ctx, `SELECT n, walkthrough FROM practice_questions WHERE paper_id = $1 AND walkthrough IS NOT NULL`, p.ID)
	if err != nil {
		return fmt.Errorf("read practice paper %d's walkthroughs: %w", p.ID, err)
	}
	defer rows.Close()
	filmed := map[int]*Walkthrough{}
	for rows.Next() {
		var n int
		var raw []byte
		if err := rows.Scan(&n, &raw); err != nil {
			return err
		}
		var w Walkthrough
		if err := json.Unmarshal(raw, &w); err != nil {
			return fmt.Errorf("question %d's walkthrough is not valid: %w", n, err)
		}
		filmed[n] = &w
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for i := range p.Questions {
		p.Questions[i].key.Walkthrough = filmed[p.Questions[i].N]
	}
	return nil
}

// resume is the learner's unfinished attempt at the paper, as a sitting to pick up.
func (h *Handler) resume(ctx context.Context, p *Paper, user int64) (*Resume, error) {
	var mode string
	var raw, written []byte
	var current, left pgtype.Int4
	var flagged []int32
	err := h.pool.QueryRow(ctx, `SELECT mode, answers, written, current, flagged,
		  CASE WHEN mode = 'mock' THEN greatest(0, ceil(extract(epoch FROM ends_at - now())))::int ELSE seconds_left END FROM practice_attempts
		WHERE user_id = $1 AND paper_id = $2 AND NOT completed AND NOT set_aside`, user, p.ID).Scan(&mode, &raw, &written, &current, &flagged, &left)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read the sitting at practice paper %d: %w", p.ID, err)
	}
	out := Resume{Mode: mode, Current: 1, Answers: map[string]int{}, Written: map[string]string{}, Flagged: []int{}, SecondsLeft: p.Minutes * 60}
	if err := json.Unmarshal(raw, &out.Answers); err != nil {
		return nil, fmt.Errorf("the sitting's answers are not valid: %w", err)
	}
	if err := json.Unmarshal(written, &out.Written); err != nil {
		return nil, fmt.Errorf("the sitting's written answers are not valid: %w", err)
	}
	if current.Valid && int(current.Int32) <= len(p.Questions) {
		out.Current = int(current.Int32)
	}
	switch {
	case mode == modeMock:
		out.SecondsLeft = int(left.Int32) // the clock's, which a paper open for days may set past the paper's own minutes
	case left.Valid:
		out.SecondsLeft = min(int(left.Int32), out.SecondsLeft)
	}
	for _, n := range flagged {
		out.Flagged = append(out.Flagged, int(n))
	}
	return &out, nil
}

// checkPlace refuses a place that is not on the paper: a question past it, a flag off it, or, in practice, more time
// than the paper allows. A mock's time is the server's, whatever its page says.
func checkPlace(p Paper, in attemptIn) error {
	total := len(p.Questions)
	if in.Current != nil && (*in.Current < 1 || *in.Current > total) {
		return fmt.Errorf("question %d is not on this paper", *in.Current)
	}
	for _, n := range in.Flagged {
		if n < 1 || n > total {
			return fmt.Errorf("question %d is not on this paper", n)
		}
	}
	if in.SecondsLeft != nil && (*in.SecondsLeft < 0 || in.Mode != modeMock && *in.SecondsLeft > p.Minutes*60) {
		return fmt.Errorf("the paper allows %d minutes", p.Minutes)
	}
	return nil
}

// keepPlace keeps where the learner was with their attempt.
func keepPlace(ctx context.Context, tx pgx.Tx, attempt int64, in attemptIn) error {
	flagged := slices.Compact(slices.Sorted(slices.Values(in.Flagged)))
	if flagged == nil {
		flagged = []int{}
	}
	if _, err := tx.Exec(ctx, `UPDATE practice_attempts SET current = $2, flagged = $3, seconds_left = $4 WHERE id = $1`,
		attempt, in.Current, flagged, in.SecondsLeft); err != nil {
		return fmt.Errorf("keep the place in the attempt: %w", err)
	}
	return nil
}
