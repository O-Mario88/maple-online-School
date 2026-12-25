package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
)

// The exam simulator as the approved design lays its paper out: under its curriculum and class ("Uganda NCDC",
// "S4"), with all of its sections, the teacher who filmed its walkthroughs and the video's still, each question's
// walkthrough, and the design learner's sitting left part-way (question 14 open, 13 flagged, the clock where the
// design shows it), stored as their unfinished attempt so the page picks it up.

// examBoardName is the board the design's crumbs name ahead of the exam ("UNEB UCE").
const examBoardName = "UNEB"

// sectionSub reads a section's line: "12 questions • 4 marks each".
var sectionSub = regexp.MustCompile(`^(\d+) questions? • (\d+) marks? each$`)

type practiceSection struct {
	Key       string `json:"key"`
	Title     string `json:"title"`
	Questions int    `json:"questions"`
	Marks     int    `json:"marks"`
}

type practiceLayout struct {
	curriculum, class, teacher, videoKey string
	sections                             []practiceSection
	assets                               map[string]string
	walkthroughs                         map[int32]json.RawMessage
	start                                struct {
		Current int
		Answers map[string]int
		Flagged []int
	}
	secondsLeft int32
}

// underCurriculum reads the exam, subject and short subject from the design's crumbs: "UNEB UCE",
// "S4 Mathematics" and "S4 Math 2023".
func underCurriculum(e exportedExam) (exam, subject, short string, err error) {
	if len(e.Sections) == 0 {
		return "", "", "", errors.New("no sections")
	}
	exam = strings.TrimPrefix(e.Crumbs[1], examBoardName+" ")
	class, subject, ok := strings.Cut(e.Crumbs[2], " ")
	if !ok || exam == e.Crumbs[1] {
		return "", "", "", fmt.Errorf("no exam, class and subject in %s, %s", e.Crumbs[1], e.Crumbs[2])
	}
	year, _, _ := strings.Cut(e.Crumbs[3], " ")
	short = strings.TrimSuffix(strings.TrimPrefix(e.PhoneCrumbs[1], class+" "), " "+year)
	if short == e.PhoneCrumbs[1] || short == "" || strings.Contains(short, year) {
		return "", "", "", fmt.Errorf("no short subject in %s", e.PhoneCrumbs[1])
	}
	return exam, subject, short, nil
}

// practiceLayoutFromExport reads the sample's layout; a sample named under Past Papers has no curriculum or class.
func practiceLayoutFromExport(raw json.RawMessage) (practiceLayout, error) {
	var e exportedExam
	if err := json.Unmarshal(raw, &e); err != nil {
		return practiceLayout{}, fmt.Errorf("read the sample exam: %w", err)
	}
	l := practiceLayout{teacher: e.Teacher, assets: pictures{}, walkthroughs: map[int32]json.RawMessage{}, secondsLeft: e.SecondsLeft}
	if len(e.Crumbs) >= 3 && strings.HasPrefix(e.Crumbs[1], examBoardName+" ") {
		l.curriculum = e.Crumbs[0]
		l.class, _, _ = strings.Cut(e.Crumbs[2], " ")
	}
	for _, s := range e.Sections {
		m := sectionSub.FindStringSubmatch(s.Sub)
		if m == nil {
			return practiceLayout{}, fmt.Errorf("section %s: no questions and marks in %q", s.Key, s.Sub)
		}
		questions, _ := strconv.Atoi(m[1])
		marks, _ := strconv.Atoi(m[2])
		l.sections = append(l.sections, practiceSection{Key: s.Key, Title: s.Title, Questions: questions, Marks: marks})
	}
	if key := pictures(l.assets).add(e.Video); key != nil {
		l.videoKey = *key
	}
	for _, q := range e.Questions {
		if len(q.Walkthrough) > 0 && string(q.Walkthrough) != "null" {
			l.walkthroughs[q.N] = q.Walkthrough
		}
	}
	l.start.Current, l.start.Answers, l.start.Flagged = e.Start.Current, e.Start.Answers, e.Start.Flagged
	return l, nil
}

// storePracticeLayout keeps the paper's layout and walkthroughs, and the learner's sitting as their unfinished
// attempt, marked against the paper's questions.
func storePracticeLayout(ctx context.Context, tx pgx.Tx, paper int64, l practiceLayout, learner int64) error {
	sections, err := json.Marshal(l.sections)
	if err != nil || l.sections == nil {
		sections = []byte("[]")
	}
	var video *string
	if l.videoKey != "" {
		video = &l.videoKey
	}
	if _, err := tx.Exec(ctx, `UPDATE practice_papers SET curriculum = $2, class_level = $3, sections = $4, teacher_name = $5, video_asset = $6
		WHERE id = $1`, paper, l.curriculum, l.class, sections, l.teacher, video); err != nil {
		return fmt.Errorf("the paper's layout: %w", err)
	}
	for n, w := range l.walkthroughs {
		if _, err := tx.Exec(ctx, `UPDATE practice_questions SET walkthrough = $3 WHERE paper_id = $1 AND n = $2`, paper, n, []byte(w)); err != nil {
			return fmt.Errorf("question %d's walkthrough: %w", n, err)
		}
	}
	if learner == 0 || len(l.start.Answers) == 0 {
		return nil
	}
	return storeSitting(ctx, tx, paper, l, learner)
}

func storeSitting(ctx context.Context, tx pgx.Tx, paper int64, l practiceLayout, learner int64) error {
	answers, err := json.Marshal(l.start.Answers)
	if err != nil {
		return err
	}
	var correct, total int
	if err := tx.QueryRow(ctx, `SELECT count(*) FILTER (WHERE ($2::jsonb ->> n::text)::int = answer), count(*)
		FROM practice_questions WHERE paper_id = $1`, paper, answers).Scan(&correct, &total); err != nil {
		return fmt.Errorf("mark the learner's sitting: %w", err)
	}
	flagged := l.start.Flagged
	if flagged == nil {
		flagged = []int{}
	}
	_, err = tx.Exec(ctx, `INSERT INTO practice_attempts (user_id, paper_id, answers, answered, correct, total, completed, current, flagged, seconds_left)
		VALUES ($1, $2, $3, $4, $5, $6, false, $7, $8, $9)
		ON CONFLICT (user_id, paper_id) WHERE NOT completed AND NOT set_aside DO UPDATE SET answers = $3, answered = $4, correct = $5, total = $6,
		  current = $7, flagged = $8, seconds_left = $9, created_at = now()`,
		learner, paper, answers, len(l.start.Answers), correct, total, l.start.Current, flagged, l.secondsLeft)
	if err != nil {
		return fmt.Errorf("the learner's sitting: %w", err)
	}
	return nil
}
