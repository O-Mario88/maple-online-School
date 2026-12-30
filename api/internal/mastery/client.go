// Package mastery bridges Go's authoritative academic records with Maple's
// Python Academic Intelligence Engine (Part I–J, §28–35).
package mastery

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

const clientTimeout = 4 * time.Second

// Client calls the Python Academic Intelligence HTTP service.
// Python is strictly analytical and never writes to operational Postgres tables.
type Client struct {
	baseURL string
	http    *http.Client
}

// NewClient constructs a Python intelligence client for the given base URL.
func NewClient(baseURL string) *Client {
	return &Client{
		baseURL: strings.TrimRight(strings.TrimSpace(baseURL), "/"),
		http:    &http.Client{Timeout: clientTimeout},
	}
}

// PolicyPayload mirrors maple_intelligence.contracts.MasteryPolicy.
type PolicyPayload struct {
	PolicyID                   string  `json:"policy_id"`
	Version                    int     `json:"version"`
	AssignmentWeight           float64 `json:"assignment_weight"`
	ExerciseWeight             float64 `json:"exercise_weight"`
	PastPaperWeight            float64 `json:"past_paper_weight"`
	AssignmentMasteryThreshold float64 `json:"assignment_mastery_threshold"`
	PastPaperMasteryThreshold  float64 `json:"past_paper_mastery_threshold"`
	OverallMasteryThreshold    float64 `json:"overall_mastery_threshold"`
	RequireFullExercisePass    bool    `json:"require_full_exercise_pass"`
	MinAssignmentMasteryPct    float64 `json:"min_assignment_mastery_pct"`
	MinPastPaperMasteryPct     float64 `json:"min_past_paper_mastery_pct"`
	MinDistinctAssignments     int     `json:"min_distinct_assignments"`
	MinDistinctExercises       int     `json:"min_distinct_exercises"`
	MinDistinctPastPapers      int     `json:"min_distinct_past_papers"`
}

// EvidencePlanPayload defines required assessment denominators for one skill.
type EvidencePlanPayload struct {
	SkillID              string   `json:"skill_id"`
	RequiredAssignments  int      `json:"required_assignments"`
	PublishedAssignments int      `json:"published_assignments"`
	RequiredExercises    int      `json:"required_exercises"`
	PublishedExercises   int      `json:"published_exercises"`
	RequiredPastPapers   int      `json:"required_past_papers"`
	PublishedPastPapers  int      `json:"published_past_papers"`
	RequiresPractical    bool     `json:"requires_practical"`
	RequiresProject      bool     `json:"requires_project"`
	RequiresIntegration  bool     `json:"requires_integration"`
	RequiredOutcomeIDs   []string `json:"required_outcome_ids,omitempty"`
	PolicyVersion        int      `json:"policy_version"`
}

// SkillPayload describes one curriculum Skill Tree node.
type SkillPayload struct {
	SkillID              string               `json:"skill_id"`
	CurriculumID         string               `json:"curriculum_id"`
	CurriculumVersion    string               `json:"curriculum_version"`
	AcademicClass        string               `json:"academic_class"`
	SubjectKey           string               `json:"subject_key"`
	SubjectName          string               `json:"subject_name"`
	Term                 string               `json:"term"`
	TopicID              string               `json:"topic_id"`
	TopicName            string               `json:"topic_name"`
	Subtopic             string               `json:"subtopic"`
	Title                string               `json:"title"`
	Description          string               `json:"description"`
	LearningOutcomeIDs   []string             `json:"learning_outcome_ids,omitempty"`
	SourceReference      string               `json:"source_reference"`
	MapleAuthored        bool                 `json:"maple_authored"`
	PrerequisiteSkillIDs []string             `json:"prerequisite_skill_ids,omitempty"`
	EvidencePlan         *EvidencePlanPayload `json:"evidence_plan,omitempty"`
}

// AssignmentPayload is one normalized assignment evidence record sent to Python.
type AssignmentPayload struct {
	AssignmentID  string   `json:"assignment_id"`
	LearnerID     string   `json:"learner_id"`
	SkillID       string   `json:"skill_id"`
	SubjectKey    string   `json:"subject_key"`
	TopicID       string   `json:"topic_id"`
	Status        string   `json:"status"`
	Marks         *float64 `json:"marks_obtained,omitempty"`
	MaxMarks      *float64 `json:"max_marks,omitempty"`
	Revision      int      `json:"revision"`
	IsRequired    bool     `json:"is_required"`
	ValidlyMarked bool     `json:"validly_marked"`
	AssessedAt    string   `json:"assessed_at,omitempty"`
	OutcomeIDs    []string `json:"outcome_ids,omitempty"` // the outcomes it was on, so a teacher seeing them shown since closes the gap
}

// ExercisePayload is one normalized exercise attempt sent to Python.
type ExercisePayload struct {
	ExerciseID         string   `json:"exercise_id"`
	LearnerID          string   `json:"learner_id"`
	SkillID            string   `json:"skill_id"`
	SubjectKey         string   `json:"subject_key"`
	TopicID            string   `json:"topic_id"`
	QuestionsPresented int      `json:"questions_presented"`
	QuestionsAnswered  int      `json:"questions_answered"`
	CorrectResponses   int      `json:"correct_responses"`
	Revision           int      `json:"revision"`
	IsRequired         bool     `json:"is_required"`
	IsIndependent      bool     `json:"is_independent"`
	Completed          bool     `json:"completed"`
	CompletedAt        string   `json:"completed_at,omitempty"`
	OutcomeIDs         []string `json:"outcome_ids,omitempty"`
}

// PastPaperPayload is one normalized past-paper attempt sent to Python.
type PastPaperPayload struct {
	PaperID            string   `json:"paper_id"`
	LearnerID          string   `json:"learner_id"`
	SkillID            string   `json:"skill_id"`
	SubjectKey         string   `json:"subject_key"`
	TopicID            string   `json:"topic_id"`
	MarksObtained      float64  `json:"marks_obtained"`
	MaxMarks           float64  `json:"max_marks"`
	TopicMarksObtained *float64 `json:"topic_marks_obtained,omitempty"`
	TopicMaxMarks      *float64 `json:"topic_max_marks,omitempty"`
	IsFullPaper        bool     `json:"is_full_paper"`
	PaperSource        string   `json:"paper_source"`
	Revision           int      `json:"revision"`
	IsRequired         bool     `json:"is_required"`
	ValidlyMarked      bool     `json:"validly_marked"`
	Completed          bool     `json:"completed"`
	CompletedAt        string   `json:"completed_at,omitempty"`
}

// PracticalPayload is one teacher-verified practical/AoI/project competency record.
type PracticalPayload struct {
	EvidenceID      string `json:"evidence_id"`
	LearnerID       string `json:"learner_id"`
	SkillID         string `json:"skill_id"`
	SubjectKey      string `json:"subject_key"`
	TopicID         string `json:"topic_id"`
	Kind            string `json:"kind"`
	OutcomeID       string `json:"outcome_id,omitempty"`
	Level           string `json:"level,omitempty"`
	TeacherVerified bool   `json:"teacher_verified"`
	Demonstrated    bool   `json:"demonstrated"`
	AssessedAt      string `json:"assessed_at,omitempty"`
}

// EngagementPayload carries engagement signals (strictly separated from mastery in Python).
type EngagementPayload struct {
	ActiveStudyDays  int `json:"active_study_days"`
	LearningSessions int `json:"learning_sessions"`
	StudyMinutes     int `json:"study_minutes"`
	VideosWatched    int `json:"videos_watched"`
	BooksOpened      int `json:"books_opened"`
	TopicsExplored   int `json:"topics_explored"`
	TotalTopics      int `json:"total_topics"`
}

// EvaluateRequest is sent to Python POST /v1/mastery/evaluate.
type EvaluateRequest struct {
	LearnerID   string              `json:"learner_id"`
	Policy      *PolicyPayload      `json:"policy,omitempty"`
	Skills      []SkillPayload      `json:"skills"`
	Assignments []AssignmentPayload `json:"assignments"`
	Exercises   []ExercisePayload   `json:"exercises"`
	PastPapers  []PastPaperPayload  `json:"past_papers"`
	Practicals  []PracticalPayload  `json:"practicals"`
	Engagement  EngagementPayload   `json:"engagement"`
}

// Evaluate calls Python's deterministic mastery intelligence engine and returns its JSON payload.
func (c *Client) Evaluate(ctx context.Context, req EvaluateRequest) (map[string]any, error) {
	if c == nil || c.baseURL == "" {
		return nil, fmt.Errorf("intelligence engine URL not configured")
	}
	return c.postJSON(ctx, "/v1/mastery/evaluate", req)
}

// DispatchEvent sends one idempotent academic event to Python POST /v1/mastery/events.
func (c *Client) DispatchEvent(ctx context.Context, event map[string]any, skills []SkillPayload) (map[string]any, error) {
	if c == nil || c.baseURL == "" {
		return nil, fmt.Errorf("intelligence engine URL not configured")
	}
	return c.postJSON(ctx, "/v1/mastery/events", map[string]any{"event": event, "skills": skills})
}

// ValidatePolicy asks Python to validate a candidate mastery policy.
func (c *Client) ValidatePolicy(ctx context.Context, policy PolicyPayload) (bool, []string, error) {
	if c == nil || c.baseURL == "" {
		return false, nil, fmt.Errorf("intelligence engine URL not configured")
	}
	raw, err := json.Marshal(policy)
	if err != nil {
		return false, nil, err
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"/v1/mastery/policy/validate", bytes.NewReader(raw))
	if err != nil {
		return false, nil, err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	resp, err := c.http.Do(httpReq)
	if err != nil {
		return false, nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return false, nil, err
	}
	var out struct {
		Valid  bool     `json:"valid"`
		Errors []string `json:"errors"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		return false, nil, fmt.Errorf("decode policy validation: %w", err)
	}
	return out.Valid, out.Errors, nil
}

// statusError is the intelligence service answering with a status that is not success.
type statusError struct {
	path string
	code int
	body string
}

func (e *statusError) Error() string {
	return fmt.Sprintf("intelligence service %s returned %d: %s", e.path, e.code, e.body)
}

func (c *Client) postJSON(ctx context.Context, path string, payload any) (map[string]any, error) {
	raw, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+path, bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	resp, err := c.http.Do(httpReq)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, &statusError{path: path, code: resp.StatusCode, body: strings.TrimSpace(string(body))}
	}
	var out map[string]any
	if err := json.Unmarshal(body, &out); err != nil {
		return nil, fmt.Errorf("decode intelligence response: %w", err)
	}
	return out, nil
}
