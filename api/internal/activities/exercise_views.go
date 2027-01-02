package activities

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// ExerciseSummary is an exercise in a learner's subject or topic, with how often they tried it and their best score
// as a percentage (null until a try is checked).
type ExerciseSummary struct {
	ID         int64  `json:"id"`
	Title      string `json:"title"`
	Topic      int64  `json:"topic"`
	TopicName  string `json:"topic_name"`
	Outcome    string `json:"outcome"`
	Difficulty string `json:"difficulty"`
	Status     string `json:"status"`
	Questions  int64  `json:"questions"`
	Attempts   int64  `json:"attempts"`
	Best       *int   `json:"best"`
	// Lesson is the lesson it was placed after; null at the end of its topic.
	Lesson *int64 `json:"lesson"`
	// Origin is who made it, Maple or the learner's school; the pages don't say it.
	Origin string `json:"-"`
}

// ExerciseRow is an exercise in the teacher's list, with how learners use it: the average of each learner's latest
// checked try (null before any), and how many learners' latest checked try shows a gap.
type ExerciseRow struct {
	ID          int64     `json:"id"`
	Title       string    `json:"title"`
	Status      string    `json:"status"`
	Origin      string    `json:"origin"`
	Difficulty  string    `json:"difficulty"`
	ClassName   string    `json:"class_name"`
	SubjectName string    `json:"subject_name"`
	TopicName   string    `json:"topic_name"`
	SchoolName  string    `json:"school_name"`
	UpdatedAt   time.Time `json:"updated_at"`
	Questions   int64     `json:"questions"`
	Attempts    int64     `json:"attempts"`
	Learners    int64     `json:"learners"`
	Average     *int      `json:"average"`
	Gaps        int64     `json:"gaps"`
}

// Exercise is an exercise with its answer key, for the people who write it. Tried says a learner has tried it, so
// it can no longer be rewritten.
type Exercise struct {
	ID           int64      `json:"id"`
	Title        string     `json:"title"`
	Instructions string     `json:"instructions"`
	ClassLevelID int64      `json:"class_level_id"`
	ClassName    string     `json:"class_name"`
	SubjectID    int64      `json:"subject_id"`
	SubjectName  string     `json:"subject_name"`
	TopicID      int64      `json:"topic_id"`
	TopicName    string     `json:"topic_name"`
	OutcomeID    *int64     `json:"outcome_id"`
	Outcome      string     `json:"outcome"`
	Difficulty   string     `json:"difficulty"`
	Origin       string     `json:"origin"`
	SchoolID     *int64     `json:"school_id"`
	SchoolName   string     `json:"school_name"`
	Status       string     `json:"status"`
	AuthorName   string     `json:"author_name"`
	Tried        bool       `json:"tried"`
	UpdatedAt    time.Time  `json:"updated_at"`
	PublishedAt  *time.Time `json:"published_at"`
	LessonID     *int64     `json:"lesson_id"`
	LessonTitle  string     `json:"lesson_title"`
	// CheckedAt is when CheckedBy confirmed what each question practises; null until somebody has.
	CheckedBy string             `json:"outcomes_checked_by"`
	CheckedAt *time.Time         `json:"outcomes_checked_at"`
	Questions []ExerciseQuestion `json:"questions"`
}

// LearnerQuestion is a question as the learner sees it. The answer key, the model answer and the explanation are
// added only once the learner has tried the exercise.
type LearnerQuestion struct {
	ID          int64    `json:"id"`
	Type        string   `json:"type"`
	Style       string   `json:"style"`
	Prompt      string   `json:"prompt"`
	Stimulus    string   `json:"stimulus"`
	Options     []string `json:"options"`
	Lefts       []string `json:"lefts"`
	Rights      []string `json:"rights"`
	Unit        string   `json:"unit"`
	Marks       int      `json:"marks"`
	Answer      *int     `json:"answer,omitempty"`
	Accepted    []string `json:"accepted,omitempty"`
	Number      *float64 `json:"number,omitempty"`
	Tolerance   *float64 `json:"tolerance,omitempty"`
	Pairs       []Pair   `json:"pairs,omitempty"`
	ModelAnswer string   `json:"model_answer,omitempty"`
	Explanation string   `json:"explanation,omitempty"`
}

// LearnerExercise is an exercise as the learner practises it.
type LearnerExercise struct {
	ID           int64             `json:"id"`
	Title        string            `json:"title"`
	Instructions string            `json:"instructions"`
	SubjectName  string            `json:"subject_name"`
	TopicID      int64             `json:"topic_id"`
	TopicName    string            `json:"topic_name"`
	OutcomeID    *int64            `json:"outcome_id"`
	Outcome      string            `json:"outcome"`
	Difficulty   string            `json:"difficulty"`
	Origin       string            `json:"origin"`
	SchoolName   string            `json:"school_name"`
	Status       string            `json:"status"`
	MaxScore     int               `json:"max_score"`
	Questions    []LearnerQuestion `json:"questions"`
}

// ExerciseAttempt is a learner's try: their answers, how each question was marked (a written question's marks come
// from their self-check), their self-checks, the score and what it says about the outcome.
type ExerciseAttempt struct {
	ID          int64             `json:"id"`
	Answers     map[string]Answer `json:"answers"`
	Results     []Result          `json:"results"`
	SelfChecks  map[string]string `json:"self_checks"`
	Score       int               `json:"score"`
	MaxScore    int               `json:"max_score"`
	Percent     int               `json:"percent"`
	Status      string            `json:"status"`
	SubmittedAt time.Time         `json:"submitted_at"`
	// Ask is the one question to think again about, null on most tries; Thought is what the learner wrote about it.
	Ask     *ExerciseAsk `json:"ask"`
	Thought string       `json:"thought"`
}

// ExercisePractice is GET …/exercises/{id}/ for a learner: the exercise, their latest try, how many they made and
// their best percentage of a checked try.
type ExercisePractice struct {
	Exercise LearnerExercise  `json:"exercise"`
	Attempt  *ExerciseAttempt `json:"attempt"`
	Attempts int64            `json:"attempts"`
	Best     *int             `json:"best"`
}

// orNone is a percentage the database gives as -1 when there is none.
func orNone(v int32) *int {
	if v < 0 {
		return nil
	}
	n := int(v)
	return &n
}

func int8Ptr(v pgtype.Int8) *int64 {
	if !v.Valid {
		return nil
	}
	n := v.Int64
	return &n
}

func questionFrom(row dbgen.ExerciseQuestion) (ExerciseQuestion, error) {
	q := ExerciseQuestion{ID: row.ID, QuestionInput: QuestionInput{Type: row.Type, Style: row.Style, Prompt: row.Prompt, Stimulus: row.Stimulus,
		Options: row.Options, Accepted: row.Accepted, Tolerance: row.Tolerance, Unit: row.Unit, ModelAnswer: row.ModelAnswer,
		Explanation: row.Explanation, Marks: int(row.Marks), OutcomeID: int8Ptr(row.OutcomeID), Pairs: []Pair{}}}
	if row.Answer.Valid {
		n := int(row.Answer.Int16)
		q.Answer = &n
	}
	if row.Number.Valid {
		n := row.Number.Float64
		q.Number = &n
	}
	if err := json.Unmarshal(row.Pairs, &q.Pairs); err != nil {
		return q, fmt.Errorf("question %d pairs: %w", row.ID, err)
	}
	return q, nil
}

func loadQuestions(ctx context.Context, q *dbgen.Queries, id int64) ([]ExerciseQuestion, error) {
	rows, err := q.ExerciseQuestions(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("exercise questions: %w", err)
	}
	out := make([]ExerciseQuestion, 0, len(rows))
	for _, row := range rows {
		qq, err := questionFrom(row)
		if err != nil {
			return nil, err
		}
		out = append(out, qq)
	}
	return out, nil
}

// learnerQuestion is q as the learner sees it; reveal adds what was expected and why.
func learnerQuestion(q ExerciseQuestion, reveal bool) LearnerQuestion {
	out := LearnerQuestion{ID: q.ID, Type: q.Type, Style: q.Style, Prompt: q.Prompt, Stimulus: q.Stimulus, Options: q.Options, Unit: q.Unit, Marks: q.Marks,
		Lefts: make([]string, len(q.Pairs)), Rights: Rights(q.Pairs)}
	for i, p := range q.Pairs {
		out.Lefts[i] = p.Left
	}
	if !reveal {
		return out
	}
	out.Answer, out.Accepted, out.Number, out.Pairs = q.Answer, q.Accepted, q.Number, q.Pairs
	out.ModelAnswer, out.Explanation = q.ModelAnswer, q.Explanation
	if q.Type == "calculation" {
		tolerance := q.Tolerance
		out.Tolerance = &tolerance
	}
	return out
}

func maxScoreOf(qs []ExerciseQuestion) int {
	total := 0
	for _, q := range qs {
		total += q.Marks
	}
	return total
}

// attemptView reads a stored try; a written question's marks come from the learner's self-check.
func attemptView(row dbgen.ExerciseAttempt) (ExerciseAttempt, error) {
	out := ExerciseAttempt{ID: row.ID, Score: int(row.Score), MaxScore: int(row.MaxScore), SubmittedAt: row.SubmittedAt.Time, Thought: row.Thought}
	if row.AskQuestion.Valid {
		out.Ask = &ExerciseAsk{Question: row.AskQuestion.Int64, Kind: row.AskKind}
	}
	if err := json.Unmarshal(row.Answers, &out.Answers); err != nil {
		return out, fmt.Errorf("attempt answers: %w", err)
	}
	if err := json.Unmarshal(row.Results, &out.Results); err != nil {
		return out, fmt.Errorf("attempt results: %w", err)
	}
	if err := json.Unmarshal(row.SelfChecks, &out.SelfChecks); err != nil {
		return out, fmt.Errorf("attempt self-checks: %w", err)
	}
	for i, r := range out.Results {
		if check, ok := out.SelfChecks[key(r.Question)]; ok && r.Correct == nil {
			out.Results[i].Marks = checkMarks(check, r.Max)
		}
	}
	out.Percent = Percent(out.Score, out.MaxScore)
	out.Status = ExerciseStatus(out.Score, out.MaxScore, row.Checked)
	return out, nil
}
