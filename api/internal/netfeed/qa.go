package netfeed

import (
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// The question-and-answer, comment, report and moderation endpoints.

var showNames = map[Show]string{ShowNone: "none", ShowOwn: "own", ShowAll: "all"}

type textJSON struct {
	Body     string `json:"body"`
	Feedback string `json:"feedback"`
	Helpful  bool   `json:"helpful"`
	// Attachments are the voice notes and files sent with feedback.
	Attachments []Attachment `json:"attachments"`
	Reason      string       `json:"reason"`
	Decision    string       `json:"decision"`
}

func (h *Handler) read(w http.ResponseWriter, r *http.Request) (textJSON, bool) {
	var in textJSON
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send it as JSON.")
		return in, false
	}
	return in, true
}

func within(s string, min, max int) bool {
	n := utf8.RuneCountInString(strings.TrimSpace(s))
	return n >= min && n <= max
}

func (h *Handler) answer(w http.ResponseWriter, r *http.Request) {
	in, ok := h.read(w, r)
	if !ok {
		return
	}
	if !within(in.Body, 1, maxBody) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Write your answer (up to 4,000 characters).")
		return
	}
	v, id, err := h.target(r)
	if err != nil {
		fail(w, err)
		return
	}
	answer, err := h.store.Answer(r.Context(), v, id, strings.TrimSpace(in.Body), time.Now())
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": answer})
}

type answerJSON struct {
	ID          int64      `json:"id"`
	LearnerName string     `json:"learner_name"`
	Mine        bool       `json:"mine"`
	Body        string     `json:"body"`
	Helpful     bool       `json:"helpful"`
	Feedback    string     `json:"feedback"`
	FeedbackAt  *time.Time `json:"feedback_at"`
	// FeedbackFiles are the voice notes and files sent with the feedback.
	FeedbackFiles []feedbackFileJSON `json:"feedback_files"`
	CreatedAt     time.Time          `json:"created_at"`
}

func (h *Handler) answers(w http.ResponseWriter, r *http.Request) {
	v, id, err := h.target(r)
	if err != nil {
		fail(w, err)
		return
	}
	show, rows, err := h.store.Answers(r.Context(), v, id)
	if err != nil {
		fail(w, err)
		return
	}
	files, err := h.attachmentsOf(r.Context(), rows)
	if err != nil {
		fail(w, err)
		return
	}
	out := make([]answerJSON, 0, len(rows))
	for _, a := range rows {
		x := answerJSON{ID: a.ID, LearnerName: a.LearnerName, Mine: a.LearnerID == v.ID, Body: a.Body, Helpful: a.Helpful, Feedback: a.Feedback,
			FeedbackFiles: files[a.ID], CreatedAt: a.CreatedAt.Time}
		if a.FeedbackAt.Valid {
			at := a.FeedbackAt.Time
			x.FeedbackAt = &at
		}
		out = append(out, x)
	}
	res := page(out)
	res["shown"] = showNames[show]
	httpx.WriteJSON(w, http.StatusOK, res)
}

func (h *Handler) feedback(w http.ResponseWriter, r *http.Request) {
	in, ok := h.read(w, r)
	if !ok {
		return
	}
	if !within(in.Feedback, 0, maxComment) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Keep feedback under 2,000 characters.")
		return
	}
	// Feedback with nothing in it would mark the answer reviewed without telling the learner anything (audit D-28).
	if strings.TrimSpace(in.Feedback) == "" && len(in.Attachments) == 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Write your feedback, or add a voice note or a file.")
		return
	}
	v, id, err := h.target(r)
	if err == nil {
		err = h.store.Feedback(r.Context(), v, id, strings.TrimSpace(in.Feedback), in.Helpful, in.Attachments)
	}
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": id, "helpful": in.Helpful})
}

func (h *Handler) comment(w http.ResponseWriter, r *http.Request) {
	in, ok := h.read(w, r)
	if !ok {
		return
	}
	if !within(in.Body, 1, maxComment) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Write your comment (up to 2,000 characters).")
		return
	}
	v, id, err := h.target(r)
	if err != nil {
		fail(w, err)
		return
	}
	cid, status, err := h.store.Comment(r.Context(), v, id, strings.TrimSpace(in.Body))
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": cid, "status": status})
}

type commentJSON struct {
	ID         int64     `json:"id"`
	AuthorName string    `json:"author_name"`
	AuthorRole string    `json:"author_role"`
	Body       string    `json:"body"`
	Status     string    `json:"status"`
	CreatedAt  time.Time `json:"created_at"`
}

func (h *Handler) comments(w http.ResponseWriter, r *http.Request) {
	v, id, err := h.target(r)
	if err != nil {
		fail(w, err)
		return
	}
	rows, err := h.store.Comments(r.Context(), v, id)
	if err != nil {
		fail(w, err)
		return
	}
	out := make([]commentJSON, 0, len(rows))
	for _, c := range rows {
		out = append(out, commentJSON{ID: c.ID, AuthorName: c.AuthorName, AuthorRole: c.AuthorRole, Body: c.Body, Status: c.Status, CreatedAt: c.CreatedAt.Time})
	}
	httpx.WriteJSON(w, http.StatusOK, page(out))
}

func (h *Handler) report(w http.ResponseWriter, r *http.Request) {
	in, ok := h.read(w, r)
	if !ok {
		return
	}
	if !within(in.Reason, minReason, maxReason) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say what is wrong with this post.")
		return
	}
	v, id, err := h.target(r)
	if err == nil {
		err = h.store.Report(r.Context(), v, id, strings.TrimSpace(in.Reason))
	}
	if err != nil {
		fail(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type queueJSON struct {
	ID         int64     `json:"id"`
	Kind       string    `json:"kind"`
	Body       string    `json:"body"`
	Status     string    `json:"status"`
	AuthorName string    `json:"author_name"`
	AuthorRole string    `json:"author_role"`
	Reports    int       `json:"reports"`
	Reasons    string    `json:"reasons"`
	CreatedAt  time.Time `json:"created_at"`
}

func (h *Handler) queue(w http.ResponseWriter, r *http.Request) {
	v, err := h.viewer(r)
	if err != nil {
		fail(w, err)
		return
	}
	rows, err := h.store.Queue(r.Context(), v)
	if err != nil {
		fail(w, err)
		return
	}
	out := make([]queueJSON, 0, len(rows))
	for _, q := range rows {
		out = append(out, queueJSON{ID: q.ID, Kind: q.Kind, Body: q.Body, Status: q.Status, AuthorName: q.AuthorName, AuthorRole: q.AuthorRole, Reports: int(q.Reports), Reasons: q.Reasons, CreatedAt: q.CreatedAt.Time})
	}
	httpx.WriteJSON(w, http.StatusOK, page(out))
}

func (h *Handler) moderate(w http.ResponseWriter, r *http.Request) {
	in, ok := h.read(w, r)
	if !ok {
		return
	}
	if in.Decision != "publish" && in.Decision != "remove" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose publish or remove.")
		return
	}
	v, id, err := h.target(r)
	if err == nil {
		err = h.store.Moderate(r.Context(), v, id, in.Decision == "publish")
	}
	if err != nil {
		fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": id, "decision": in.Decision})
}
