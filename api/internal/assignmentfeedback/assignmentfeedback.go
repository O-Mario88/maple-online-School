// Package assignmentfeedback serves a learner's marked assignment: the teacher's mark with its rubric and comment, and
// whatever the teacher sent with it, such as notes, a voice note, a video, pages they wrote on and practice. All of it
// comes from the mark itself, and what the teacher didn't send is left out.
package assignmentfeedback

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/assignmentwork"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerview"
	"github.com/O-Mario88/maple-online-School/api/internal/messages"
	"github.com/O-Mario88/maple-online-School/api/internal/nextsteps"
	"github.com/O-Mario88/maple-online-School/api/internal/peerreview"
	"github.com/O-Mario88/maple-online-School/api/internal/workfiles"
)

const (
	pathAssignment = "/api/v1/learner/assignments/{ref}/"
	learnerRole    = "student"
	// writesAMinute is how many first messages a learner can send a minute.
	writesAMinute = 10
)

// Links signs addresses for stored files and profile photos.
type Links interface {
	File(id string) string
	Links(ctx context.Context, users []int64) (map[int64]string, error)
}

// Blobs reads stored files.
type Blobs interface {
	Get(ctx context.Context, key string) ([]byte, error)
}

// Writer starts or continues a learner's conversation with a teacher.
type Writer interface {
	WriteTeacher(ctx context.Context, writer identity.User, teacher int64, subject, body string) (int64, error)
}

// Handler serves marked assignments.
type Handler struct {
	pool        *pgxpool.Pool
	blobs       Blobs
	links       Links
	writer      Writer
	requireUser func(http.Handler) http.Handler
	steps       nextsteps.Reader
}

func NewHandler(pool *pgxpool.Pool, blobs Blobs, links Links, writer Writer, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, blobs: blobs, links: links, writer: writer, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathAssignment+"feedback/", h.get)
		r.Get(pathAssignment+"feedback/pages.pdf", h.pagesPDF)
		r.Post(pathAssignment+"practice/", h.practise)
		r.With(identity.RateLimit(writesAMinute, time.Minute)).Post(pathAssignment+"feedback/messages/", h.write)
	})
}

var errNotMarked = errors.New("not marked yet")

// mark is the learner's own marked work named in the address, or an answer already sent.
func (h *Handler) mark(w http.ResponseWriter, r *http.Request) (mark, bool) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Assignments are for learners.")
		return mark{}, false
	}
	m, err := h.find(r.Context(), user.ID, chi.URLParam(r, "ref"))
	switch {
	case errors.Is(err, errNotMarked):
		httpx.WriteError(w, http.StatusNotFound, "not_marked", "Your teacher hasn't marked this work yet.")
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That assignment isn't one of yours.")
	case err != nil:
		serverError(w, "find the mark", err)
	default:
		return m, true
	}
	return mark{}, false
}

func (h *Handler) find(ctx context.Context, learner int64, ref string) (mark, error) {
	brief, err := assignmentwork.Find(ctx, h.pool, learner, ref)
	if err != nil {
		return mark{}, fmt.Errorf("the learner's copy: %w", err)
	}
	m, err := readMark(ctx, h.pool, brief)
	if errors.Is(err, pgx.ErrNoRows) {
		return mark{}, errNotMarked
	}
	return m, err
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	m, ok := h.mark(w, r)
	if !ok {
		return
	}
	out, err := h.describe(r.Context(), m)
	if err != nil {
		serverError(w, "read the feedback", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// pagesPDF is the pages the teacher wrote on, as one PDF.
func (h *Handler) pagesPDF(w http.ResponseWriter, r *http.Request) {
	m, ok := h.mark(w, r)
	if !ok {
		return
	}
	keys, err := pageKeys(r.Context(), h.pool, m.grade)
	if err != nil {
		serverError(w, "find the pages", err)
		return
	}
	if len(keys) == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Your teacher hasn't written on your pages.")
		return
	}
	scans := make([][]byte, len(keys))
	for i, key := range keys {
		data, err := h.blobs.Get(r.Context(), key)
		if err == nil {
			scans[i], err = workfiles.ScanPage(data)
		}
		if err != nil {
			serverError(w, "read a page", err)
			return
		}
	}
	pdf, err := workfiles.PagesPDF(scans)
	if err != nil {
		serverError(w, "make the PDF", err)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", `attachment; filename="Marked work.pdf"`)
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if _, err := w.Write(pdf); err != nil {
		slog.Warn("assignment feedback: send the PDF", "err", err)
	}
}

// practise marks the learner's answers to the practice and keeps the last try. The assignment's own mark never changes.
func (h *Handler) practise(w http.ResponseWriter, r *http.Request) {
	m, ok := h.mark(w, r)
	if !ok {
		return
	}
	if len(m.practice) == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There is no practice for this assignment.")
		return
	}
	var in struct {
		Picks []int32 `json:"picks"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || !answers(m.practice, in.Picks) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Answer every question, each with one of its choices.")
		return
	}
	result, err := keepPractice(r.Context(), h.pool, m.grade, m.practice, in.Picks)
	if err != nil {
		serverError(w, "keep the practice", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, result)
}

// answers is whether the picks answer every question with one of its choices.
func answers(questions []Question, picks []int32) bool {
	if len(picks) != len(questions) {
		return false
	}
	for i, q := range questions {
		if picks[i] < 0 || int(picks[i]) >= len(q.Options) {
			return false
		}
	}
	return true
}

func (h *Handler) write(w http.ResponseWriter, r *http.Request) {
	m, ok := h.mark(w, r)
	if !ok {
		return
	}
	var in struct {
		Body string `json:"body"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || strings.TrimSpace(in.Body) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Write a message to your teacher.")
		return
	}
	id, err := h.writer.WriteTeacher(r.Context(), identity.UserFrom(r.Context()), m.teacher, "About "+m.title, strings.TrimSpace(in.Body))
	var held messages.HeldBack
	switch {
	case errors.As(err, &held):
		httpx.WriteError(w, http.StatusBadRequest, "held_back", held.Reason)
	case errors.Is(err, messages.ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "This teacher is no longer on Maple.")
	case errors.Is(err, messages.ErrMessagingOff):
		httpx.WriteError(w, http.StatusForbidden, "messaging_off", "Your parent or guardian has switched off messaging teachers. Ask them to switch it on.")
	case err != nil:
		serverError(w, "write to the teacher", err)
	default:
		httpx.WriteJSON(w, http.StatusCreated, map[string]any{"thread_id": id})
	}
}

func correctOf(questions []Question, picks []int32) int {
	n := 0
	for i, q := range questions {
		if int(picks[i]) == q.Answer {
			n++
		}
	}
	return n
}

// WithNextSteps gives marked work whose teacher wrote no next step the one the learner's plan has for its outcomes.
func (h *Handler) WithNextSteps(read nextsteps.Reader) *Handler {
	h.steps = read
	return h
}

// nextStep is what the learner's own list says to do about an outcome of this work; "" where it says nothing. The mark
// is still read when the list can't be.
func (h *Handler) nextStep(ctx context.Context, m mark) string {
	if h.steps == nil {
		return ""
	}
	outcomes, err := outcomesOf(ctx, h.pool, m.assessment)
	if err != nil || len(outcomes) == 0 {
		if err != nil {
			slog.ErrorContext(ctx, "assignment feedback: outcomes", "assessment", m.assessment, "err", err)
		}
		return ""
	}
	steps, err := h.steps(ctx, learnerview.View{Learner: identity.UserFrom(ctx)})
	if err != nil {
		slog.ErrorContext(ctx, "assignment feedback: next steps", "assessment", m.assessment, "err", err)
		return ""
	}
	for _, s := range steps {
		if slices.Contains(outcomes, s.OutcomeID) {
			return s.Title + ". " + s.Why
		}
	}
	return ""
}

func (h *Handler) describe(ctx context.Context, m mark) (Feedback, error) {
	out := m.feedback()
	if out.NextSteps == "" {
		out.NextSteps = h.nextStep(ctx, m)
	}
	var err error
	if out.PeerReview, err = peerreview.Asked(ctx, h.pool, m.assessment); err != nil {
		return out, err
	}
	if out.PeerReviews, err = peerreview.For(ctx, h.pool, m.assessment, m.submission); err != nil {
		return out, err
	}
	photos, err := h.links.Links(ctx, []int64{m.teacher})
	if err != nil {
		return out, fmt.Errorf("the teacher's photo: %w", err)
	}
	if photo := photos[m.teacher]; photo != "" {
		out.Teacher.Photo = photo
	}
	if m.voice != nil {
		out.Voice = &Voice{URL: h.links.File(*m.voice), Seconds: m.voiceSeconds}
	}
	if m.video != nil {
		out.Video = &Video{URL: h.links.File(*m.video), Seconds: m.videoSeconds, Title: m.videoTitle, Text: m.videoText, Chapters: m.chapters, Transcript: m.transcript}
		if m.videoFrame != nil {
			out.Video.Frame = h.links.File(*m.videoFrame)
		}
	}
	pages, err := readPages(ctx, h.pool, m.grade)
	if err != nil {
		return out, err
	}
	if out.Thinking, err = assignmentwork.ThinkingOf(ctx, h.pool, m.brief); err != nil {
		return out, fmt.Errorf("the learner's thinking: %w", err)
	}
	out.Pages = slices.Clone(pages)
	for i := range out.Pages {
		out.Pages[i].Image = h.links.File(out.Pages[i].Image)
	}
	if len(pages) > 0 {
		out.PDFPath = strings.Replace(pathAssignment, "{ref}", m.ref, 1) + "feedback/pages.pdf"
	}
	if out.Practice != nil {
		if out.Practice.Result, err = readPractice(ctx, h.pool, m.grade, len(m.practice)); err != nil {
			return out, err
		}
	}
	return out, nil
}

func serverError(w http.ResponseWriter, doing string, err error) {
	slog.Error("assignment feedback: "+doing, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
