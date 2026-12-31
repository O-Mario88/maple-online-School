package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The learner's Past Papers list (/learn/past-papers, learner.pastPapers, savedPastPapers and pastPaperRecord):
// each sample paper becomes a published practice paper with its full marks and any questions the sample gives
// it, the learner's saved papers are saved, and the learner's record is stored as the attempts it counts. The
// sample's two attempts are stored as they are; the earlier ones the record's figures count (its sessions, and
// the average of the last five marked papers) are stored before them on the sample's papers.

type learnerPastPapers struct {
	Papers []samplePracticePaper `json:"pastPapers"`
	Saved  []string              `json:"savedPastPapers"`
	Record sampleRecord          `json:"pastPaperRecord"`
}

type samplePracticePaper struct {
	ID        string `json:"id"`
	Exam      string `json:"exam"`
	Subject   string `json:"subject"`
	Year      int    `json:"year"`
	Paper     string `json:"paper"`
	Minutes   int    `json:"minutes"`
	Marks     int    `json:"marks"`
	Questions []struct {
		N       int      `json:"n"`
		Text    string   `json:"text"`
		Options []string `json:"options"`
		Answer  int      `json:"answer"`
		Marks   int      `json:"marks"`
		Steps   []struct {
			Label string `json:"label"`
			Math  string `json:"math"`
		} `json:"steps"`
	} `json:"questions"`
}

// paperKey is what names a practice paper: its board, subject, sitting and paper.
type paperKey struct {
	board, subject, subjectName, exam string
	year                              int
	paper                             string
}

func newPaperKey(exam, subject string, year int, paper string) paperKey {
	return paperKey{
		board: "uneb-" + strings.ToLower(exam), subject: strings.ReplaceAll(strings.ToLower(subject), " ", "-"),
		subjectName: subject, exam: exam, year: year, paper: paper,
	}
}

// sampleQuestionTopics names what a sample question tests where the sample does not, by paper and question.
var sampleQuestionTopics = map[string]map[int]string{"pp-uce-math-2025": {3: "Percentage Change"}}

// topicOf is what the question tests, its subject where nothing closer is known.
func (p samplePracticePaper) topicOf(n int) string {
	if title := sampleQuestionTopics[p.ID][n]; title != "" {
		return title
	}
	return p.Subject
}

func (p samplePracticePaper) key() paperKey { return newPaperKey(p.Exam, p.Subject, p.Year, p.Paper) }

type sampleRecord struct {
	Sessions int             `json:"sessions"`
	Attempts []sampleAttempt `json:"attempts"`
	Progress struct {
		Papers  int `json:"papers"`
		Percent int `json:"percent"`
	} `json:"progress"`
}

type sampleAttempt struct {
	Title     string `json:"title"`
	Answered  int    `json:"answered"`
	Correct   int    `json:"correct"`
	Total     int    `json:"total"`
	Completed bool   `json:"completed"`
	At        string `json:"at"`
	// WithdrawnAt is when the paper was withdrawn, where it was.
	WithdrawnAt string `json:"withdrawn_at"`
}

// paperKey reads the paper from the attempt's title: "UCE Physics 2022 – P1".
func (a sampleAttempt) paperKey() (paperKey, error) {
	name, paper, ok := strings.Cut(a.Title, " – P")
	fields := strings.Fields(name)
	if !ok || len(fields) < 3 {
		return paperKey{}, fmt.Errorf("no exam, subject, year and paper in %q", a.Title)
	}
	year, err := strconv.Atoi(fields[len(fields)-1])
	if err != nil {
		return paperKey{}, fmt.Errorf("no year in %q", a.Title)
	}
	return newPaperKey(fields[0], strings.Join(fields[1:len(fields)-1], " "), year, "Paper "+paper), nil
}

func learnerPastPapersFromExport(raw json.RawMessage) (learnerPastPapers, error) {
	var s learnerPastPapers
	if err := json.Unmarshal(raw, &s); err != nil {
		return s, fmt.Errorf("read the past papers sample: %w", err)
	}
	if len(s.Papers) == 0 || len(s.Record.Attempts) == 0 {
		return s, errors.New("the past papers sample has no papers or no record")
	}
	return s, nil
}

// plannedAttempt is one attempt to store: the sample's own (sample is its index) or an earlier one the record's
// figures count (sample is -1).
type plannedAttempt struct {
	at                       time.Time
	answered, correct, total int
	completed                bool
	sample                   int
}

const fullMarks = 100

// plan is every attempt to store, newest first, beside the `existing` ones the learner already has (the exam
// simulator's sitting): the sample's, then marked papers that make the last five average the record's figure,
// then any more the sessions count.
func (r sampleRecord) plan(existing int) ([]plannedAttempt, error) {
	plan := make([]plannedAttempt, 0, r.Sessions)
	sum, marked := 0, 0
	for i, a := range r.Attempts {
		at, err := time.ParseInLocation("2006-01-02T15:04:05", a.At, kampala)
		if err != nil {
			return nil, fmt.Errorf("the sample attempt %q: %w", a.Title, err)
		}
		plan = append(plan, plannedAttempt{at: at, answered: a.Answered, correct: a.Correct, total: a.Total, completed: a.Completed, sample: i})
		if a.Completed && marked < r.Progress.Papers {
			sum += (100*a.Correct + a.Total/2) / a.Total
			marked++
		}
	}
	earlier := r.Sessions - len(plan) - existing
	need := r.Progress.Papers - marked
	if earlier < need {
		return nil, fmt.Errorf("%d sessions can't hold the %d marked papers the record averages", r.Sessions, r.Progress.Papers)
	}
	left := r.Progress.Percent*r.Progress.Papers - sum
	oldest := plan[len(plan)-1].at
	for i := range earlier {
		score := r.Progress.Percent
		if i < need {
			// Share what the last five still need, the first ones taking any odd marks.
			score = left / need
			if i < left%need {
				score++
			}
		}
		if score < 0 || score > fullMarks {
			return nil, fmt.Errorf("the record's average needs a paper marked %d%%", score)
		}
		plan = append(plan, plannedAttempt{
			at: oldest.AddDate(0, 0, -(i + 1)), answered: fullMarks, correct: score, total: fullMarks, completed: true, sample: -1,
		})
	}
	return plan, nil
}

// olderThanAll is when the attempts already there go: a day before the oldest planned.
func olderThanAll(plan []plannedAttempt) time.Time {
	return plan[len(plan)-1].at.AddDate(0, 0, -1)
}

// seedLearnerPastPapers stores the sample papers, the learner's saved papers and their record; it returns how
// many papers it stored.
func seedLearnerPastPapers(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, learnerEmail string) (int, error) {
	s, err := learnerPastPapersFromExport(pages.Pages["learner"])
	if err != nil {
		return 0, err
	}
	var learner int64
	if err := pool.QueryRow(ctx, `SELECT id FROM accounts_user WHERE lower(email) = lower($1)`, learnerEmail).Scan(&learner); err != nil {
		return 0, fmt.Errorf("the design learner: %w", err)
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		ids := make(map[string]int64, len(s.Papers))
		listed := make([]int64, 0, len(s.Papers))
		for _, p := range s.Papers {
			id, err := storeSamplePaper(ctx, tx, p)
			if err != nil {
				return err
			}
			ids[p.ID] = id
			listed = append(listed, id)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM practice_paper_saves WHERE user_id = $1`, learner); err != nil {
			return err
		}
		for _, id := range s.Saved {
			paper, ok := ids[id]
			if !ok {
				return fmt.Errorf("the saved paper %s is not a sample paper", id)
			}
			if _, err := tx.Exec(ctx, `INSERT INTO practice_paper_saves (user_id, paper_id) VALUES ($1, $2)`, learner, paper); err != nil {
				return fmt.Errorf("save %s: %w", id, err)
			}
		}
		return storeSampleRecord(ctx, tx, learner, s.Record, listed)
	})
	if err != nil {
		return 0, err
	}
	return len(s.Papers), nil
}

// storeSamplePaper stores a sample paper, published, with its full marks and the questions the sample gives it.
func storeSamplePaper(ctx context.Context, tx pgx.Tx, p samplePracticePaper) (int64, error) {
	k := p.key()
	var id int64
	err := tx.QueryRow(ctx, `INSERT INTO practice_papers (board, subject, year, paper, exam, subject_name, subject_short, section, sub, minutes, total_marks, published)
		VALUES ($1, $2, $3, $4, $5, $6, $6, 'Section A', '', $7, $8, true)
		ON CONFLICT (board, subject, year, paper) DO UPDATE SET exam = EXCLUDED.exam, subject_name = EXCLUDED.subject_name,
		  minutes = EXCLUDED.minutes, total_marks = EXCLUDED.total_marks, published = true, updated_at = now()
		RETURNING id`, k.board, k.subject, k.year, k.paper, k.exam, k.subjectName, p.Minutes, p.Marks).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("the sample paper %s: %w", p.ID, err)
	}
	if len(p.Questions) == 0 {
		return id, markSamplePaper(ctx, tx, id)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM practice_questions WHERE paper_id = $1`, id); err != nil {
		return 0, err
	}
	for _, q := range p.Questions {
		if q.Answer < 0 || q.Answer >= len(q.Options) {
			return 0, fmt.Errorf("the sample paper %s question %d has no such answer", p.ID, q.N)
		}
		scheme, err := json.Marshal(map[string]any{"award": fmt.Sprintf("B%d", q.Marks), "answer": q.Options[q.Answer], "notes": []string{}})
		if err != nil {
			return 0, err
		}
		topic, err := json.Marshal(map[string]string{"title": p.topicOf(q.N), "meta": k.exam + " " + p.Subject})
		if err != nil {
			return 0, err
		}
		steps, err := json.Marshal(q.Steps)
		if err != nil {
			return 0, err
		}
		if len(q.Steps) == 0 {
			steps = []byte("[]")
		}
		if _, err := tx.Exec(ctx, `INSERT INTO practice_questions (paper_id, n, text, options, answer, domain, scheme, topic, steps)
			VALUES ($1, $2, $3, $4, $5, 'knowledge', $6, $7, $8)`, id, q.N, q.Text, q.Options, q.Answer, scheme, topic, steps); err != nil {
			return 0, fmt.Errorf("the sample paper %s question %d: %w", p.ID, q.N, err)
		}
	}
	return id, markSamplePaper(ctx, tx, id)
}

// storeSampleRecord replaces the learner's attempts with the record's, keeping the exam simulator's unfinished
// sitting before them all; the earlier attempts go on the listed papers in turn.
func storeSampleRecord(ctx context.Context, tx pgx.Tx, learner int64, r sampleRecord, listed []int64) error {
	papers := make([]int64, len(r.Attempts))
	for i, a := range r.Attempts {
		k, err := a.paperKey()
		if err != nil {
			return err
		}
		if papers[i], err = practicePaperFor(ctx, tx, k, a.Total); err != nil {
			return err
		}
		if a.WithdrawnAt == "" {
			continue
		}
		at, err := time.ParseInLocation("2006-01-02T15:04:05", a.WithdrawnAt, kampala)
		if err != nil {
			return fmt.Errorf("the day the sample paper %q was withdrawn: %w", a.Title, err)
		}
		if _, err := tx.Exec(ctx, `UPDATE practice_papers SET withdrawn_at = $2 WHERE id = $1 AND NOT published`, papers[i], at); err != nil {
			return fmt.Errorf("withdraw the sample paper %q: %w", a.Title, err)
		}
	}
	// The record's own unfinished attempts have no open question; the exam simulator's sitting has one and stays,
	// even on a paper the record has a finished attempt on.
	if _, err := tx.Exec(ctx, `DELETE FROM practice_attempts WHERE user_id = $1 AND (completed OR (paper_id = ANY($2) AND current IS NULL))`, learner, papers); err != nil {
		return err
	}
	var existing int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM practice_attempts WHERE user_id = $1`, learner).Scan(&existing); err != nil {
		return err
	}
	plan, err := r.plan(existing)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE practice_attempts SET created_at = $2 WHERE user_id = $1`, learner, olderThanAll(plan)); err != nil {
		return err
	}
	earlier := 0
	for _, a := range plan {
		paper := listed[earlier%len(listed)]
		if a.sample >= 0 {
			paper = papers[a.sample]
		} else {
			earlier++
		}
		if _, err := tx.Exec(ctx, `INSERT INTO practice_attempts (user_id, paper_id, answers, answered, correct, total, completed, created_at)
			VALUES ($1, $2, '{}', $3, $4, $5, $6, $7)`, learner, paper, a.answered, a.correct, a.total, a.completed, a.at); err != nil {
			return fmt.Errorf("the learner's practice record: %w", err)
		}
	}
	return nil
}

// practicePaperFor finds the paper an attempt was on, or stores it unpublished, since the sample lists no such paper.
func practicePaperFor(ctx context.Context, tx pgx.Tx, k paperKey, marks int) (int64, error) {
	var id int64
	err := tx.QueryRow(ctx, `SELECT id FROM practice_papers WHERE board = $1 AND subject = $2 AND year = $3 AND paper = $4`,
		k.board, k.subject, k.year, k.paper).Scan(&id)
	if err == nil || !errors.Is(err, pgx.ErrNoRows) {
		return id, err
	}
	err = tx.QueryRow(ctx, `INSERT INTO practice_papers (board, subject, year, paper, exam, subject_name, subject_short, section, sub, minutes, total_marks, published)
		VALUES ($1, $2, $3, $4, $5, $6, $6, 'Section A', '', 150, $7, false) RETURNING id`,
		k.board, k.subject, k.year, k.paper, k.exam, k.subjectName, marks).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("the paper of the attempt on %s %s %d: %w", k.exam, k.subjectName, k.year, err)
	}
	return id, nil
}
