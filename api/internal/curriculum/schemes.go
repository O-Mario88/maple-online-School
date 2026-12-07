package curriculum

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Schemes of work and lesson plans (docs/curriculum-cbc.md phase 6d; specification §47–48). A school's teachers plan
// a term's teaching of one class and subject week by week from the verified curriculum; its headteacher, deputy or
// director of studies approves the scheme; lessons are then planned from its weeks. Reading, checking and saving:
// schemes_store.go; lesson plans: lesson_plans.go.

// SchemeSummary is one scheme in a list.
type SchemeSummary struct {
	ID          int64     `json:"id"`
	SchoolID    int64     `json:"school_id"`
	SchoolName  string    `json:"school_name"`
	TermName    string    `json:"term_name"`
	ClassName   string    `json:"class_name"`
	SubjectName string    `json:"subject_name"`
	AuthorName  string    `json:"author_name"`
	Status      string    `json:"status"`
	Weeks       int64     `json:"weeks"`
	Lessons     int64     `json:"lessons"`
	Mine        bool      `json:"mine"`
	UpdatedAt   time.Time `json:"updated_at"`
}

// SchemeChoiceTerm is a term a scheme may be written for.
type SchemeChoiceTerm struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	StartDate string `json:"start_date"`
	EndDate   string `json:"end_date"`
}

// SchemeChoiceSubject is a subject of a class a scheme may be written for.
type SchemeChoiceSubject struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// SchemeChoiceClass is a class the school teaches, with the subjects it teaches in it.
type SchemeChoiceClass struct {
	ID        int64                 `json:"id"`
	Name      string                `json:"name"`
	LevelName string                `json:"level_name"`
	Subjects  []SchemeChoiceSubject `json:"subjects"`
}

// SchemeChoice is a school the user writes schemes for, with its terms and classes.
type SchemeChoice struct {
	SchoolID   int64               `json:"school_id"`
	SchoolName string              `json:"school_name"`
	Approves   bool                `json:"approves"`
	Terms      []SchemeChoiceTerm  `json:"terms"`
	Classes    []SchemeChoiceClass `json:"classes"`
}

// SchemesPage is GET /api/v1/curriculum/schemes/: the user's schemes and, where they approve, the school's.
type SchemesPage struct {
	Schemes    []SchemeSummary `json:"schemes"`
	CanApprove bool            `json:"can_approve"`
	Choices    []SchemeChoice  `json:"choices"`
}

// SchemeReview is a scheme's last review.
type SchemeReview struct {
	Decision string    `json:"decision"`
	By       string    `json:"by"`
	At       time.Time `json:"at"`
	Note     string    `json:"note"`
}

// SchemeLessonRef is a lesson planned from a week.
type SchemeLessonRef struct {
	ID        int64     `json:"id"`
	Title     string    `json:"title"`
	UpdatedAt time.Time `json:"updated_at"`
}

// SchemeWeek is a week of a scheme: an official topic or a supplementary one, and how it is taught.
type SchemeWeek struct {
	ID                 int64             `json:"id"`
	Week               int               `json:"week"`
	TopicID            *int64            `json:"topic_id"`
	TopicName          string            `json:"topic_name"`
	SupplementaryTopic string            `json:"supplementary_topic"`
	Subtopic           string            `json:"subtopic"`
	Competency         string            `json:"competency"`
	LearningActivities string            `json:"learning_activities"`
	TeachingResources  string            `json:"teaching_resources"`
	AssessmentMethods  string            `json:"assessment_methods"`
	Periods            *int              `json:"periods"`
	Reflection         string            `json:"reflection"`
	OutcomeIDs         []int64           `json:"outcome_ids"`
	ElementIDs         []int64           `json:"element_ids"`
	Lessons            []SchemeLessonRef `json:"lessons"`
}

// SchemeOutcome is a learning outcome a week may cover.
type SchemeOutcome struct {
	ID          int64  `json:"id"`
	Code        string `json:"code"`
	Description string `json:"description"`
}

// SchemeTopic is an official topic of the class and subject, with its outcomes.
type SchemeTopic struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	// Choice is what the topic leaves to the school, null when nothing: a new scheme leaves a group's topics out
	// for its author to add the ones the school teaches.
	Choice *TopicChoice `json:"choice"`
	// Constructs is the end-of-cycle assessment constructs the topic counts towards, null when none are set.
	Constructs *TopicConstructs `json:"constructs"`
	Outcomes   []SchemeOutcome  `json:"outcomes"`
	// Chapter and Guide are the topic's approved chapters of Maple's learner's book and teacher's guide (N6d), null
	// when it has none.
	Chapter *BookRef `json:"chapter"`
	Guide   *BookRef `json:"guide"`
}

// SchemeElement is a generic skill or cross-cutting issue a week may develop.
type SchemeElement struct {
	ID   int64  `json:"id"`
	Kind string `json:"kind"`
	Name string `json:"name"`
}

// Scheme is GET /api/v1/curriculum/schemes/{id}/: a scheme with its weeks and what they may be built from.
type Scheme struct {
	ID           int64           `json:"id"`
	SchoolID     int64           `json:"school_id"`
	SchoolName   string          `json:"school_name"`
	TermID       int64           `json:"term_id"`
	TermName     string          `json:"term_name"`
	TermStart    string          `json:"term_start"`
	TermEnd      string          `json:"term_end"`
	ClassLevelID int64           `json:"class_level_id"`
	ClassName    string          `json:"class_name"`
	SubjectID    int64           `json:"subject_id"`
	SubjectName  string          `json:"subject_name"`
	AuthorID     int64           `json:"author_id"`
	AuthorName   string          `json:"author_name"`
	Status       string          `json:"status"`
	SubmittedAt  *time.Time      `json:"submitted_at"`
	Review       *SchemeReview   `json:"review"`
	CanEdit      bool            `json:"can_edit"`
	CanReview    bool            `json:"can_review"`
	UpdatedAt    time.Time       `json:"updated_at"`
	Weeks        []SchemeWeek    `json:"weeks"`
	Topics       []SchemeTopic   `json:"topics"`
	Elements     []SchemeElement `json:"elements"`

	versionID    int64 // the class's curriculum version when the scheme was started; 0 without one
	approverHere bool  // whether the reader approves schemes at the scheme's school
}

// SchemeInput starts a scheme, empty or with a week per official topic.
type SchemeInput struct {
	TermID         int64 `json:"term_id"`
	ClassLevelID   int64 `json:"class_level_id"`
	SubjectID      int64 `json:"subject_id"`
	FromCurriculum bool  `json:"from_curriculum"`
}

// SchemeWeekInput is a week as the author saves it; a week without an id is new.
type SchemeWeekInput struct {
	ID                 *int64  `json:"id"`
	Week               int     `json:"week"`
	TopicID            *int64  `json:"topic_id"`
	SupplementaryTopic string  `json:"supplementary_topic"`
	Subtopic           string  `json:"subtopic"`
	Competency         string  `json:"competency"`
	LearningActivities string  `json:"learning_activities"`
	TeachingResources  string  `json:"teaching_resources"`
	AssessmentMethods  string  `json:"assessment_methods"`
	Periods            *int    `json:"periods"`
	Reflection         string  `json:"reflection"`
	OutcomeIDs         []int64 `json:"outcome_ids"`
	ElementIDs         []int64 `json:"element_ids"`
}

// SchemeUpdate replaces a scheme's weeks.
type SchemeUpdate struct {
	Weeks []SchemeWeekInput `json:"weeks"`
}

// SchemeReviewInput approves a submitted scheme or asks for changes, with a note.
type SchemeReviewInput struct {
	Decision string `json:"decision"`
	Note     string `json:"note"`
}

// schemeErr is a refusal the client can act on.
type schemeErr struct {
	status int
	msg    string
}

func (e schemeErr) Error() string { return e.msg }

func refuse(status int, msg string) error { return schemeErr{status: status, msg: msg} }

var errNoScheme = refuse(http.StatusNotFound, "No such scheme of work.")

func writeSchemeError(w http.ResponseWriter, err error) {
	var e schemeErr
	if !errors.As(err, &e) {
		serverError(w, "schemes of work", err)
		return
	}
	code := map[int]string{http.StatusBadRequest: "invalid", http.StatusForbidden: "forbidden",
		http.StatusNotFound: "not_found", http.StatusConflict: "conflict"}[e.status]
	httpx.WriteError(w, e.status, code, e.msg)
}

type schemesHandler struct{ pool *pgxpool.Pool }

func newSchemesHandler(pool *pgxpool.Pool) *schemesHandler { return &schemesHandler{pool: pool} }

func (h *schemesHandler) mount(r chi.Router) {
	r.Get("/api/v1/curriculum/schemes/", h.list)
	r.Post("/api/v1/curriculum/schemes/", h.create)
	r.Get("/api/v1/curriculum/schemes/{id}/", h.get)
	r.Put("/api/v1/curriculum/schemes/{id}/", h.update)
	r.Delete("/api/v1/curriculum/schemes/{id}/", h.remove)
	r.Post("/api/v1/curriculum/schemes/{id}/submit/", h.submit)
	r.Post("/api/v1/curriculum/schemes/{id}/review/", h.review)
	r.Post("/api/v1/curriculum/schemes/{id}/entries/{entry}/lessons/", h.planLesson)
	r.Get("/api/v1/curriculum/lesson-plans/{id}/", h.getPlan)
	r.Put("/api/v1/curriculum/lesson-plans/{id}/", h.updatePlan)
	r.Delete("/api/v1/curriculum/lesson-plans/{id}/", h.removePlan)
}

func pathID(r *http.Request, name string) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, name), 10, 64)
	return id, err == nil && id > 0
}

func (h *schemesHandler) list(w http.ResponseWriter, r *http.Request) {
	page, err := schemesPage(r.Context(), dbgen.New(h.pool), identity.UserFrom(r.Context()).ID)
	if err != nil {
		writeSchemeError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *schemesHandler) create(w http.ResponseWriter, r *http.Request) {
	var in SchemeInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		writeSchemeError(w, refuse(http.StatusBadRequest, "Send term_id, class_level_id and subject_id."))
		return
	}
	user := identity.UserFrom(r.Context()).ID
	h.inTx(w, r, http.StatusCreated, func(ctx context.Context, q *dbgen.Queries) (any, error) {
		id, err := createScheme(ctx, q, user, in)
		if err != nil {
			return nil, err
		}
		return loadScheme(ctx, q, user, id)
	})
}

func (h *schemesHandler) get(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		writeSchemeError(w, errNoScheme)
		return
	}
	s, err := loadScheme(r.Context(), dbgen.New(h.pool), identity.UserFrom(r.Context()).ID, id)
	if err != nil {
		writeSchemeError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, s)
}

func (h *schemesHandler) update(w http.ResponseWriter, r *http.Request) {
	var in SchemeUpdate
	if err := httpx.DecodeJSON(r, &in); err != nil {
		writeSchemeError(w, refuse(http.StatusBadRequest, "Send the scheme's weeks."))
		return
	}
	h.onScheme(w, r, func(ctx context.Context, q *dbgen.Queries, user int64, s Scheme) error {
		return saveWeeks(ctx, q, user, s, in.Weeks)
	})
}

func (h *schemesHandler) submit(w http.ResponseWriter, r *http.Request) {
	h.onScheme(w, r, func(ctx context.Context, q *dbgen.Queries, user int64, s Scheme) error {
		return submitScheme(ctx, q, user, s)
	})
}

func (h *schemesHandler) review(w http.ResponseWriter, r *http.Request) {
	var in SchemeReviewInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		writeSchemeError(w, refuse(http.StatusBadRequest, "Send a decision and a note."))
		return
	}
	h.onScheme(w, r, func(ctx context.Context, q *dbgen.Queries, user int64, s Scheme) error {
		return reviewScheme(ctx, q, user, s, in)
	})
}

func (h *schemesHandler) remove(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		writeSchemeError(w, errNoScheme)
		return
	}
	user := identity.UserFrom(r.Context()).ID
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		return deleteScheme(r.Context(), dbgen.New(tx), user, id)
	})
	if err != nil {
		writeSchemeError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// onScheme loads a scheme the user may read, applies change and answers with the scheme as it now stands.
func (h *schemesHandler) onScheme(w http.ResponseWriter, r *http.Request,
	change func(context.Context, *dbgen.Queries, int64, Scheme) error) {
	id, ok := pathID(r, "id")
	if !ok {
		writeSchemeError(w, errNoScheme)
		return
	}
	user := identity.UserFrom(r.Context()).ID
	h.inTx(w, r, http.StatusOK, func(ctx context.Context, q *dbgen.Queries) (any, error) {
		s, err := loadScheme(ctx, q, user, id)
		if err != nil {
			return nil, err
		}
		if err := change(ctx, q, user, s); err != nil {
			return nil, err
		}
		return loadScheme(ctx, q, user, id)
	})
}

// inTx runs work in a transaction and answers with what it returns.
func (h *schemesHandler) inTx(w http.ResponseWriter, r *http.Request, status int,
	work func(context.Context, *dbgen.Queries) (any, error)) {
	var out any
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		out, err = work(r.Context(), dbgen.New(tx))
		return err
	})
	if err != nil {
		writeSchemeError(w, err)
		return
	}
	httpx.WriteJSON(w, status, out)
}
