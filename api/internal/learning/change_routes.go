package learning

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/setpapers"
	"github.com/O-Mario88/maple-online-School/api/internal/workattach"
)

const maxWithdrawReason = 500

// ownWork is the teacher and the assignment in the address. It writes the refusal itself.
func (h *Handler) ownWork(w http.ResponseWriter, r *http.Request) (author, id int64, ok bool) {
	user, sc, ok := h.scope(w, r)
	if !ok {
		return 0, 0, false
	}
	if !sc.IsStaff() {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only the teacher who set an assignment can change it.")
		return 0, 0, false
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		writeNotFound(w)
		return 0, 0, false
	}
	return user.ID, id, true
}

// updateAssessment saves the whole of an assignment again, as its author now wants it.
func (h *Handler) updateAssessment(w http.ResponseWriter, r *http.Request) {
	author, id, ok := h.ownWork(w, r)
	if !ok {
		return
	}
	var req createAssessmentRequest
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	// The store knows the due time the work already has, so it judges one that has passed.
	in, problem := validateAssessment(req, author, time.Time{})
	if problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
		return
	}
	a, err := h.store.UpdateAssessment(r.Context(), id, in)
	if err != nil {
		writeWorkError(w, "save the assignment's changes", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, a)
}

func (h *Handler) withdraw(w http.ResponseWriter, r *http.Request) {
	author, id, ok := h.ownWork(w, r)
	if !ok {
		return
	}
	var in struct {
		Reason string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	reason := strings.TrimSpace(in.Reason)
	if reason == "" || utf8.RuneCountInString(reason) > maxWithdrawReason {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say why, in up to 500 characters. Learners see it.")
		return
	}
	if err := h.store.Withdraw(r.Context(), author, id, reason); err != nil {
		writeWorkError(w, "withdraw the assignment", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) deleteDraft(w http.ResponseWriter, r *http.Request) {
	author, id, ok := h.ownWork(w, r)
	if !ok {
		return
	}
	if err := h.store.DeleteDraft(r.Context(), author, id); err != nil {
		writeWorkError(w, "delete the draft", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// workRefusals are the reasons work can't be saved or changed as asked, in the teacher's words.
var workRefusals = []struct {
	err          error
	status       int
	code, detail string
}{
	{ErrNotYourClass, http.StatusBadRequest, "invalid", "Choose classes you teach."},
	{ErrNobodyReached, http.StatusBadRequest, "no_learners", "Nobody would receive this yet. Choose a class with learners in it, or save it as a draft."},
	{workattach.ErrNotTheirs, http.StatusBadRequest, "invalid", "One of the attachments can't be given to learners. Choose your own files, your school's or Maple's published ones."},
	{errUnknownTopic, http.StatusBadRequest, "invalid", "Choose the topic and its learning outcomes from the curriculum."},
	{errOtherOutcomes, http.StatusBadRequest, "invalid", "Choose the topic and its learning outcomes from the curriculum."},
	{errPastDue, http.StatusBadRequest, "invalid", "The due date has already passed. Choose a later date."},
	{errHandedIn, http.StatusConflict, "handed_in", "Learners have handed this in, so its marks, format, rubric, topic and classes stay as they are. You can still change its title, instructions, files and due date, or add a class."},
	{errStillSet, http.StatusConflict, "still_set", "This work was set for learners, so it can't become a draft or be deleted. Withdraw it instead."},
	{errNotSet, http.StatusConflict, "not_set", "This work isn't set for anybody now."},
	{errWithLearner, http.StatusConflict, "returned", "This work is back with the learner. Mark it once they hand it in again."},
	{setpapers.ErrPaper, http.StatusConflict, "paper", "This is a past paper. Mark its answers one by one, then send the result."},
	{setpapers.ErrNoPaper, http.StatusBadRequest, "invalid", "Choose a past paper that has questions."},
	{setpapers.ErrOtherClass, http.StatusBadRequest, "invalid", "That paper is of another curriculum than your class's. Choose another one."},
	{setpapers.ErrTimes, http.StatusBadRequest, "invalid", "Say when the paper opens and when it closes, with the closing time after the opening."},
	{setpapers.ErrTooShort, http.StatusBadRequest, "too_short", "The paper is open for less time than it takes. Close it later."},
	{setpapers.ErrStarted, http.StatusConflict, "started", "A learner has started this paper, so the paper, how it is taken and when it opened stay as they are. You can still move its closing time."},
	{setpapers.ErrClosed, http.StatusConflict, "closed", "This paper has closed and its answers are open to your learners. Set it again as new work instead."},
	{setpapers.ErrNotOnePaper, http.StatusConflict, "still_set", "Work that is set can't turn into a past paper, or a past paper into other work. Withdraw it and set new work."},
	{errDeleteBlocked, http.StatusConflict, "in_use", "This draft is used elsewhere in Maple, so it can't be deleted."},
}

func writeWorkError(w http.ResponseWriter, doing string, err error) {
	if errors.Is(err, ErrNotFound) {
		writeNotFound(w)
		return
	}
	for _, no := range workRefusals {
		if errors.Is(err, no.err) {
			httpx.WriteError(w, no.status, no.code, no.detail)
			return
		}
	}
	serverError(w, doing, err)
}
