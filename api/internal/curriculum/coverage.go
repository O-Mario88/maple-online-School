package curriculum

import (
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// Curriculum coverage (docs/curriculum-cbc.md, 7a; specification §56–57, 78). Maple's platform admins see, for each
// class, subject and topic, which kinds of resource Maple offers every learner and which learning outcomes they cover,
// and mark a kind not applicable with a reason. Nothing is stored but those exemptions: the matrix is computed from
// the curriculum reviews (phase 3), academic reviews (6c) and Maple's published activities and exercises when asked.

const (
	minExemptionReason = 3
	maxExemptionReason = 500
)

type CoverageHandler struct{ store *coverageStore }

func newCoverageHandler(pool *pgxpool.Pool) *CoverageHandler {
	return &CoverageHandler{store: &coverageStore{pool: pool}}
}

func (h *CoverageHandler) mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(requireCoverageAdmin)
		r.Get("/api/v1/curriculum/coverage/", h.centre)
		r.Get("/api/v1/curriculum/coverage/classes/{class}/", h.class)
		r.Get("/api/v1/curriculum/coverage/classes/{class}/subjects/{subject}/", h.subject)
		r.Post("/api/v1/curriculum/coverage/exemptions/", h.exempt)
		r.Delete("/api/v1/curriculum/coverage/exemptions/{id}/", h.unexempt)
	})
}

func requireCoverageAdmin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if identity.UserFrom(r.Context()).Role != platformAdminRole {
			httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only Maple's platform admins read Maple's curriculum coverage.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

var (
	errNoCoverage     = errors.New("no such class, subject or exemption")
	errExemptionTwice = errors.New("exemption already recorded")
)

// errBadExemption is an exemption the curriculum doesn't allow; its message is the 400's.
type errBadExemption struct{ msg string }

func (e errBadExemption) Error() string { return e.msg }

func (h *CoverageHandler) class(w http.ResponseWriter, r *http.Request) {
	class, ok := pathID(r, "class")
	if !ok {
		h.write(w, http.StatusOK, nil, errNoCoverage)
		return
	}
	out, err := h.store.class(r.Context(), class)
	h.write(w, http.StatusOK, out, err)
}

func (h *CoverageHandler) subject(w http.ResponseWriter, r *http.Request) {
	class, ok := pathID(r, "class")
	subject, ok2 := pathID(r, "subject")
	if !ok || !ok2 {
		h.write(w, http.StatusOK, nil, errNoCoverage)
		return
	}
	out, err := h.store.subject(r.Context(), class, subject)
	h.write(w, http.StatusOK, out, err)
}

// ExemptionInput marks a kind not applicable to a topic, or to every topic of the class's subject when TopicID is nil.
type ExemptionInput struct {
	ClassLevelID int64  `json:"class_level_id"`
	SubjectID    int64  `json:"subject_id"`
	TopicID      *int64 `json:"topic_id"`
	Kind         string `json:"kind"`
	Reason       string `json:"reason"`
}

func checkExemption(in ExemptionInput) (ExemptionInput, error) {
	in.Reason = strings.TrimSpace(in.Reason)
	switch n := utf8.RuneCountInString(in.Reason); {
	case !slices.Contains(coverageKinds, in.Kind):
		return in, errBadExemption{"Choose one of the kinds of resource the matrix shows."}
	case n < minExemptionReason || n > maxExemptionReason:
		return in, errBadExemption{"Say in 3 to 500 characters why this kind of resource doesn't apply."}
	case in.ClassLevelID <= 0 || in.SubjectID <= 0 || (in.TopicID != nil && *in.TopicID <= 0):
		return in, errBadExemption{"Choose a class, one of its subjects and, if it is only one topic, the topic."}
	}
	return in, nil
}

func (h *CoverageHandler) exempt(w http.ResponseWriter, r *http.Request) {
	var in ExemptionInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the class, subject, kind and reason.")
		return
	}
	in, err := checkExemption(in)
	if err != nil {
		h.write(w, http.StatusOK, nil, err)
		return
	}
	out, err := h.store.exempt(r.Context(), in, identity.UserFrom(r.Context()).ID)
	h.write(w, http.StatusCreated, out, err)
}

func (h *CoverageHandler) unexempt(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		h.write(w, http.StatusOK, nil, errNoCoverage)
		return
	}
	out, err := h.store.unexempt(r.Context(), id)
	h.write(w, http.StatusOK, out, err)
}

// write sends v with status, or the error's response.
func (h *CoverageHandler) write(w http.ResponseWriter, status int, v any, err error) {
	var bad errBadExemption
	switch {
	case errors.As(err, &bad):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", bad.msg)
	case errors.Is(err, errNoCoverage):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That isn't in Maple's coverage: an unknown class, a subject it doesn't take, a level with no curriculum, or an exemption already undone.")
	case errors.Is(err, errExemptionTwice):
		httpx.WriteError(w, http.StatusConflict, "exists", "That kind of resource is already marked not applicable there.")
	case err != nil:
		serverError(w, "curriculum coverage", err)
	default:
		httpx.WriteJSON(w, status, v)
	}
}

// CoverageRef names a class or subject.
type CoverageRef struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

type CoverageCurriculum struct {
	ID        int64  `json:"id"`
	ShortName string `json:"short_name"`
}

// ClassCoverage is a class's coverage, subject by subject.
type ClassCoverage struct {
	Class      CoverageRef              `json:"class"`
	Curriculum CoverageCurriculum       `json:"curriculum"`
	Kinds      []string                 `json:"kinds"`
	Subjects   []SubjectCoverageSummary `json:"subjects"`
}

// SubjectCoverageSummary counts a subject's outcomes, never its resources, and its cells by status.
type SubjectCoverageSummary struct {
	ID                    int64          `json:"id"`
	Name                  string         `json:"name"`
	Topics                int            `json:"topics"`
	Outcomes              int            `json:"outcomes"`
	OutcomesWithResources int            `json:"outcomes_with_resources"`
	OutcomesWithPractice  int            `json:"outcomes_with_practice"`
	OutcomesAssessed      int            `json:"outcomes_assessed"`
	Cells                 map[string]int `json:"cells"`
}

// SubjectCoverage is a class's subject: its matrix of topics by kind, each topic's outcomes, and its exemptions.
type SubjectCoverage struct {
	Class      CoverageRef         `json:"class"`
	Subject    CoverageRef         `json:"subject"`
	Curriculum CoverageCurriculum  `json:"curriculum"`
	Kinds      []string            `json:"kinds"`
	Topics     []TopicCoverage     `json:"topics"`
	Exemptions []CoverageExemption `json:"exemptions"`
}

type TopicCoverage struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	// Choice is what the topic leaves to the school, null when nothing; Maple covers every option a school may pick.
	Choice *TopicChoice `json:"choice"`
	// Constructs is the end-of-cycle assessment constructs the topic counts towards, null when none are set.
	Constructs *TopicConstructs  `json:"constructs"`
	Applicable int               `json:"applicable"`
	Available  int               `json:"available"`
	Cells      []CoverageCell    `json:"cells"`
	Outcomes   []OutcomeCoverage `json:"outcomes"`
}

// CoverageCell is one topic's kind: its status, the resources that count and those still waiting or in draft.
type CoverageCell struct {
	Kind      string         `json:"kind"`
	Status    string         `json:"status"`
	Counted   int            `json:"counted"`
	Pending   int            `json:"pending"`
	Exemption *CellExemption `json:"exemption"`
	// uncovered are the topic's outcomes no fully aligned resource of the kind covers yet; the content queue (7b)
	// asks for them.
	uncovered []int64
}

type CellExemption struct {
	ID           int64  `json:"id"`
	Reason       string `json:"reason"`
	WholeSubject bool   `json:"whole_subject"`
}

// OutcomeCoverage is what teaches, practises and assesses one outcome (§57).
type OutcomeCoverage struct {
	ID                   int64  `json:"id"`
	Code                 string `json:"code"`
	Description          string `json:"description"`
	Resources            int    `json:"resources"`
	Practice             int    `json:"practice"`
	Assessments          int    `json:"assessments"`
	LearnersWithEvidence int64  `json:"learners_with_evidence"`
	NeedsReview          bool   `json:"needs_review"`
	Missing              bool   `json:"missing"`
	// Covered is an outcome something teaches, something practises and something assesses.
	Covered bool `json:"covered"`
}

// CoverageExemption is a kind marked not applicable, with who marked it and why.
type CoverageExemption struct {
	ID            int64     `json:"id"`
	Kind          string    `json:"kind"`
	TopicID       *int64    `json:"topic_id"`
	TopicName     string    `json:"topic_name"`
	Reason        string    `json:"reason"`
	CreatedByName string    `json:"created_by_name"`
	CreatedAt     time.Time `json:"created_at"`
}
