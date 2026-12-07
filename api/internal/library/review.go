package library

import (
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// Review statuses (§46, docs/curriculum-cbc.md 6c). Maple's one review covers the mapping and the content, so the
// specification's "curriculum mapping under review" is part of submitted.
const (
	StatusDraft            = "draft"
	StatusSubmitted        = "submitted"
	StatusChangesRequested = "changes_requested"
	StatusApproved         = "approved"
	StatusPublished        = "published"
)

// Who a review was for, and its two decisions.
const (
	ReviewedAsSchool = "school"
	ReviewedAsMaple  = "maple"
	decisionApproved = "approved"
	decisionChanges  = "changes_requested"
	maxReviewNote    = 2_000
)

// reviewChecks are what a reviewer confirms before approving (§46): curriculum classification, class and subject,
// topic and outcomes, correctness, competency-based approach, assessment method, copyright, accessibility and age
// appropriateness.
var reviewChecks = []string{"classification", "class_subject", "topic_outcomes", "correctness", "competency_approach",
	"assessment", "copyright", "accessibility", "age"}

// Outcome is a learning outcome an item covers.
type Outcome struct {
	ID          int64  `json:"id"`
	Description string `json:"description"`
}

func outcomeIDs(outcomes []Outcome) []int64 {
	out := make([]int64, 0, len(outcomes))
	for _, o := range outcomes {
		out = append(out, o.ID)
	}
	return out
}

// Review is a reviewer's latest decision on an item.
type Review struct {
	ReviewedAs   string    `json:"reviewed_as"`
	Decision     string    `json:"decision"`
	Checks       []string  `json:"checks"`
	Note         string    `json:"note"`
	ReviewerName string    `json:"reviewer_name"`
	ReviewedAt   time.Time `json:"reviewed_at"`
	// Stage is the stage of a Maple book the review decided (N6c); nil for 6c's one review.
	Stage *string `json:"stage"`
	// Score is a chapter's score at quality assurance, nil otherwise.
	Score *Score `json:"score"`
}

// ReviewSchool is a school whose library the viewer reviews.
type ReviewSchool struct {
	ID        int64      `json:"id"`
	Name      string     `json:"name"`
	Required  bool       `json:"required"`
	SetByName string     `json:"set_by_name"`
	SetAt     *time.Time `json:"set_at"`
}

// ReviewQueue is what waits for the viewer's decision.
type ReviewQueue struct {
	Schools []ReviewSchool `json:"schools"`
	Items   []Item         `json:"items"`
	// ReviewedLibraries: the viewer's schools whose library reviews what they add before learners see it.
	ReviewedLibraries []int64 `json:"reviewed_libraries"`
}

// Decision is a reviewer's answer on an item.
type Decision struct {
	Decision string      `json:"decision"`
	Checks   []string    `json:"checks"`
	Note     string      `json:"note"`
	Score    *ScoreInput `json:"score"`
	step     reviewStep
}

// check validates a decision, returning a message for a 400. Approving needs every check; asking for changes needs
// a note saying what to change.
func (d Decision) check() string {
	if d.Score != nil {
		return "Only quality assurance scores a chapter."
	}
	for _, c := range d.Checks {
		if !slices.Contains(reviewChecks, c) {
			return "Unknown check " + strconv.Quote(c) + "."
		}
	}
	switch {
	case utf8.RuneCountInString(d.Note) > maxReviewNote:
		return "Keep the note to 2,000 characters."
	case d.Decision == "approve":
		for _, c := range reviewChecks {
			if !slices.Contains(d.Checks, c) {
				return "Confirm every check before approving."
			}
		}
	case d.Decision == "request_changes":
		if d.Note == "" {
			return "Say what the author should change."
		}
	default:
		return "Approve, or request changes with a note for the author."
	}
	return ""
}

// recorded is the decision as it is stored.
func (d Decision) recorded() string {
	if d.Decision == "approve" {
		return decisionApproved
	}
	return decisionChanges
}

// reviewStatus is where an item stands in review.
func reviewStatus(i Item) string {
	switch {
	case i.VisibilityScope == Private:
		return StatusDraft
	case i.PublicationStatus == UnderReview:
		return StatusSubmitted
	case i.PublicationStatus == Rejected:
		return StatusChangesRequested
	case i.Approved:
		return StatusApproved
	}
	return StatusPublished
}

// seesReview: a reviewer's note is for the item's author, its school's leaders and, for Maple-wide items, Maple's
// administrators; never for learners.
func (v Viewer) seesReview(i Item) bool {
	return i.UploadedBy == v.UserID ||
		(i.OwnerInstitution != nil && slices.Contains(v.Leaders, *i.OwnerInstitution)) ||
		(v.isAdmin() && i.VisibilityScope == Global)
}

// notReviewable marks an item nobody reviews (a draft or a class's item), as opposed to one the viewer may not.
const notReviewable = "none"

// reviewerOf says whom the viewer reviews the item for, or why they may not.
func reviewerOf(v Viewer, i Item) (as, refusal string) {
	switch {
	case i.VisibilityScope == Global && v.isAdmin():
		return ReviewedAsMaple, ""
	case i.VisibilityScope == Global:
		return "", "Only Maple administrators review items for every learner."
	case i.VisibilityScope == Institution && i.OwnerInstitution != nil && v.reviewsFor(*i.OwnerInstitution):
		return ReviewedAsSchool, ""
	case i.VisibilityScope == Institution:
		return "", "Only the school's headteacher, deputy or director of studies review its library."
	}
	return notReviewable, "Only items for a school's library or every learner are reviewed."
}

// moderate records a reviewer's decision on an item waiting for them (§46).
func (h *Handler) moderate(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	item, ok := h.visible(w, r, v, chi.URLParam(r, "id"))
	if !ok {
		return
	}
	as, refusal := reviewerOf(v, item)
	switch {
	case refusal != "" && as == notReviewable:
		badRequest(w, refusal)
		return
	case refusal != "":
		forbidden(w, refusal)
		return
	case item.UploadedBy == v.UserID:
		forbidden(w, "Nobody reviews their own item.")
		return
	case item.PublicationStatus != UnderReview:
		badRequest(w, "This item is not waiting for review.")
		return
	}
	var in Decision
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send a decision of approve or request_changes.")
		return
	}
	in.Note = strings.TrimSpace(in.Note)
	msg := in.check()
	if item.ReviewStage != nil {
		in.step.stage = *item.ReviewStage
		msg = in.checkStage(in.step.stage)
	}
	if msg != "" {
		badRequest(w, msg)
		return
	}
	if refusal := item.refusesReviewer(v); refusal != "" {
		forbidden(w, refusal)
		return
	}
	d := draftOf(item)
	if in.Decision == "approve" && !d.placed() {
		badRequest(w, "Place it on the curriculum before approving: ask its author for its class, subject and topic.")
		return
	}
	if in.Decision == "approve" {
		in.step.next = stageAfter(in.step.stage)
	}
	switch {
	case in.Decision == "approve" && in.step.next != "":
		d.RejectionReason = "" // a book passes to its next stage and waits there
	case in.Decision == "approve":
		d.Status, d.Moderation, d.RejectionReason = Published, "approved", ""
	default:
		d.Status, d.Moderation, d.RejectionReason = Rejected, "rejected", in.Note
	}
	if writeFailed(w, h.store.Decide(r.Context(), v.UserID, item, d, as, in), "review item") {
		return
	}
	itemID, _ := parseID(item.ID)
	h.respond(w, r, v, itemID, http.StatusOK)
}

// reviewQueue lists what waits for the viewer's decision and the schools whose library they review.
func (h *Handler) reviewQueue(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	q, err := h.store.ReviewQueue(r.Context(), v)
	if err != nil {
		serverError(w, "review queue", err)
		return
	}
	for i, item := range q.Items {
		q.Items[i] = h.signItem(item)
	}
	httpx.WriteJSON(w, http.StatusOK, q)
}

// setSchoolReview turns a school's library review on or off.
func (h *Handler) setSchoolReview(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	school, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil || !v.reviewsFor(school) {
		forbidden(w, "Only the school's headteacher, deputy or director of studies decide whether its library is reviewed.")
		return
	}
	var in struct {
		Required *bool `json:"required"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Required == nil {
		badRequest(w, "Send required: true or false.")
		return
	}
	got, err := h.store.SetSchoolReview(r.Context(), v.UserID, school, *in.Required)
	if err != nil {
		serverError(w, "set school review", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, got)
}
