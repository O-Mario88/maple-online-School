package setpapers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
	"github.com/O-Mario88/maple-online-School/api/internal/worknotes"
)

const kindWritten = "written"

// WrittenAnswer is what a learner wrote for a question, with its guide and the marks the teacher gave each line of it.
type WrittenAnswer struct {
	N           int         `json:"n"`
	Question    string      `json:"question"`
	FigureKey   string      `json:"-"`
	FigureURL   *string     `json:"figure_url"`
	FigureLabel string      `json:"figure_label"`
	Answer      string      `json:"answer"`
	Guide       []GuideLine `json:"guide"`
	OutOf       int         `json:"out_of"`
	// Awards are the marks given line by line, null until the answer is marked.
	Awards []int `json:"awards"`
}

func (a WrittenAnswer) given() int {
	sum := 0
	for _, m := range a.Awards {
		sum += m
	}
	return sum
}

// Sheet is a paper a learner handed in, as its teacher marks it.
type Sheet struct {
	Name string `json:"name"`
	// MapleMarks are the multiple-choice marks, TeacherMarks those given to written answers so far, and LeftMarks what the
	// answers still to be marked carry. A written question left blank has none to give.
	MapleMarks   int `json:"maple_marks"`
	TeacherMarks int `json:"teacher_marks"`
	LeftMarks    int `json:"left_marks"`
	TotalMarks   int `json:"total_marks"`
	ToMark       int `json:"to_mark"`
	// Answers are the written answers, in the paper's order; one left blank is empty and waits for no marks.
	Answers []WrittenAnswer `json:"answers"`
	// SentScore is the result the learner has, null before one is sent. Changed is whether the marks have moved since.
	SentScore *int `json:"sent_score"`
	Changed   bool `json:"changed"`
	Version   int  `json:"version"`
	// Feedback is what the teacher last sent with it.
	Feedback string `json:"feedback"`
	// ByQuestion is each question's marks, as a result keeps them.
	ByQuestion map[string]int `json:"-"`
}

// Score is the paper's marks as they stand.
func (s Sheet) Score() int { return s.MapleMarks + s.TeacherMarks }

// questionKey is a question's name among a result's marks.
func questionKey(n int) string { return "q" + strconv.Itoa(n) }

// blank says whether nothing was written.
func blank(answer string) bool { return strings.TrimSpace(answer) == "" }

// read works a sitting out against its paper: Maple's marks, and the written answers with their guides.
func read(ctx context.Context, db dbgen.DBTX, paper int64, chosen map[string]int, written map[string]string) (Sheet, error) {
	s := Sheet{Answers: []WrittenAnswer{}, ByQuestion: map[string]int{}}
	rows, err := db.Query(ctx, `SELECT n, kind, text, COALESCE(figure_asset, ''), figure_label, answer, marks, guide FROM practice_questions WHERE paper_id = $1 ORDER BY n`, paper)
	if err != nil {
		return s, fmt.Errorf("read the paper's questions: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var a WrittenAnswer
		var kind string
		var right int
		var guide []byte
		if err := rows.Scan(&a.N, &kind, &a.Question, &a.FigureKey, &a.FigureLabel, &right, &a.OutOf, &guide); err != nil {
			return s, fmt.Errorf("read a question: %w", err)
		}
		s.TotalMarks += a.OutOf
		key := strconv.Itoa(a.N)
		s.ByQuestion[questionKey(a.N)] = 0
		if kind != kindWritten {
			if option, ok := chosen[key]; ok && option == right {
				s.MapleMarks += a.OutOf
				s.ByQuestion[questionKey(a.N)] = a.OutOf
			}
			continue
		}
		a.Answer = written[key]
		if a.Guide, err = Guide(guide); err != nil {
			return s, fmt.Errorf("question %d: %w", a.N, err)
		}
		if site.ValidAssetKey(a.FigureKey) {
			url := site.AssetURL(a.FigureKey)
			a.FigureURL = &url
		}
		s.Answers = append(s.Answers, a)
	}
	return s, rows.Err()
}

// count settles the sheet's sums once its answers have their marks.
func (s *Sheet) count() {
	s.TeacherMarks, s.LeftMarks, s.ToMark = 0, 0, 0
	for _, a := range s.Answers {
		if blank(a.Answer) {
			continue
		}
		if a.Awards == nil {
			s.ToMark++
			s.LeftMarks += a.OutOf
			continue
		}
		s.TeacherMarks += a.given()
		s.ByQuestion[questionKey(a.N)] = a.given()
	}
}

// HandIn makes a finished sitting the assignment's submission, in the transaction that finishes it. Where nothing was
// written there is nothing for the teacher to mark, so its result is given at once. A sitting of the learner's own, or
// of work since withdrawn, is only kept as practice.
func HandIn(ctx context.Context, tx pgx.Tx, attempt int64) error {
	var learner, work, paper int64
	var chosenRaw, writtenRaw []byte
	err := tx.QueryRow(ctx, `SELECT x.user_id, a.id, a.practice_paper_id, x.answers, x.written FROM practice_attempts x
		JOIN assessments_assessment a ON a.id = x.assessment_id AND a.is_published AND a.practice_paper_id = x.paper_id WHERE x.id = $1`, attempt).
		Scan(&learner, &work, &paper, &chosenRaw, &writtenRaw)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read the sitting to hand in: %w", err)
	}
	chosen, written, err := sheetOf(chosenRaw, writtenRaw)
	if err != nil {
		return err
	}
	s, err := read(ctx, tx, paper, chosen, written)
	if err != nil {
		return err
	}
	s.count()
	status, total := "submitted", (*int)(nil)
	if score := s.Score(); s.ToMark == 0 {
		status, total = "graded", &score
	}
	var sub int64
	err = tx.QueryRow(ctx, `INSERT INTO assessments_submission (assessment_id, student_id, status, submitted_at, answers_data, total_score)
		SELECT $1, $2, $3, least(now(), x.ends_at), jsonb_build_object('paper_attempt', x.id), $5::int FROM practice_attempts x
		WHERE x.id = $4 AND NOT EXISTS (SELECT 1 FROM assessments_submission s WHERE s.assessment_id = $1 AND s.student_id = $2)
		RETURNING id`, work, learner, status, attempt, total).Scan(&sub)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("hand the paper in: %w", err)
	}
	if s.ToMark > 0 {
		return worknotes.HandedIn(ctx, tx, work, learner)
	}
	marks, err := json.Marshal(s.ByQuestion)
	if err != nil {
		return fmt.Errorf("write the paper's marks: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO grading_graderecord (submission_id, score, teacher_feedback, graded_at, rubric_scores) VALUES ($1, $2::int, '', now(), $3::jsonb)`,
		sub, s.Score(), string(marks)); err != nil {
		return fmt.Errorf("give the paper's result: %w", err)
	}
	return worknotes.MarkedAtOnce(ctx, dbgen.New(tx), sub, float64(s.Score()))
}

// ToMark is how many of a handed-in sitting's written answers wait for the teacher.
func ToMark(ctx context.Context, db dbgen.DBTX, attempt int64) (int, error) {
	var n int
	if err := db.QueryRow(ctx, `SELECT count(*)::int FROM practice_attempts x
		JOIN assessments_submission s ON s.assessment_id = x.assessment_id AND s.student_id = x.user_id AND s.status = 'submitted'
		CROSS JOIN LATERAL jsonb_each_text(x.written) w WHERE x.id = $1 AND btrim(w.value) <> ''`, attempt).Scan(&n); err != nil {
		return 0, fmt.Errorf("count the answers to mark: %w", err)
	}
	return n, nil
}

func sheetOf(chosenRaw, writtenRaw []byte) (chosen map[string]int, written map[string]string, err error) {
	if err := json.Unmarshal(chosenRaw, &chosen); err != nil {
		return nil, nil, fmt.Errorf("the sitting's answers are not valid: %w", err)
	}
	if err := json.Unmarshal(writtenRaw, &written); err != nil {
		return nil, nil, fmt.Errorf("the sitting's written answers are not valid: %w", err)
	}
	return chosen, written, nil
}

// Read is a handed-in paper with the marks its written answers have. ErrNotPaperWork when the submission is of other work.
func Read(ctx context.Context, db dbgen.DBTX, submission int64) (Sheet, error) {
	var paper int64
	var exam, subject, name string
	var year int
	var chosenRaw, writtenRaw []byte
	var sent *int
	var version int
	var feedback string
	var sentMarks map[string]int
	err := db.QueryRow(ctx, `
		SELECT p.id, p.exam, p.subject_name, p.year, p.paper, x.answers, x.written, round(g.score)::int, COALESCE(g.version, 0), COALESCE(g.teacher_feedback, ''),
		       COALESCE(g.rubric_scores, '{}')
		FROM assessments_submission s JOIN assessments_assessment a ON a.id = s.assessment_id JOIN practice_papers p ON p.id = a.practice_paper_id
		JOIN practice_attempts x ON x.id = (s.answers_data ->> 'paper_attempt')::bigint AND x.user_id = s.student_id
		LEFT JOIN grading_graderecord g ON g.submission_id = s.id WHERE s.id = $1`, submission).
		Scan(&paper, &exam, &subject, &year, &name, &chosenRaw, &writtenRaw, &sent, &version, &feedback, &sentMarks)
	if errors.Is(err, pgx.ErrNoRows) {
		return Sheet{}, ErrNotPaperWork
	}
	if err != nil {
		return Sheet{}, fmt.Errorf("read the handed-in paper: %w", err)
	}
	chosen, written, err := sheetOf(chosenRaw, writtenRaw)
	if err != nil {
		return Sheet{}, err
	}
	s, err := read(ctx, db, paper, chosen, written)
	if err != nil {
		return s, err
	}
	given, err := awardsOf(ctx, db, submission)
	if err != nil {
		return s, err
	}
	for i := range s.Answers {
		if awards, ok := given[s.Answers[i].N]; ok && len(awards) == len(s.Answers[i].Guide) {
			s.Answers[i].Awards = awards
		}
	}
	s.count()
	s.Name, s.SentScore, s.Version, s.Feedback = Name(exam, subject, year, name), sent, version, feedback
	if sent != nil {
		for key, marks := range s.ByQuestion {
			s.Changed = s.Changed || sentMarks[key] != marks
		}
	}
	return s, nil
}

func awardsOf(ctx context.Context, db dbgen.DBTX, submission int64) (map[int][]int, error) {
	rows, err := db.Query(ctx, `SELECT n, awards FROM paper_answer_marks WHERE submission_id = $1`, submission)
	if err != nil {
		return nil, fmt.Errorf("read the marks given: %w", err)
	}
	defer rows.Close()
	out := map[int][]int{}
	for rows.Next() {
		var n int
		var awards []int
		if err := rows.Scan(&n, &awards); err != nil {
			return nil, fmt.Errorf("read the marks given: %w", err)
		}
		out[n] = awards
	}
	return out, rows.Err()
}

// Award keeps the marks a teacher gives one written answer. problem says why they can't be kept, "" when they are.
func Award(ctx context.Context, tx pgx.Tx, teacher, submission int64, n int, awards []int) (out Sheet, problem string, err error) {
	s, err := Read(ctx, tx, submission)
	if err != nil {
		return s, "", err
	}
	for i, a := range s.Answers {
		if a.N != n || blank(a.Answer) {
			continue
		}
		if len(awards) != len(a.Guide) {
			return s, "Give every line of the marking guide its marks.", nil
		}
		sum := 0
		for line, marks := range awards {
			if marks < 0 || marks > a.Guide[line].Marks {
				return s, fmt.Sprintf("“%s” carries up to %d.", a.Guide[line].Says, a.Guide[line].Marks), nil
			}
			sum += marks
		}
		if _, err := tx.Exec(ctx, `INSERT INTO paper_answer_marks (submission_id, n, awards, marks, marked_by_id) VALUES ($1, $2, $3, $4, $5)
			ON CONFLICT (submission_id, n) DO UPDATE SET awards = EXCLUDED.awards, marks = EXCLUDED.marks, marked_by_id = EXCLUDED.marked_by_id, marked_at = now()`,
			submission, n, awards, sum, teacher); err != nil {
			return s, "", fmt.Errorf("keep the answer's marks: %w", err)
		}
		s.Answers[i].Awards = awards
		out, err = Read(ctx, tx, submission)
		return out, "", err
	}
	return s, fmt.Sprintf("Question %d has no written answer to mark.", n), nil
}
