// Package teachergrading serves the Teacher Rapid Speed-Grader (/teach/grading):
// lists a teacher's assignments and student submissions, extracts worked answer steps,
// and persists grades, rubric breakdowns, quick comments, and teacher feedback into
// grading_graderecord + assessments_submission. Works for independent and school teachers.
package teachergrading

import (
	"context"
	"encoding/json"
	"log/slog"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/assignmentwork"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/markassist"
	"github.com/O-Mario88/maple-online-School/api/internal/originality"
	"github.com/O-Mario88/maple-online-School/api/internal/peerreview"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/setpapers"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherscope"
	"github.com/O-Mario88/maple-online-School/api/internal/workband"
	"github.com/O-Mario88/maple-online-School/api/internal/workrubric"
)

const (
	pathGrading      = "/api/v1/teacher/grading/"
	pathSubmissionID = pathGrading + "submissions/{id}/"
	pathDraft        = pathSubmissionID + "draft/"
	pathMarks        = pathSubmissionID + "marks/"
	pathReturn       = pathSubmissionID + "return/"
	pathSuggestion   = pathSubmissionID + "suggestion/"
	pathPaper        = pathSubmissionID + "paper/"
	pathRelease      = pathGrading + "assignments/{id}/release/"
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
	// Bands are what a mark on the open assignment is called, highest first, in the words its learners read.
	Bands []workband.Band `json:"bands,omitempty"`
	// PeerReview is whether the open assignment has learners read each other's work.
	PeerReview bool `json:"peer_review"`
	// Expected is how many learners the open assignment reaches, and NotHandedIn those of them it still waits for.
	Expected    int       `json:"expected,omitempty"`
	NotHandedIn []Learner `json:"not_handed_in,omitempty"`
	// Paper is the past paper the work is, marked answer by answer; null for other work.
	Paper *setpapers.Paper `json:"paper"`
}

type Learner struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

type Counts struct {
	ToGrade int `json:"to_grade"`
	Graded  int `json:"graded"`
	Total   int `json:"total"`
	// Waiting counts every assignment's work to mark, not the open one's alone.
	Waiting int `json:"waiting"`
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
	// Version counts the marks given, 0 before the first; Draft is a mark only the teacher sees until it is released.
	Version int    `json:"version"`
	Draft   *Draft `json:"draft"`
	// Levels are what the teacher set on criteria that assess a learning outcome.
	Levels map[string]string `json:"levels"`
	// Suggestion is the marking assistant's suggestion for the work as it stands, or null. No learner is sent it.
	Suggestion *markassist.View `json:"suggestion"`
	// Returns are the times the work went back for changes, the first one first, each with the work as it was.
	Returns []Return `json:"returns"`
	// Attempts are every time the learner handed the work in, the newest last and the same as the work above.
	Attempts []assignmentwork.Attempt `json:"attempts"`
	// Originality is the wording the work shares with classmates'; null where the teacher didn't ask for it.
	Originality *originality.Result `json:"originality"`
	// PeerReviews are what classmates said about the work, and ReviewsGiven how many this learner wrote.
	PeerReviews  []peerreview.Given `json:"peer_reviews"`
	ReviewsGiven int                `json:"reviews_given"`
}

type GradingResponse struct {
	// Assistant says whether a marking suggestion can be asked for.
	Assistant        bool                `json:"assistant"`
	Assignments      []AssignmentSummary `json:"assignments"`
	ActiveAssignment *AssignmentSummary  `json:"active_assignment"`
	Counts           Counts              `json:"counts"`
	Submissions      []SubmissionItem    `json:"submissions"`
}

type SavedGradeResponse struct {
	SubmissionID  int64             `json:"submission_id"`
	Score         int               `json:"score"`
	Feedback      string            `json:"feedback"`
	RubricScores  map[string]int    `json:"rubric_scores"`
	QuickComments []string          `json:"quick_comments"`
	GradedAt      time.Time         `json:"graded_at"`
	Version       int               `json:"version"`
	Levels        map[string]string `json:"levels"`
}

type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
	assistant   *markassist.Assistant
	askLimit    func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser, askLimit: httpx.RateLimitBy(assistAsks, assistWindow, func(r *http.Request) string {
		return strconv.FormatInt(identity.UserFrom(r.Context()).ID, 10)
	})}
}

// WithAssistant lets teachers ask for marking suggestions. Without one the page marks as before.
func (h *Handler) WithAssistant(a *markassist.Assistant) *Handler {
	h.assistant = a
	return h
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathGrading, h.get)
		r.Put(pathSubmissionID, h.saveGrade)
		r.Put(pathDraft, h.saveDraft)
		r.Delete(pathDraft, h.dropDraft)
		r.With(h.askLimit).Post(pathSuggestion, h.suggest)
		r.Get(pathMarks, h.marks)
		r.Post(pathReturn, h.returnWork)
		r.Post(pathRelease, h.release)
		r.Get(pathPaper, h.paper)
		r.Put(pathPaper+"{n}/", h.markAnswer)
		r.Post(pathPaper+"send/", h.sendPaper)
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

	ids := make([]int64, len(assignments))
	for i, a := range assignments {
		ids[i] = a.ID
	}
	papers, err := setpapers.Of(ctx, h.pool, ids)
	if err != nil {
		failed(w, err)
		return
	}
	for i := range assignments {
		assignments[i].Paper = papers[assignments[i].ID]
	}

	resp := GradingResponse{
		Assistant:   h.assistant.Available(),
		Assignments: assignments,
		Submissions: []SubmissionItem{},
	}
	waiting, err := q.TeacherUngradedStats(ctx, dbgen.TeacherUngradedStatsParams{
		CreatedByID: pgtype.Int8{Int64: user.ID, Valid: true}, WorkspaceSchool: ws.Filter,
	})
	if err != nil {
		failed(w, err)
		return
	}
	resp.Counts.Waiting = int(waiting.Total)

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
	if active.Bands, err = workband.ForWork(ctx, h.pool, active.ID, 0); err != nil {
		failed(w, err)
		return
	}
	if active.PeerReview, err = peerreview.Asked(ctx, h.pool, active.ID); err != nil {
		failed(w, err)
		return
	}
	if active.Expected, active.NotHandedIn, err = awaited(ctx, h.pool, active.ID); err != nil {
		failed(w, err)
		return
	}
	resp.ActiveAssignment = &active

	subRows, err := q.ListAssignmentSubmissionsForGrading(ctx, active.ID)
	if err != nil {
		failed(w, err)
		return
	}

	drafts, err := draftsOf(ctx, h.pool, active.ID)
	if err != nil {
		failed(w, err)
		return
	}
	returned, err := returnsOf(ctx, h.pool, active.ID)
	if err != nil {
		failed(w, err)
		return
	}
	attempts, err := assignmentwork.Attempts(ctx, h.pool, active.ID, 0, assignmentwork.TeacherAttemptPath)
	if err != nil {
		failed(w, err)
		return
	}
	assists, err := markassist.OfAssignment(ctx, q, active.ID)
	if err != nil {
		failed(w, err)
		return
	}
	reviews, wrote, err := peerreview.OfWork(ctx, h.pool, active.ID)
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
		assist := assists[assistRef(sr.ID, sr.AnswersData)]
		if assist != nil {
			if total := assist.Suggestion.Total(); total != nil {
				sr.SuggestedScore = int32(*total)
			}
		}

		status := "needs_review"
		var score *int
		var suggested *int
		if sr.GradeID.Valid {
			status = "graded"
			v := int(math.Round(sr.GradeScore))
			score = &v
			resp.Counts.Graded++
		} else if sr.Status == statusReturned {
			status = statusReturned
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

		levels := map[string]string{}
		if err := json.Unmarshal(sr.RubricLevels, &levels); err != nil {
			slog.Error("teacher grading: read a mark's levels", "err", err)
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
			Version:       int(sr.Version),
			Draft:         drafts[sr.ID],
			Levels:        levels,
			Suggestion:    assist,
			Returns:       append([]Return{}, returned[sr.ID]...),
			Attempts:      append([]assignmentwork.Attempt{}, attempts[sr.ID]...),
			PeerReviews:   append([]peerreview.Given{}, reviews[sr.ID]...),
			ReviewsGiven:  wrote[sr.StudentID],
		})
	}

	if err := compareWording(ctx, h.pool, active.ID, submissions); err != nil {
		failed(w, err)
		return
	}
	resp.Submissions = submissions
	httpx.WriteJSON(w, http.StatusOK, resp)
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
