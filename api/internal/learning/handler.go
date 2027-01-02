package learning

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/activities"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerwork"
	"github.com/O-Mario88/maple-online-School/api/internal/setpapers"
	"github.com/O-Mario88/maple-online-School/api/internal/workattach"
)

// Paging is one page of a list.
type Paging = httpx.Page

const (
	maxTitle        = 255
	maxInstructions = 20_000
	maxModelAnswer  = 10_000
	// The shortest and longest time work can be given, in minutes, as the database holds them.
	minTimeLimit = 5
	maxTimeLimit = 300
	maxFeedback  = 5_000
	maxReason    = 500
)

// Store is what the handler needs from the database.
type Store interface {
	Scope(ctx context.Context, userID int64) (Scope, error)
	ListAssessments(ctx context.Context, sc Scope, publishedOnly, withAnswers, mineOnly bool, page Paging) ([]Assessment, int64, error)
	GetAssessment(ctx context.Context, sc Scope, id int64, publishedOnly, withAnswers bool) (Assessment, error)
	CreateAssessment(ctx context.Context, in NewAssessment) (Assessment, error)
	UpdateAssessment(ctx context.Context, id int64, in NewAssessment) (Assessment, error)
	Withdraw(ctx context.Context, author, id int64, reason string) error
	DeleteDraft(ctx context.Context, author, id int64) error
	ListStudentSubmissions(ctx context.Context, studentID int64, page Paging) ([]Submission, int64, error)
	ListStaffSubmissions(ctx context.Context, sc Scope, page Paging) ([]Submission, int64, error)
	Submit(ctx context.Context, a Assessment, studentID int64, answers map[string]json.RawMessage) (Submission, error)
	ListStudentGrades(ctx context.Context, students []int64, page Paging) ([]Grade, int64, error)
	ListStaffGrades(ctx context.Context, sc Scope, page Paging) ([]Grade, int64, error)
	Attachable(ctx context.Context, teacher int64, at workattach.Place) ([]workattach.Choice, error)
	Grade(ctx context.Context, sc Scope, submissionID int64, score float64, feedback *string, reason string) (Grade, bool, error)
}

// Handler serves /api/v1/assessments/{assessment,submission}/ and /api/v1/grading/records/.
type Handler struct {
	store       Store
	family      identity.ProfileReader
	requireUser func(http.Handler) http.Handler
}

// NewHandler wires the routes. requireUser authenticates each request.
func NewHandler(store Store, family identity.ProfileReader, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{store: store, family: family, requireUser: requireUser}
}

// Mount registers the routes. Other methods on these paths get 405.
func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get("/api/v1/assessments/assessment/", h.listAssessments)
		r.Post("/api/v1/assessments/assessment/", h.createAssessment)
		r.Get("/api/v1/assessments/assessment/{id}/", h.getAssessment)
		r.Patch("/api/v1/assessments/assessment/{id}/", h.updateAssessment)
		r.Delete("/api/v1/assessments/assessment/{id}/", h.deleteDraft)
		r.Post("/api/v1/assessments/assessment/{id}/withdraw/", h.withdraw)
		r.Get("/api/v1/assessments/attachments/", h.attachable)
		r.Get("/api/v1/assessments/submission/", h.listSubmissions)
		r.Post("/api/v1/assessments/submission/", h.submit)
		r.Get("/api/v1/grading/records/", h.listGrades)
		r.Post("/api/v1/grading/records/", h.grade)
	})
	for _, prefix := range []string{"/api/v1/assessments/assessment/", "/api/v1/assessments/submission/", "/api/v1/grading/records/"} {
		r.HandleFunc(prefix+"*", notAllowed)
	}
}

func notAllowed(w http.ResponseWriter, _ *http.Request) {
	httpx.WriteError(w, http.StatusMethodNotAllowed, "method_not_allowed", "This action isn't available.")
}

// scope loads the signed-in person and the schools they can act in.
func (h *Handler) scope(w http.ResponseWriter, r *http.Request) (identity.User, Scope, bool) {
	user := identity.UserFrom(r.Context())
	sc, err := h.store.Scope(r.Context(), user.ID)
	if err != nil {
		serverError(w, "load scope", err)
		return user, Scope{}, false
	}
	if sc.IsStaff() {
		return user, sc, true
	}
	sc.Learners = []int64{user.ID}
	if user.Role == "parent" {
		kids, allowed := h.childrenFor(w, r, user.ID)
		if !allowed {
			return user, Scope{}, false
		}
		sc.Learners = kids
	}
	return user, sc, true
}

// ---- assignments --------------------------------------------------------------

func (h *Handler) listAssessments(w http.ResponseWriter, r *http.Request) {
	_, sc, ok := h.scope(w, r)
	if !ok {
		return
	}
	page := httpx.ParsePage(r)
	// ?mine=1 keeps a teacher's list to the work they set themselves (their Assignments page).
	mine := sc.IsStaff() && r.URL.Query().Get("mine") == "1"
	list, count, err := h.store.ListAssessments(r.Context(), sc, !sc.IsStaff(), sc.IsStaff(), mine, page)
	if err != nil {
		serverError(w, "list assignments", err)
		return
	}
	httpx.WritePage(w, r, page, count, list)
}

func (h *Handler) getAssessment(w http.ResponseWriter, r *http.Request) {
	_, sc, ok := h.scope(w, r)
	if !ok {
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		writeNotFound(w)
		return
	}
	a, err := h.store.GetAssessment(r.Context(), sc, id, !sc.IsStaff(), sc.IsStaff())
	if errors.Is(err, ErrNotFound) {
		writeNotFound(w)
		return
	}
	if err != nil {
		serverError(w, "get assignment", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, a)
}

type createAssessmentRequest struct {
	Title        string          `json:"title"`
	Instructions string          `json:"instructions"`
	Type         string          `json:"type"`
	MaxScore     json.RawMessage `json:"max_score"`
	IsPublished  bool            `json:"is_published"`
	// DueAt is optional; when given it must be an RFC 3339 time that hasn't passed.
	DueAt *string `json:"due_at"`
	// BuilderConfig holds optional format, rubric criteria, target classes, and delivery settings.
	BuilderConfig json.RawMessage `json:"builder_config"`
	// ModelAnswer stands apart from the builder config, which learners are sent with the work.
	ModelAnswer string `json:"model_answer"`
	// TimeLimit is the minutes a learner has once they start; left out or null, there is no limit.
	TimeLimit *int `json:"time_limit_minutes"`
	// OriginalityCheck shows the teacher the wording learners share.
	OriginalityCheck bool `json:"originality_check"`
	// PeerReview has learners read each other's work once it is due, so the work needs a due time.
	PeerReview bool `json:"peer_review"`
	// Paper sets a past paper: which one, whether it is taken in its own minutes, and when it opens. It closes at due_at.
	Paper *struct {
		ID      int64      `json:"id"`
		Timed   bool       `json:"timed"`
		OpensAt *time.Time `json:"opens_at"`
	} `json:"paper"`
	// Accepted for compatibility with the Django API and ignored.
	Source json.RawMessage `json:"source"`
}

var assessmentTypes = map[string]bool{"assignment": true, "quiz": true, "test": true, "exam": true, "exercise": true}

func (h *Handler) createAssessment(w http.ResponseWriter, r *http.Request) {
	user, sc, ok := h.scope(w, r)
	if !ok {
		return
	}
	if !sc.IsStaff() {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only teachers can create assignments.")
		return
	}
	var req createAssessmentRequest
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	in, problem := validateAssessment(req, user.ID, time.Now())
	if problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
		return
	}
	a, err := h.store.CreateAssessment(r.Context(), in)
	if err != nil {
		writeWorkError(w, "create assignment", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, a)
}

// attachable lists what the teacher can attach to work, for ?class_level= and ?subject= when they are chosen.
func (h *Handler) attachable(w http.ResponseWriter, r *http.Request) {
	user, sc, ok := h.scope(w, r)
	if !ok {
		return
	}
	if !sc.IsStaff() {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only teachers can create assignments.")
		return
	}
	at := workattach.Place{Level: queryID(r, "class_level"), Subject: queryID(r, "subject")}
	list, err := h.store.Attachable(r.Context(), user.ID, at)
	if err != nil {
		serverError(w, "list attachments", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": list})
}

// queryID is a number in the address, or zero when there isn't one.
func queryID(r *http.Request, name string) int64 {
	id, err := strconv.ParseInt(r.URL.Query().Get(name), 10, 64)
	if err != nil || id < 0 {
		return 0
	}
	return id
}

// validateAssessment reads the work as sent. A due time before now is refused.
func validateAssessment(req createAssessmentRequest, author int64, now time.Time) (NewAssessment, string) {
	title := strings.TrimSpace(req.Title)
	instructions := strings.TrimSpace(req.Instructions)
	answer := strings.TrimSpace(req.ModelAnswer)
	kind := strings.TrimSpace(req.Type)
	if kind == "" {
		kind = "assignment"
	}
	switch {
	case title == "" || len(title) > maxTitle:
		return NewAssessment{}, "A title of up to 255 characters is required."
	case instructions == "" && req.Paper == nil || len(instructions) > maxInstructions:
		return NewAssessment{}, "Instructions are required (up to 20,000 characters)."
	case utf8.RuneCountInString(answer) > maxModelAnswer:
		return NewAssessment{}, "Keep the model answer under 10,000 characters."
	case req.TimeLimit != nil && (*req.TimeLimit < minTimeLimit || *req.TimeLimit > maxTimeLimit):
		return NewAssessment{}, "A time limit is between 5 minutes and 5 hours."
	case req.TimeLimit != nil && req.Paper != nil:
		return NewAssessment{}, "A past paper is timed by its own minutes."
	case req.PeerReview && req.IsPublished && req.DueAt == nil:
		return NewAssessment{}, "Peer review opens at the due time. Give the work a due date."
	case req.PeerReview && req.Paper != nil:
		return NewAssessment{}, "Learners don't review each other's past papers."
	case !assessmentTypes[kind]:
		return NewAssessment{}, "Type must be assignment, quiz, test, exam or exercise."
	}
	maxScore := 100.0
	if len(req.MaxScore) > 0 {
		v, err := parseScore(req.MaxScore)
		if err != nil || v <= 0 {
			return NewAssessment{}, "Maximum score must be a number above 0."
		}
		maxScore = v
	}
	due, problem := parseDue(req.DueAt, now)
	if problem != "" {
		return NewAssessment{}, problem
	}
	var cfg json.RawMessage
	var spaces, schoolClasses []int64
	var aligned Alignment
	var attached []string
	if len(req.BuilderConfig) > 0 && string(req.BuilderConfig) != "null" {
		var obj map[string]any
		if err := json.Unmarshal(req.BuilderConfig, &obj); err != nil {
			return NewAssessment{}, "Builder configuration must be a valid JSON object."
		}
		cfg = req.BuilderConfig
		var problem string
		if spaces, schoolClasses, problem = chosenClasses(req.BuilderConfig); problem != "" {
			return NewAssessment{}, problem
		}
		if problem := chosenSupport(req.BuilderConfig); problem != "" {
			return NewAssessment{}, problem
		}
		if attached, problem = workattach.Read(req.BuilderConfig); problem != "" {
			return NewAssessment{}, problem
		}
		if aligned, problem = chosenAlignment(req.BuilderConfig); problem != "" {
			return NewAssessment{}, problem
		}
	}
	var paper *setpapers.Paper
	if req.Paper != nil {
		paper, aligned = &setpapers.Paper{ID: req.Paper.ID, Timed: req.Paper.Timed, OpensAt: req.Paper.OpensAt}, Alignment{}
	}
	return NewAssessment{Paper: paper, Title: title, Instructions: instructions, Type: kind, MaxScore: maxScore, IsPublished: req.IsPublished,
		CreatedBy: author, DueAt: due, BuilderConfig: cfg, Spaces: spaces, SchoolClasses: schoolClasses, Alignment: aligned, Attached: attached,
		ModelAnswer: answer, TimeLimit: req.TimeLimit, OriginalityCheck: req.OriginalityCheck, PeerReview: req.PeerReview}, ""
}

// maxClasses bounds how many classes one piece of work can be set for.
const maxClasses = 50

// chosenClasses reads the classes the work is set for: class spaces from builder_config.class_ids and school classes
// from builder_config.school_class_ids, once each.
func chosenClasses(cfg json.RawMessage) (spaces, schoolClasses []int64, problem string) {
	const badList = "Classes must be a list of class ids."
	var body struct {
		ClassIDs       []int64 `json:"class_ids"`
		SchoolClassIDs []int64 `json:"school_class_ids"`
	}
	if err := json.Unmarshal(cfg, &body); err != nil {
		return nil, nil, badList
	}
	spaces, okSpaces := distinctIDs(body.ClassIDs)
	schoolClasses, okClasses := distinctIDs(body.SchoolClassIDs)
	if !okSpaces || !okClasses {
		return nil, nil, badList
	}
	if len(spaces)+len(schoolClasses) > maxClasses {
		return nil, nil, "Set work for at most 50 classes at a time."
	}
	return spaces, schoolClasses, ""
}

// chosenSupport checks the learning framework's support for the work (builder_config.guidance), by the same rules as an
// activity's. Work without it asks for no steps.
func chosenSupport(cfg json.RawMessage) string {
	var body struct {
		Guidance *struct {
			Mode    string            `json:"mode"`
			Prompts map[string]string `json:"prompts"`
		} `json:"guidance"`
	}
	if err := json.Unmarshal(cfg, &body); err != nil {
		return "Guidance is a level of support with a prompt for any of the steps."
	}
	if body.Guidance == nil {
		return ""
	}
	if _, err := activities.CheckGuidance(activities.GuidanceInput{Mode: body.Guidance.Mode, Prompts: body.Guidance.Prompts}); err != nil {
		return err.Error()
	}
	return ""
}

// distinctIDs keeps each id once, in order; false when one can't be an id.
func distinctIDs(ids []int64) ([]int64, bool) {
	seen := make(map[int64]bool, len(ids))
	out := make([]int64, 0, len(ids))
	for _, id := range ids {
		if id <= 0 {
			return nil, false
		}
		if !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	return out, true
}

// dueGrace lets a due time a moment in the past through (a slow phone, a clock a little behind).
const dueGrace = 5 * time.Minute

// parseDue reads an optional due time. Work can't be due before it is set, so a time already past is refused.
func parseDue(raw *string, now time.Time) (*time.Time, string) {
	if raw == nil || strings.TrimSpace(*raw) == "" {
		return nil, ""
	}
	due, err := time.Parse(time.RFC3339, strings.TrimSpace(*raw))
	if err != nil {
		return nil, "Due date must be a date and time like 2026-11-14T17:00:00+03:00."
	}
	if due.Before(now.Add(-dueGrace)) {
		return nil, "The due date has already passed. Choose a later date."
	}
	return &due, ""
}

// ---- submissions --------------------------------------------------------------

func (h *Handler) listSubmissions(w http.ResponseWriter, r *http.Request) {
	user, sc, ok := h.scope(w, r)
	if !ok {
		return
	}
	page := httpx.ParsePage(r)
	var (
		list  []Submission
		count int64
		err   error
	)
	switch {
	case sc.IsStaff():
		list, count, err = h.store.ListStaffSubmissions(r.Context(), sc, page)
	default:
		list, count, err = h.store.ListStudentSubmissions(r.Context(), user.ID, page)
	}
	if err != nil {
		serverError(w, "list submissions", err)
		return
	}
	httpx.WritePage(w, r, page, count, list)
}

type submitRequest struct {
	Assessment  int64                      `json:"assessment"`
	AnswersData map[string]json.RawMessage `json:"answers_data"`
}

func (h *Handler) submit(w http.ResponseWriter, r *http.Request) {
	user, sc, ok := h.scope(w, r)
	if !ok {
		return
	}
	if user.Role != "student" {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only students can submit work.")
		return
	}
	var req submitRequest
	if err := httpx.DecodeJSON(r, &req); err != nil || req.Assessment <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose the assignment you're submitting.")
		return
	}
	// A hand-in keeps what the learner wrote and nothing only the server may say about it.
	req.AnswersData = learnerwork.LearnerAnswers(req.AnswersData)
	a, err := h.store.GetAssessment(r.Context(), sc, req.Assessment, true, false)
	if errors.Is(err, ErrNotFound) {
		writeNotFound(w)
		return
	}
	if err != nil {
		serverError(w, "load assignment", err)
		return
	}
	if a.TimeLimitMinutes != nil {
		httpx.WriteError(w, http.StatusConflict, "timed", "This assignment is timed. Open it and press Start.")
		return
	}
	sub, err := h.store.Submit(r.Context(), a, user.ID, req.AnswersData)
	switch {
	case errors.Is(err, ErrAlreadySubmitted):
		httpx.WriteError(w, http.StatusConflict, "already_submitted", "You have already submitted this assignment.")
	case errors.Is(err, setpapers.ErrPaper):
		httpx.WriteError(w, http.StatusConflict, "paper", "This is a past paper. Open it to sit it and hand it in.")
	case err != nil:
		serverError(w, "submit", err)
	default:
		httpx.WriteJSON(w, http.StatusCreated, sub)
	}
}

// ---- grades -------------------------------------------------------------------

func (h *Handler) listGrades(w http.ResponseWriter, r *http.Request) {
	user, sc, ok := h.scope(w, r)
	if !ok {
		return
	}
	page := httpx.ParsePage(r)
	var (
		list  []Grade
		count int64
		err   error
	)
	switch {
	case sc.IsStaff():
		list, count, err = h.store.ListStaffGrades(r.Context(), sc, page)
	case user.Role == "parent":
		students, allowed := h.childrenFor(w, r, user.ID)
		if !allowed {
			return
		}
		list, count, err = h.store.ListStudentGrades(r.Context(), students, page)
	default:
		list, count, err = h.store.ListStudentGrades(r.Context(), []int64{user.ID}, page)
	}
	if err != nil {
		serverError(w, "list grades", err)
		return
	}
	httpx.WritePage(w, r, page, count, list)
}

// childrenFor returns the parent's approved children, narrowed to ?student=
// when given. It writes the error response itself.
func (h *Handler) childrenFor(w http.ResponseWriter, r *http.Request, parentID int64) ([]int64, bool) {
	kids, err := h.family.ApprovedChildren(r.Context(), parentID)
	if err != nil {
		serverError(w, "load children", err)
		return nil, false
	}
	ids := make([]int64, 0, len(kids))
	for _, k := range kids {
		ids = append(ids, k.UserID)
	}
	want := r.URL.Query().Get("student")
	if want == "" {
		return ids, true
	}
	id, err := strconv.ParseInt(want, 10, 64)
	if err == nil {
		for _, k := range ids {
			if k == id {
				return []int64{id}, true
			}
		}
	}
	httpx.WriteError(w, http.StatusForbidden, "permission_denied", "You can only see grades for your linked children.")
	return nil, false
}

type gradeRequest struct {
	Submission      int64           `json:"submission"`
	Score           json.RawMessage `json:"score"`
	TeacherFeedback *string         `json:"teacher_feedback"`
	Reason          string          `json:"reason"` // why a mark already given changes
}

func (h *Handler) grade(w http.ResponseWriter, r *http.Request) {
	_, sc, ok := h.scope(w, r)
	if !ok {
		return
	}
	if !sc.IsStaff() {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only teachers can record grades.")
		return
	}
	var req gradeRequest
	if err := httpx.DecodeJSON(r, &req); err != nil || req.Submission <= 0 || len(req.Score) == 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "A submission and a score are required.")
		return
	}
	score, err := parseScore(req.Score)
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Score "+err.Error()+".")
		return
	}
	if req.TeacherFeedback != nil && len(*req.TeacherFeedback) > maxFeedback {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Feedback can be up to 5,000 characters.")
		return
	}
	reason := strings.TrimSpace(req.Reason)
	if len([]rune(reason)) > maxReason {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say why the mark changes in up to 500 characters.")
		return
	}
	g, created, err := h.store.Grade(r.Context(), sc, req.Submission, score, req.TeacherFeedback, reason)
	switch {
	case errors.Is(err, ErrNotFound):
		writeNotFound(w)
	case errors.Is(err, ErrScoreTooHigh):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Score is above the assignment's maximum.")
	case errors.Is(err, ErrNeedReason):
		httpx.WriteError(w, http.StatusBadRequest, "reason", "Say why the mark changes. The learner has the one you gave.")
	case err != nil:
		writeWorkError(w, "grade", err)
	case created:
		httpx.WriteJSON(w, http.StatusCreated, g)
	default:
		httpx.WriteJSON(w, http.StatusOK, g)
	}
}

func writeNotFound(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
}

func serverError(w http.ResponseWriter, action string, err error) {
	slog.Error("learning: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
