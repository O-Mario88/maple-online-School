// Package teachergrading serves the Teacher Rapid Speed-Grader (/teach/grading):
// lists a teacher's assignments and student submissions, extracts worked answer steps,
// and persists grades, rubric breakdowns, quick comments, and teacher feedback into
// grading_graderecord + assessments_submission. Works for independent and school teachers.
package teachergrading

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/assignmentwork"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherscope"
	"github.com/O-Mario88/maple-online-School/api/internal/worknotes"
	"github.com/O-Mario88/maple-online-School/api/internal/workrubric"
)

const (
	pathGrading      = "/api/v1/teacher/grading/"
	pathSubmissionID = pathGrading + "submissions/{id}/"
)

type AssignmentSummary struct {
	ID               int64      `json:"id"`
	Title            string     `json:"title"`
	Instructions     string     `json:"instructions"`
	MaxScore         int        `json:"max_score"`
	DueAt            *time.Time `json:"due_at"`
	TotalSubmissions int        `json:"total_submissions"`
	GradedCount      int        `json:"graded_count"`
	// Rubric is what the teacher wrote for the work, on the open assignment only; empty where they wrote none.
	Rubric []workrubric.Line `json:"rubric,omitempty"`
}

type Counts struct {
	ToGrade int `json:"to_grade"`
	Graded  int `json:"graded"`
	Total   int `json:"total"`
}

type AnswerStep struct {
	Question  string `json:"question"`
	Working   string `json:"working"`
	Answer    string `json:"answer"`
	Highlight string `json:"highlight"`
}

type SubmissionItem struct {
	ID           int64      `json:"id"`
	AssessmentID int64      `json:"assessment_id"`
	StudentID    int64      `json:"student_id"`
	StudentName  string     `json:"student_name"`
	StudentEmail string     `json:"student_email"`
	AvatarURL    string     `json:"avatar_url"`
	Status       string     `json:"status"`
	SubmittedAt  *time.Time `json:"submitted_at"`
	Filename     string     `json:"filename"`
	AnswerText   string     `json:"answer_text"`
	// Solution and FinalAnswer are the learner's typed work with its marks (internal/solutiontext), and Files what they
	// handed in: the solution as a document, their scanned pages, uploads and recording.
	Solution      string                `json:"solution"`
	FinalAnswer   string                `json:"final_answer"`
	Graph         string                `json:"graph"` // the picture the typed work shows
	Code          string                `json:"code"`
	CodeLanguage  string                `json:"code_language"`
	Files         []assignmentwork.File `json:"files"`
	Steps         []AnswerStep          `json:"steps"`
	Score         *int                  `json:"score"`
	Suggested     *int                  `json:"suggested_score"`
	MaxScore      int                   `json:"max_score"`
	Feedback      string                `json:"feedback"`
	GradedAt      *time.Time            `json:"graded_at"`
	RubricScores  map[string]int        `json:"rubric_scores"`
	QuickComments []string              `json:"quick_comments"`
}

type GradingResponse struct {
	Assignments      []AssignmentSummary `json:"assignments"`
	ActiveAssignment *AssignmentSummary  `json:"active_assignment"`
	Counts           Counts              `json:"counts"`
	Submissions      []SubmissionItem    `json:"submissions"`
}

type SavedGradeResponse struct {
	SubmissionID  int64          `json:"submission_id"`
	Score         int            `json:"score"`
	Feedback      string         `json:"feedback"`
	RubricScores  map[string]int `json:"rubric_scores"`
	QuickComments []string       `json:"quick_comments"`
	GradedAt      time.Time      `json:"graded_at"`
}

type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathGrading, h.get)
		r.Put(pathSubmissionID, h.saveGrade)
	})
}

func (h *Handler) authorizeTeacher(ctx context.Context, w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	user := identity.UserFrom(r.Context())
	if user.Role == "teacher" {
		return user, true
	}
	hasSchool, err := dbgen.New(h.pool).TeacherHasActiveSchool(ctx, dbgen.TeacherHasActiveSchoolParams{
		UserID:     user.ID,
		StaffRoles: roles.Staff,
	})
	if err != nil {
		failed(w, err)
		return identity.User{}, false
	}
	if !hasSchool {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only teachers can mark assignments.")
		return identity.User{}, false
	}
	return user, true
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	q := dbgen.New(h.pool)
	ws, ok := teacherscope.ResolveOrWrite(ctx, q, w, r, user)
	if !ok {
		return
	}
	aRows, err := q.ListTeacherGradingAssignments(ctx, dbgen.ListTeacherGradingAssignmentsParams{
		CreatedByID: pgtype.Int8{Int64: user.ID, Valid: true}, WorkspaceSchool: ws.Filter,
	})
	if err != nil {
		failed(w, err)
		return
	}

	assignments := make([]AssignmentSummary, 0, len(aRows))
	for _, a := range aRows {
		var due *time.Time
		if a.DueAt.Valid {
			t := a.DueAt.Time
			due = &t
		}
		maxScore := int(math.Round(a.MaxScore))
		if maxScore <= 0 {
			maxScore = 100
		}
		assignments = append(assignments, AssignmentSummary{
			ID:               a.ID,
			Title:            a.Title,
			Instructions:     a.Instructions,
			MaxScore:         maxScore,
			DueAt:            due,
			TotalSubmissions: int(a.TotalSubmissions),
			GradedCount:      int(a.GradedCount),
		})
	}

	resp := GradingResponse{
		Assignments: assignments,
		Submissions: []SubmissionItem{},
	}

	if len(assignments) == 0 {
		httpx.WriteJSON(w, http.StatusOK, resp)
		return
	}

	activeIdx := 0
	if raw := strings.TrimSpace(r.URL.Query().Get("assignment")); raw != "" {
		wantID, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || wantID <= 0 {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Invalid assignment id.")
			return
		}
		found := -1
		for i, a := range assignments {
			if a.ID == wantID {
				found = i
				break
			}
		}
		if found < 0 {
			httpx.WriteError(w, http.StatusNotFound, "not_found", "Assignment not found.")
			return
		}
		activeIdx = found
	} else {
		// Default to the assignment with the most submissions waiting if available.
		bestScore := -1
		for i, a := range assignments {
			weight := (a.TotalSubmissions-a.GradedCount)*10 + a.TotalSubmissions
			if weight > bestScore {
				bestScore = weight
				activeIdx = i
			}
		}
	}

	active := assignments[activeIdx]
	if active.Rubric, err = workrubric.Of(ctx, h.pool, active.ID); err != nil {
		failed(w, err)
		return
	}
	resp.ActiveAssignment = &active

	subRows, err := q.ListAssignmentSubmissionsForGrading(ctx, active.ID)
	if err != nil {
		failed(w, err)
		return
	}

	submissions := make([]SubmissionItem, 0, len(subRows))
	for _, sr := range subRows {
		name := strings.TrimSpace(sr.StudentName)
		if name == "" {
			name = sr.StudentEmail
		}
		var submittedAt, gradedAt *time.Time
		if sr.SubmittedAt.Valid {
			t := sr.SubmittedAt.Time
			submittedAt = &t
		}
		if sr.GradedAt.Valid {
			t := sr.GradedAt.Time
			gradedAt = &t
		}

		parsed := parseAnswersData(sr.AnswersData)

		status := "needs_review"
		var score *int
		var suggested *int
		if sr.GradeID.Valid {
			status = "graded"
			v := int(math.Round(sr.GradeScore))
			score = &v
			resp.Counts.Graded++
		} else {
			resp.Counts.ToGrade++
			// Only the server's own record makes work "AI scored"; nothing the hand-in says about itself does.
			if sr.SuggestedScore >= 0 {
				status = "ai_scored"
				v, shown := int(sr.SuggestedScore), int(sr.SuggestedScore)
				suggested, score = &v, &shown
			} else if sr.TotalScore >= 0 {
				v := int(math.Round(sr.TotalScore))
				suggested = &v
			}
		}
		resp.Counts.Total++

		rubric := map[string]int{}
		_ = json.Unmarshal(sr.RubricScores, &rubric)
		if rubric == nil {
			rubric = map[string]int{}
		}
		quick := []string{}
		_ = json.Unmarshal(sr.QuickComments, &quick)
		if quick == nil {
			quick = []string{}
		}

		avatarURL := ""
		if parsed.avatarKey != "" {
			avatarURL = site.AssetPrefix + strings.TrimPrefix(parsed.avatarKey, "/")
		}

		submissions = append(submissions, SubmissionItem{
			ID:            sr.ID,
			AssessmentID:  sr.AssessmentID,
			StudentID:     sr.StudentID,
			StudentName:   name,
			StudentEmail:  sr.StudentEmail,
			AvatarURL:     avatarURL,
			Status:        status,
			SubmittedAt:   submittedAt,
			Filename:      parsed.filename,
			AnswerText:    parsed.answerText,
			Solution:      parsed.solution,
			FinalAnswer:   parsed.finalAnswer,
			Graph:         parsed.graph,
			Code:          parsed.code,
			CodeLanguage:  parsed.codeLanguage,
			Files:         assignmentwork.SubmittedFiles(sr.ID, parsed.files),
			Steps:         parsed.steps,
			Score:         score,
			Suggested:     suggested,
			MaxScore:      active.MaxScore,
			Feedback:      sr.TeacherFeedback,
			GradedAt:      gradedAt,
			RubricScores:  rubric,
			QuickComments: quick,
		})
	}

	resp.Submissions = submissions
	httpx.WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) saveGrade(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	subID, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || subID <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Invalid submission id.")
		return
	}
	var in struct {
		Score         int            `json:"score"`
		Feedback      string         `json:"feedback"`
		RubricScores  map[string]int `json:"rubric_scores"`
		QuickComments []string       `json:"quick_comments"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Invalid grade payload.")
		return
	}

	q := dbgen.New(h.pool)
	ws, ok := teacherscope.ResolveOrWrite(ctx, q, w, r, user)
	if !ok {
		return
	}
	sub, err := q.GetSubmissionForTeacherGrading(ctx, dbgen.GetSubmissionForTeacherGradingParams{
		ID:              subID,
		CreatedByID:     pgtype.Int8{Int64: user.ID, Valid: true},
		WorkspaceSchool: ws.Filter,
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.WriteError(w, http.StatusNotFound, "not_found", "Submission not found.")
			return
		}
		failed(w, err)
		return
	}
	maxScore := int(math.Round(sub.MaxScore))
	if maxScore <= 0 {
		maxScore = 100
	}
	if in.Score < 0 || in.Score > maxScore {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("Score must be between 0 and %d.", maxScore))
		return
	}

	if len(in.RubricScores) > 0 {
		fits, err := h.fitsRubric(ctx, sub.AssessmentID, subID, in.RubricScores, in.Score)
		if err != nil {
			failed(w, err)
			return
		}
		if !fits {
			httpx.WriteError(w, http.StatusBadRequest, "rubric", "These marks do not fit the assignment’s rubric. Reload the page and mark it again.")
			return
		}
	}

	feedback := strings.TrimSpace(in.Feedback)
	if len(feedback) > 5000 {
		feedback = feedback[:5000]
	}
	if in.RubricScores == nil {
		in.RubricScores = map[string]int{}
	}
	if in.QuickComments == nil {
		in.QuickComments = []string{}
	}
	rubricJSON, _ := json.Marshal(in.RubricScores)
	quickJSON, _ := json.Marshal(in.QuickComments)

	var numScore pgtype.Numeric
	if err := numScore.Scan(strconv.Itoa(in.Score)); err != nil {
		failed(w, err)
		return
	}

	var saved SavedGradeResponse
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		tq := dbgen.New(tx)
		before, err := worknotes.MarkBefore(ctx, tq, subID)
		if err != nil {
			return err
		}
		row, err := tq.UpsertTeacherGradeRecord(ctx, dbgen.UpsertTeacherGradeRecordParams{
			SubmissionID:    subID,
			Score:           numScore,
			TeacherFeedback: pgtype.Text{String: feedback, Valid: true},
			RubricScores:    rubricJSON,
			QuickComments:   quickJSON,
		})
		if err != nil {
			return fmt.Errorf("upsert grade record: %w", err)
		}
		if err := tq.MarkTeacherSubmissionGraded(ctx, dbgen.MarkTeacherSubmissionGradedParams{
			ID:         subID,
			TotalScore: numScore,
		}); err != nil {
			return fmt.Errorf("mark submission graded: %w", err)
		}
		var studentID int64
		var topicID, subjectID pgtype.Int8
		if err := tx.QueryRow(ctx, `
			SELECT s.student_id, a.topic_id, t.subject_id
			  FROM assessments_submission s
			  JOIN assessments_assessment a ON a.id = s.assessment_id
			  LEFT JOIN curriculum_topic t ON t.id = a.topic_id
			 WHERE s.id = $1`, subID).Scan(&studentID, &topicID, &subjectID); err == nil && studentID > 0 {
			subKey := ""
			skillCode := ""
			if subjectID.Valid && subjectID.Int64 > 0 {
				subKey = fmt.Sprintf("subject-%d", subjectID.Int64)
				if topicID.Valid && topicID.Int64 > 0 {
					skillCode = fmt.Sprintf("skill-%s-t%d", subKey, topicID.Int64)
				}
			}
			payloadJSON, _ := json.Marshal(map[string]any{
				"submission_id": subID,
				"assessment_id": sub.AssessmentID,
				"score":         in.Score,
				"max_score":     maxScore,
				"graded_by":     user.ID,
			})
			evID := fmt.Sprintf("grade-sub-%d", subID)
			_, _ = tx.Exec(ctx, `
				INSERT INTO analytics_processing_events (
					event_id, event_type, learner_id, assessment_id, skill_code, subject_key,
					revision, payload, status, occurred_at
				) VALUES ($1, 'assignment_graded', $2, $3, $4, $5, 1, $6::jsonb, 'pending', now())
				ON CONFLICT (event_id) DO UPDATE SET
					revision    = analytics_processing_events.revision + 1,
					payload     = EXCLUDED.payload,
					status      = 'pending',
					attempts    = 0,
					last_error  = '',
					occurred_at = now()
			`, evID, studentID, strconv.FormatInt(sub.AssessmentID, 10), skillCode, subKey, string(payloadJSON))
		}
		saved = SavedGradeResponse{
			SubmissionID:  row.SubmissionID,
			Score:         int(math.Round(row.Score)),
			Feedback:      row.TeacherFeedback,
			RubricScores:  in.RubricScores,
			QuickComments: in.QuickComments,
			GradedAt:      row.GradedAt.Time,
		}
		return worknotes.Marked(ctx, tq, subID, before, float64(in.Score))
	})
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, saved)
}

// fitsRubric says whether marks fit the rubric the teacher wrote for the work. Work already marked under one of Maple's
// own rubrics, before the teacher's was kept, may still be corrected under those criteria; nothing else may use them.
func (h *Handler) fitsRubric(ctx context.Context, assessment, submission int64, scores map[string]int, total int) (bool, error) {
	lines, err := workrubric.Of(ctx, h.pool, assessment)
	if err != nil {
		return false, err
	}
	if workrubric.Given(scores) {
		return workrubric.Fits(lines, scores, total), nil
	}
	if len(lines) == 0 {
		return true, nil
	}
	keys := make([]string, 0, len(scores))
	for k := range scores {
		keys = append(keys, k)
	}
	var before bool
	if err := h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM grading_graderecord WHERE submission_id = $1 AND rubric_scores ?& $2::text[])`,
		submission, keys).Scan(&before); err != nil {
		return false, fmt.Errorf("read the marks given before: %w", err)
	}
	return before, nil
}

type parsedAnswer struct {
	answerText   string
	filename     string
	avatarKey    string
	steps        []AnswerStep
	solution     string
	finalAnswer  string
	graph, code  string
	codeLanguage string
	files        []assignmentwork.File
}

func parseAnswersData(raw []byte) parsedAnswer {
	out := parsedAnswer{steps: []AnswerStep{}}
	if len(raw) == 0 {
		return out
	}
	var m map[string]json.RawMessage
	if err := json.Unmarshal(raw, &m); err != nil {
		return out
	}
	str := func(key string) string {
		v, ok := m[key]
		if !ok {
			return ""
		}
		var s string
		if json.Unmarshal(v, &s) == nil {
			return strings.TrimSpace(s)
		}
		return ""
	}
	for _, k := range []string{"essay", "text", "answer", "work", "body"} {
		if s := str(k); s != "" {
			out.answerText = s
			break
		}
	}
	out.filename = str("filename")
	out.avatarKey = str("avatar_key")
	out.solution, out.finalAnswer, out.graph = str("solution"), str("final_answer"), str("graph")
	out.code, out.codeLanguage = str("code"), str("code_language")
	if rawFiles, ok := m["files"]; ok {
		if err := json.Unmarshal(rawFiles, &out.files); err != nil {
			slog.Error("teacher grading: read a hand-in's files", "err", err)
		}
	}
	if rawSteps, ok := m["steps"]; ok {
		var steps []AnswerStep
		if json.Unmarshal(rawSteps, &steps) == nil && len(steps) > 0 {
			out.steps = steps
		}
	}
	return out
}

func failed(w http.ResponseWriter, err error) {
	slog.Error("teacher grading error", "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not complete that request.")
}
