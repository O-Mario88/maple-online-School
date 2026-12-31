package curriculum

import (
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// The content development queue (docs/curriculum-cbc.md, 7b; specification §58). Gaps in Maple's coverage (7a) are
// found automatically; a platform admin asks a teacher Maple approved for the subject to fill one, and the task follows
// the library item that answers it through Maple's academic review (6c) to publication. Nothing is published by the
// queue itself, and nothing generated fills a gap.

const (
	minBrief         = 10
	maxBrief         = 1000
	minClosingReason = 3
	maxClosingReason = 500
	dueLayout        = "2006-01-02"
)

type contentHandler struct{ store *contentStore }

func newContentHandler(pool *pgxpool.Pool) *contentHandler {
	return &contentHandler{store: &contentStore{pool: pool, coverage: &coverageStore{pool: pool}, books: &bookPlanStore{pool: pool}}}
}

func (h *contentHandler) mount(r chi.Router) {
	r.Get("/api/v1/curriculum/content-tasks/", h.list)
	r.Post("/api/v1/curriculum/content-tasks/{id}/decline/", h.decline)
	r.Post("/api/v1/curriculum/content-tasks/{id}/submit/", h.answer)
	r.Group(func(r chi.Router) {
		r.Use(requireContentAdmin)
		r.Get("/api/v1/curriculum/content-queue/classes/{class}/", h.queue)
		r.Get("/api/v1/curriculum/content-tasks/teachers/", h.teachers)
		r.Post("/api/v1/curriculum/content-tasks/", h.create)
		r.Post("/api/v1/curriculum/content-tasks/{id}/cancel/", h.cancel)
		r.Get("/api/v1/curriculum/book-plans/classes/{class}/", h.bookPlans)
		r.Get("/api/v1/curriculum/book-plans/classes/{class}/subjects/{subject}/", h.bookPlan)
		r.Put("/api/v1/curriculum/book-plans/classes/{class}/subjects/{subject}/pages/", h.setBookPages)
	})
}

func requireContentAdmin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if identity.UserFrom(r.Context()).Role != platformAdminRole {
			httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only Maple's platform admins see Maple's content gaps and assign work on them.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

var errNoContentTask = errors.New("no such task or class")

// errContentState is a task that can't change as asked (409); errBadContent a request the queue refuses (400).
type errContentState struct{ msg string }

func (e errContentState) Error() string { return e.msg }

type errBadContent struct{ msg string }

func (e errBadContent) Error() string { return e.msg }

func (h *contentHandler) queue(w http.ResponseWriter, r *http.Request) {
	class, ok := pathID(r, "class")
	if !ok {
		h.write(w, http.StatusOK, nil, errNoContentTask)
		return
	}
	out, err := h.store.queue(r.Context(), class)
	h.write(w, http.StatusOK, out, err)
}

// list is every task for a platform admin (a class's with ?class_level_id=), and the tasks asked of anyone else.
func (h *contentHandler) list(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	var class int64
	if v := r.URL.Query().Get("class_level_id"); v != "" {
		id, err := strconv.ParseInt(v, 10, 64)
		if err != nil || id <= 0 {
			h.write(w, http.StatusOK, nil, errBadContent{"class_level_id is a class's id."})
			return
		}
		class = id
	}
	out, err := h.store.list(r.Context(), user, class)
	h.write(w, http.StatusOK, out, err)
}

func (h *contentHandler) teachers(w http.ResponseWriter, r *http.Request) {
	class, err1 := strconv.ParseInt(r.URL.Query().Get("class_level_id"), 10, 64)
	subject, err2 := strconv.ParseInt(r.URL.Query().Get("subject_id"), 10, 64)
	if err1 != nil || err2 != nil || class <= 0 || subject <= 0 {
		h.write(w, http.StatusOK, nil, errBadContent{"Choose the class and subject the work is for."})
		return
	}
	out, err := h.store.teachers(r.Context(), class, subject)
	h.write(w, http.StatusOK, out, err)
}

// ContentTaskInput asks a teacher for a kind of resource on a topic, for some of its outcomes.
type ContentTaskInput struct {
	ClassLevelID int64   `json:"class_level_id"`
	SubjectID    int64   `json:"subject_id"`
	TopicID      int64   `json:"topic_id"`
	Kind         string  `json:"kind"`
	Book         string  `json:"book"`
	OutcomeIDs   []int64 `json:"outcome_ids"`
	Brief        string  `json:"brief"`
	DueOn        string  `json:"due_on"`
	AssigneeID   int64   `json:"assignee_id"`
}

// checkTask tidies the input and refuses what needs no database to judge.
func checkTask(in ContentTaskInput, today time.Time) (ContentTaskInput, *time.Time, error) {
	in.Brief = strings.TrimSpace(in.Brief)
	in.DueOn = strings.TrimSpace(in.DueOn)
	switch n := utf8.RuneCountInString(in.Brief); {
	case in.ClassLevelID <= 0 || in.SubjectID <= 0 || in.TopicID <= 0 || in.AssigneeID <= 0:
		return in, nil, errBadContent{"Choose the class, subject, topic and teacher."}
	case !slices.Contains(coverageKinds, in.Kind):
		return in, nil, errBadContent{"Choose one of the kinds of resource the matrix shows."}
	case !slices.Contains(teacherKinds, in.Kind):
		return in, nil, errBadContent{"Teachers are asked for books, notes, recorded lessons, assignments and assessment resources; Maple's admins write exercises and activities, and past-paper questions come from UNEB papers."}
	case in.Book != "" && (in.Kind != "books" || !slices.Contains(bookKinds, in.Book)):
		return in, nil, errBadContent{"Ask for a chapter of the learner's book or the teacher's guide, as a books task."}
	case n < minBrief || n > maxBrief:
		return in, nil, errBadContent{"Say in 10 to 1,000 characters what the teacher should write."}
	}
	if in.DueOn == "" {
		return in, nil, nil
	}
	due, err := time.Parse(dueLayout, in.DueOn)
	if err != nil {
		return in, nil, errBadContent{"Give the due date as YYYY-MM-DD."}
	}
	if due.Before(today.Truncate(24 * time.Hour)) {
		return in, nil, errBadContent{"The due date has gone by."}
	}
	return in, &due, nil
}

func (h *contentHandler) create(w http.ResponseWriter, r *http.Request) {
	var in ContentTaskInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		h.write(w, http.StatusOK, nil, errBadContent{"Send the class, subject, topic, kind, outcomes, brief and teacher."})
		return
	}
	in, due, err := checkTask(in, time.Now().UTC())
	if err != nil {
		h.write(w, http.StatusOK, nil, err)
		return
	}
	out, err := h.store.create(r.Context(), in, due, identity.UserFrom(r.Context()).ID)
	h.write(w, http.StatusCreated, out, err)
}

// ContentReasonInput is why a task is declined or cancelled.
type ContentReasonInput struct {
	Reason string `json:"reason"`
}

func reasonOf(r *http.Request) (string, error) {
	var in ContentReasonInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		return "", errBadContent{"Send the reason."}
	}
	reason := strings.TrimSpace(in.Reason)
	if n := utf8.RuneCountInString(reason); n < minClosingReason || n > maxClosingReason {
		return "", errBadContent{"Say why in 3 to 500 characters."}
	}
	return reason, nil
}

func (h *contentHandler) decline(w http.ResponseWriter, r *http.Request) {
	h.close(w, r, "declined")
}

func (h *contentHandler) cancel(w http.ResponseWriter, r *http.Request) {
	h.close(w, r, "cancelled")
}

func (h *contentHandler) close(w http.ResponseWriter, r *http.Request, status string) {
	id, ok := pathID(r, "id")
	if !ok {
		h.write(w, http.StatusOK, nil, errNoContentTask)
		return
	}
	reason, err := reasonOf(r)
	if err != nil {
		h.write(w, http.StatusOK, nil, err)
		return
	}
	out, err := h.store.close(r.Context(), id, identity.UserFrom(r.Context()), status, reason)
	h.write(w, http.StatusOK, out, err)
}

// ContentAnswerInput is the library item that answers a task.
type ContentAnswerInput struct {
	ItemID string `json:"item_id"`
}

func (h *contentHandler) answer(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		h.write(w, http.StatusOK, nil, errNoContentTask)
		return
	}
	var in ContentAnswerInput
	if err := httpx.DecodeJSON(r, &in); err != nil || strings.TrimSpace(in.ItemID) == "" {
		h.write(w, http.StatusOK, nil, errBadContent{"Choose the library item that answers the task."})
		return
	}
	out, err := h.store.answer(r.Context(), id, identity.UserFrom(r.Context()).ID, strings.TrimSpace(in.ItemID))
	h.write(w, http.StatusOK, out, err)
}

// write sends v with status, or the error's response.
func (h *contentHandler) write(w http.ResponseWriter, status int, v any, err error) {
	var bad errBadContent
	var state errContentState
	switch {
	case errors.As(err, &bad):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", bad.msg)
	case errors.As(err, &state):
		httpx.WriteError(w, http.StatusConflict, "conflict", state.msg)
	case errors.Is(err, errNoContentTask):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There is no such task of yours, or no such class.")
	case err != nil:
		serverError(w, "content development queue", err)
	default:
		httpx.WriteJSON(w, status, v)
	}
}

// ContentPerson names a teacher.
type ContentPerson struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// ContentOutcome is a learning outcome a gap leaves uncovered or a task asks for.
type ContentOutcome struct {
	ID          int64  `json:"id"`
	Code        string `json:"code"`
	Description string `json:"description"`
}

// ContentQueue is a class's gaps, subject by subject.
type ContentQueue struct {
	Class      CoverageRef           `json:"class"`
	Curriculum CoverageCurriculum    `json:"curriculum"`
	Subjects   []ContentQueueSubject `json:"subjects"`
}

type ContentQueueSubject struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	// Topics is how many the curriculum has for the class; with none recorded there is nothing to find gaps in.
	Topics int          `json:"topics"`
	Gaps   []ContentGap `json:"gaps"`
}

// ContentGap is a topic's kind that needs work, with the outcomes it leaves uncovered and the task working on it.
type ContentGap struct {
	TopicID    int64             `json:"topic_id"`
	TopicName  string            `json:"topic_name"`
	Kind       string            `json:"kind"`
	Status     string            `json:"status"`
	Outcomes   []ContentOutcome  `json:"outcomes"`
	Assignable bool              `json:"assignable"`
	Task       *ContentTaskBrief `json:"task"`
}

// ContentTaskBrief is the task working on a gap.
type ContentTaskBrief struct {
	ID       int64         `json:"id"`
	Stage    string        `json:"stage"`
	Assignee ContentPerson `json:"assignee"`
	DueOn    *string       `json:"due_on"`
}

// ContentTask is one task and where it stands.
type ContentTask struct {
	ID             int64             `json:"id"`
	Class          CoverageRef       `json:"class"`
	Subject        CoverageRef       `json:"subject"`
	Topic          CoverageRef       `json:"topic"`
	Kind           string            `json:"kind"`
	Book           string            `json:"book"`
	Outcomes       []ContentOutcome  `json:"outcomes"`
	Brief          string            `json:"brief"`
	DueOn          *string           `json:"due_on"`
	Assignee       ContentPerson     `json:"assignee"`
	AssignedByName string            `json:"assigned_by_name"`
	CreatedAt      time.Time         `json:"created_at"`
	Stage          string            `json:"stage"`
	ClosingReason  string            `json:"closing_reason"`
	ClosedByName   string            `json:"closed_by_name"`
	ClosedAt       *time.Time        `json:"closed_at"`
	Item           *ContentTaskItem  `json:"item"`
	Review         *ContentReview    `json:"review"`
	Candidates     []ContentTaskItem `json:"candidates"`
}

// ContentTaskItem is a library item that answers, or could answer, a task.
type ContentTaskItem struct {
	ID                string `json:"id"`
	Title             string `json:"title"`
	ContentType       string `json:"content_type"`
	PublicationStatus string `json:"publication_status"`
}

// ContentReview is the latest academic review of a task's item.
type ContentReview struct {
	Decision     string    `json:"decision"`
	Note         string    `json:"note"`
	ReviewerName string    `json:"reviewer_name"`
	ReviewedAt   time.Time `json:"reviewed_at"`
}

type ContentTaskList struct {
	Results []ContentTask `json:"results"`
}

// ContentTeacher is a teacher Maple approved for the subject, with their levels and open tasks.
type ContentTeacher struct {
	ID        int64    `json:"id"`
	Name      string   `json:"name"`
	Levels    []string `json:"levels"`
	OpenTasks int64    `json:"open_tasks"`
}

type ContentTeacherList struct {
	Results []ContentTeacher `json:"results"`
}
