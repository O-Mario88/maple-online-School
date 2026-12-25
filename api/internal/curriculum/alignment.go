package curriculum

import (
	"errors"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// Resource alignment review (docs/curriculum-cbc.md, phase 3; specification §19–24, 64). A platform admin reviews
// how each catalogue resource and past paper of a level stands against the level's curriculum version: its status,
// where it maps (the whole resource, or a chapter, section or question, to a class, subject, topic, outcomes and
// framework elements) and, for a paper, what kind of paper it is. Reviewing never changes or copies the resource.

// Review statuses (§64). A resource nobody has reviewed is unverified.
var alignmentStatuses = []string{"aligned", "partially_aligned", "supplementary", "legacy", "unverified", "misclassified", "archived"}

// Paper labels (§24). "official_uneb" needs a note saying how the paper was authenticated.
var paperLabels = []string{"unclassified", "cbc", "legacy", "topic_practice", "school", "maple_practice", "official_uneb", "sample"}

var partKinds = []string{"whole", "chapter", "section", "question"}

const (
	alignmentPageSize = 50
	maxReviewNote     = 2000
	maxPartLabel      = 200
	maxMarks          = 500
	platformAdminRole = "admin"
	kindItems         = "items"
	kindPapers        = "papers"
)

var (
	pagesPattern = regexp.MustCompile(`^([0-9]{1,4}([–-][0-9]{1,4})?)?$`)
	uuidPattern  = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)
)

// errBadReview is a review the curriculum doesn't allow; its message is the 400's.
type errBadReview struct{ msg string }

func (e errBadReview) Error() string { return e.msg }

var errNoResource = errors.New("no such resource in a level with a curriculum")

// ReviewInput is what a reviewer sends to set a resource's status.
type ReviewInput struct {
	Status     string `json:"status"`
	Note       string `json:"note"`
	PaperLabel string `json:"paper_label"`
}

// MappingInput is one place a resource maps to in the curriculum.
type MappingInput struct {
	ClassLevelID  int64   `json:"class_level_id"`
	SubjectID     int64   `json:"subject_id"`
	TopicID       *int64  `json:"topic_id"`
	PartKind      string  `json:"part_kind"`
	PartLabel     string  `json:"part_label"`
	Pages         string  `json:"pages"`
	Marks         *int32  `json:"marks"`
	CompetencyIDs []int64 `json:"competency_ids"`
	ElementIDs    []int64 `json:"element_ids"`
}

// checkReview cleans a review for a resource of kind that has mappings; the paper label is "" for items.
func checkReview(kind string, mappings int, in ReviewInput) (ReviewInput, error) {
	in.Note = strings.TrimSpace(in.Note)
	switch {
	case !slices.Contains(alignmentStatuses, in.Status):
		return in, errBadReview{"Choose a review status."}
	case len(in.Note) > maxReviewNote:
		return in, errBadReview{"Keep the note under 2,000 characters."}
	case kind == kindItems && in.PaperLabel != "":
		return in, errBadReview{"Only past papers carry a paper label."}
	case (in.Status == "aligned" || in.Status == "partially_aligned") && mappings == 0:
		return in, errBadReview{"Map it to the curriculum first: say which class, subject and topic it covers."}
	}
	if kind == kindPapers {
		if in.PaperLabel == "" {
			in.PaperLabel = "unclassified"
		}
		if !slices.Contains(paperLabels, in.PaperLabel) {
			return in, errBadReview{"Choose what kind of paper it is."}
		}
		if in.PaperLabel == "official_uneb" && in.Note == "" {
			return in, errBadReview{"Say in the note how this paper was authenticated as an official UNEB paper."}
		}
	}
	return in, nil
}

// checkMapping cleans a mapping's own fields; the curriculum ids are checked against the database.
func checkMapping(in MappingInput) (MappingInput, error) {
	in.PartLabel = strings.TrimSpace(in.PartLabel)
	in.Pages = strings.TrimSpace(in.Pages)
	switch {
	case in.ClassLevelID <= 0 || in.SubjectID <= 0:
		return in, errBadReview{"Choose a class and subject."}
	case !slices.Contains(partKinds, in.PartKind):
		return in, errBadReview{"Say whether it is the whole resource, a chapter, a section or a question."}
	case in.PartKind != "whole" && in.PartLabel == "":
		return in, errBadReview{"Name the " + in.PartKind + ", such as \"Chapter 3: Cells\"."}
	case len(in.PartLabel) > maxPartLabel:
		return in, errBadReview{"Keep the part's name under 200 characters."}
	case !pagesPattern.MatchString(in.Pages):
		return in, errBadReview{"Give pages as a number or a range, such as 12–30."}
	case in.Marks != nil && (*in.Marks < 1 || *in.Marks > maxMarks):
		return in, errBadReview{"Marks run from 1 to 500."}
	case len(in.CompetencyIDs) > 0 && in.TopicID == nil:
		return in, errBadReview{"Choose the topic before its outcomes."}
	}
	in.CompetencyIDs, in.ElementIDs = unique(in.CompetencyIDs), unique(in.ElementIDs)
	return in, nil
}

func unique(ids []int64) []int64 {
	out := slices.Clone(ids)
	slices.Sort(out)
	return slices.Compact(out)
}

// AlignmentHandler serves the review; SetupHandler mounts it with the signed-in check.
type AlignmentHandler struct{ store *alignmentStore }

func newAlignmentHandler(pool *pgxpool.Pool) *AlignmentHandler {
	return &AlignmentHandler{store: &alignmentStore{pool: pool}}
}

func (h *AlignmentHandler) mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(requirePlatformAdmin)
		r.Get("/api/v1/curriculum/alignment/levels/{level}/", h.level)
		r.Get("/api/v1/curriculum/alignment/{kind}/{ref}/", h.review)
		r.Put("/api/v1/curriculum/alignment/{kind}/{ref}/", h.setReview)
		r.Post("/api/v1/curriculum/alignment/{kind}/{ref}/mappings/", h.addMapping)
		r.Delete("/api/v1/curriculum/alignment/{kind}/{ref}/mappings/{mapping}/", h.removeMapping)
	})
}

func requirePlatformAdmin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if identity.UserFrom(r.Context()).Role != platformAdminRole {
			httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only Maple's platform admins review curriculum alignment.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// resourceRef reads {kind}/{ref}: an item's uuid or a paper's id.
func resourceRef(r *http.Request) (kind, ref string, ok bool) {
	kind, ref = chi.URLParam(r, "kind"), strings.ToLower(chi.URLParam(r, "ref"))
	switch kind {
	case kindItems:
		return kind, ref, uuidPattern.MatchString(ref)
	case kindPapers:
		n, err := strconv.ParseInt(ref, 10, 64)
		return kind, ref, err == nil && n > 0
	}
	return kind, ref, false
}

func (h *AlignmentHandler) level(w http.ResponseWriter, r *http.Request) {
	level, err := strconv.ParseInt(chi.URLParam(r, "level"), 10, 64)
	status := r.URL.Query().Get("status")
	page, perr := strconv.Atoi(r.URL.Query().Get("page"))
	if r.URL.Query().Get("page") == "" {
		page, perr = 1, nil
	}
	if err != nil || perr != nil || page < 1 || (status != "" && !slices.Contains(alignmentStatuses, status)) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose a level, a review status and a page.")
		return
	}
	out, err := h.store.levelPage(r.Context(), level, status, page)
	h.write(w, http.StatusOK, out, err)
}

func (h *AlignmentHandler) review(w http.ResponseWriter, r *http.Request) {
	kind, ref, ok := resourceRef(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That resource isn't in the catalogue.")
		return
	}
	out, err := h.store.review(r.Context(), h.store.pool, kind, ref)
	h.write(w, http.StatusOK, out, err)
}

func (h *AlignmentHandler) setReview(w http.ResponseWriter, r *http.Request) {
	kind, ref, ok := resourceRef(r)
	var in ReviewInput
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That resource isn't in the catalogue.")
		return
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send a status, a note and, for a paper, its label.")
		return
	}
	out, err := h.store.setReview(r.Context(), identity.UserFrom(r.Context()).ID, kind, ref, in)
	h.write(w, http.StatusOK, out, err)
}

func (h *AlignmentHandler) addMapping(w http.ResponseWriter, r *http.Request) {
	kind, ref, ok := resourceRef(r)
	var in MappingInput
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That resource isn't in the catalogue.")
		return
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the class, subject and part the mapping covers.")
		return
	}
	in, err := checkMapping(in)
	if err != nil {
		h.write(w, http.StatusBadRequest, nil, err)
		return
	}
	out, err := h.store.addMapping(r.Context(), identity.UserFrom(r.Context()).ID, kind, ref, in)
	h.write(w, http.StatusCreated, out, err)
}

func (h *AlignmentHandler) removeMapping(w http.ResponseWriter, r *http.Request) {
	kind, ref, ok := resourceRef(r)
	mapping, err := strconv.ParseInt(chi.URLParam(r, "mapping"), 10, 64)
	if !ok || err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That mapping isn't on this resource.")
		return
	}
	if err := h.store.removeMapping(r.Context(), identity.UserFrom(r.Context()).ID, kind, ref, mapping); err != nil {
		h.write(w, http.StatusNoContent, nil, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// write sends v with status, or the error's response.
func (h *AlignmentHandler) write(w http.ResponseWriter, status int, v any, err error) {
	var bad errBadReview
	switch {
	case errors.As(err, &bad):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", bad.msg)
	case errors.Is(err, errNoResource):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That isn't in the curriculum review: an unknown resource or mapping, or a level with no curriculum to review against.")
	case err != nil:
		serverError(w, "alignment review", err)
	default:
		httpx.WriteJSON(w, status, v)
	}
}

// LevelPage is a level's review list: its curriculum, how many resources have each status and a page of them.
type LevelPage struct {
	Level     ReviewLevel       `json:"level"`
	Counts    map[string]int64  `json:"counts"`
	Total     int64             `json:"total"`
	Page      int               `json:"page"`
	PageSize  int               `json:"page_size"`
	Resources []ResourceSummary `json:"resources"`
}

type ReviewLevel struct {
	ID         int64            `json:"id"`
	Name       string           `json:"name"`
	Curriculum ReviewCurriculum `json:"curriculum"`
}

type ReviewCurriculum struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	ShortName string `json:"short_name"`
}

// ResourceSummary is one resource in a review list.
type ResourceSummary struct {
	Kind        string     `json:"kind"`
	ID          string     `json:"id"`
	Title       string     `json:"title"`
	Type        string     `json:"type"`
	ClassName   string     `json:"class_name"`
	SubjectName string     `json:"subject_name"`
	Status      string     `json:"status"`
	PaperLabel  string     `json:"paper_label"`
	Mappings    int64      `json:"mappings"`
	ReviewedAt  *time.Time `json:"reviewed_at"`
}

// Review is one resource's review: its status, note, mappings and history.
type Review struct {
	ResourceSummary
	Note           string           `json:"note"`
	ReviewedByName string           `json:"reviewed_by_name"`
	Level          ReviewLevel      `json:"level"`
	MappingList    []Mapping        `json:"mappings"`
	History        []AlignmentEvent `json:"history"`
}

// Mapping is one place a resource covers.
type Mapping struct {
	ID           int64              `json:"id"`
	ClassLevelID int64              `json:"class_level_id"`
	ClassName    string             `json:"class_name"`
	SubjectID    int64              `json:"subject_id"`
	SubjectName  string             `json:"subject_name"`
	TopicID      *int64             `json:"topic_id"`
	TopicName    string             `json:"topic_name"`
	PartKind     string             `json:"part_kind"`
	PartLabel    string             `json:"part_label"`
	Pages        string             `json:"pages"`
	Marks        *int32             `json:"marks"`
	Competencies []MappedCompetency `json:"competencies"`
	Elements     []MappedElement    `json:"elements"`
}

type MappedCompetency struct {
	ID          int64  `json:"id"`
	Description string `json:"description"`
}

type MappedElement struct {
	ID   int64  `json:"id"`
	Kind string `json:"kind"`
	Code string `json:"code"`
	Name string `json:"name"`
}

// AlignmentEvent is one change to a review, kept for good.
type AlignmentEvent struct {
	Action    string         `json:"action"`
	Detail    map[string]any `json:"detail"`
	ActorName string         `json:"actor_name"`
	At        time.Time      `json:"at"`
}
