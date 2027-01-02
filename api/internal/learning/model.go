// Package learning serves assignments, submissions and grades: the loop where
// a teacher assigns work, a student submits it, the teacher grades it, and the
// student and their parents see the result.
package learning

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/setpapers"
)

var (
	ErrNotFound         = errors.New("not found")
	ErrAlreadySubmitted = errors.New("already submitted")
	ErrScoreTooHigh     = errors.New("score is above the assignment's maximum")
	ErrNeedReason       = errors.New("a mark already given changes only for a reason")
	ErrNotYourClass     = errors.New("not one of the teacher's classes")
	ErrNobodyReached    = errors.New("no learner is in the classes the work is set for")
)

// JSON shapes match the Django serializers so existing clients keep working.
// Decimals are strings with two places, as Django REST Framework sends them.

type Question struct {
	ID            int64           `json:"id"`
	Type          string          `json:"type"`
	Content       string          `json:"content"`
	Marks         string          `json:"marks"`
	Order         int32           `json:"order"`
	Options       json.RawMessage `json:"options"`
	CorrectAnswer *string         `json:"correct_answer,omitempty"` // staff only
}

type Assessment struct {
	ID           int64     `json:"id"`
	Title        string    `json:"title"`
	Instructions string    `json:"instructions"`
	Type         string    `json:"type"`
	Source       string    `json:"source"`
	MaxScore     string    `json:"max_score"`
	IsPublished  bool      `json:"is_published"`
	CreatedAt    time.Time `json:"created_at"`
	CreatedBy    *int64    `json:"created_by"`
	TargetGroup  *int64    `json:"target_group"`
	Term         *int64    `json:"term"`
	Topic        *int64    `json:"topic"`
	Window       *int64    `json:"window"`
	// DueAt is when the work is due; null for open-ended work.
	DueAt         *time.Time      `json:"due_at"`
	BuilderConfig json.RawMessage `json:"builder_config,omitempty"`
	Questions     []Question      `json:"questions"`
	// Paper is the past paper the work is, with how it is taken and when it opens; null for other work.
	Paper *setpapers.Paper `json:"paper"`
	// LearnersReached is how many learners newly published work reaches, each counted once.
	LearnersReached *int64 `json:"learners_reached,omitempty"`
	// WithdrawnAt is when its teacher took set work back; null for a draft and for work that is set.
	WithdrawnAt *time.Time `json:"withdrawn_at"`
	// ModelAnswer is the answer its teacher would give, sent only to staff; a learner reads it with their released mark.
	ModelAnswer string `json:"model_answer,omitempty"`
	// TimeLimitMinutes is how long a learner has once they start; null for work with no limit.
	TimeLimitMinutes *int `json:"time_limit_minutes"`
	// OriginalityCheck is whether the learners' wording is compared for their teacher. Only staff are sent it.
	OriginalityCheck bool `json:"originality_check,omitempty"`
	// PeerReview is whether learners read each other's work, without names, once it is due.
	PeerReview bool `json:"peer_review"`
}

type Submission struct {
	ID          int64           `json:"id"`
	Assessment  int64           `json:"assessment"`
	Student     int64           `json:"student"`
	Status      string          `json:"status"`
	SubmittedAt *time.Time      `json:"submitted_at"`
	AnswersData json.RawMessage `json:"answers_data"`
	TotalScore  *string         `json:"total_score"`
	// Extra context for the apps; Django didn't send these.
	AssessmentTitle string `json:"assessment_title,omitempty"`
	StudentName     string `json:"student_name,omitempty"`
}

type Grade struct {
	ID              int64     `json:"id"`
	Submission      int64     `json:"submission"`
	Score           string    `json:"score"`
	TeacherFeedback *string   `json:"teacher_feedback"`
	GradedAt        time.Time `json:"graded_at"`
	// Extra context for the apps; Django didn't send these.
	Assessment      int64  `json:"assessment,omitempty"`
	AssessmentTitle string `json:"assessment_title,omitempty"`
	MaxScore        string `json:"max_score,omitempty"`
	Student         int64  `json:"student,omitempty"`
	StudentName     string `json:"student_name,omitempty"`
}

// NewAssessment is what a teacher sends to create an assignment.
type NewAssessment struct {
	Title         string
	Instructions  string
	Type          string
	MaxScore      float64
	IsPublished   bool
	CreatedBy     int64
	DueAt         *time.Time
	BuilderConfig json.RawMessage
	// Spaces are the teacher's class spaces the work is set for (builder_config.class_ids).
	Spaces []int64
	// SchoolClasses are the teacher's school classes the work is set for (builder_config.school_class_ids).
	SchoolClasses []int64
	// Alignment is the work's topic, outcomes and rubric (builder_config.curriculum and .rubric).
	Alignment Alignment
	// Paper is the past paper to set, null for other work. Its marks, minutes and rubric come from the paper.
	Paper *setpapers.Paper
	// Attached are the library items that go with the work (builder_config.attachments).
	Attached []string
	// ModelAnswer is the answer the teacher would give; "" for none.
	ModelAnswer string
	// TimeLimit is how many minutes a learner has once they start; nil for no limit.
	TimeLimit *int
	// OriginalityCheck compares the learners' wording for the teacher.
	OriginalityCheck bool
	// PeerReview has learners read each other's work once it is due.
	PeerReview bool
}

// config is how the work was built, as the database keeps it.
func (in NewAssessment) config() json.RawMessage {
	if len(in.BuilderConfig) == 0 {
		return json.RawMessage(`{}`)
	}
	return in.BuilderConfig
}

// ---- decimals ---------------------------------------------------------------

const maxDecimal = 999.99 // numeric(5,2)

// parseScore accepts "85", "85.5" or a JSON number and returns it rounded to cents.
func parseScore(raw json.RawMessage) (float64, error) {
	s := strings.Trim(strings.TrimSpace(string(raw)), `"`)
	f, err := strconv.ParseFloat(s, 64)
	if err != nil || math.IsNaN(f) || math.IsInf(f, 0) {
		return 0, fmt.Errorf("must be a number")
	}
	f = math.Round(f*100) / 100
	if f < 0 || f > maxDecimal {
		return 0, fmt.Errorf("must be between 0 and %.2f", maxDecimal)
	}
	return f, nil
}

func toNumeric(f float64) (pgtype.Numeric, error) {
	var n pgtype.Numeric
	if err := n.Scan(strconv.FormatFloat(f, 'f', 2, 64)); err != nil {
		return n, fmt.Errorf("convert decimal: %w", err)
	}
	return n, nil
}

func fromNumeric(n pgtype.Numeric) float64 {
	f, err := n.Float64Value()
	if err != nil || !f.Valid {
		return 0
	}
	return f.Float64
}

func decimalString(n pgtype.Numeric) string {
	return strconv.FormatFloat(fromNumeric(n), 'f', 2, 64)
}

func optionalDecimal(n pgtype.Numeric) *string {
	if !n.Valid {
		return nil
	}
	s := decimalString(n)
	return &s
}

func optionalID(v pgtype.Int8) *int64 {
	if !v.Valid {
		return nil
	}
	return &v.Int64
}

func optionalTime(v pgtype.Timestamptz) *time.Time {
	if !v.Valid {
		return nil
	}
	return &v.Time
}

func optionalText(v pgtype.Text) *string {
	if !v.Valid {
		return nil
	}
	return &v.String
}
