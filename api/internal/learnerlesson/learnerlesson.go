// Package learnerlesson serves a learner's lesson page (/learn/lesson): one lesson of a class they are
// enrolled in, with its summary, breadcrumb (subject, strand, topic) and level, its recording (or the live
// class it is still waiting for), where the learner is in it and whether they saved it, what it sets out to
// teach, its chapters, transcript and notes, the class's next lesson, its quick check with the learner's
// last answer, and the learner's activities in it. The learner answers the quick check, marks the notes
// read and saves the lesson here; their place in the video is kept by the video lessons API.
package learnerlesson

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/messages"
)

const (
	learnerRole = "student"
	pathLesson  = "/api/v1/learner/lesson/"
)

// Page is GET /api/v1/learner/lesson/?id=: the lesson named, or with none the one the learner last watched,
// else their latest that happened.
type Page struct {
	ID      int64  `json:"id"`
	Title   string `json:"title"`
	Summary string `json:"summary"`
	Subject string `json:"subject"`
	Strand  string `json:"strand"`
	Topic   string `json:"topic"`
	// How hard it is (Beginner, Intermediate, Advanced), else its class's level.
	Level   string    `json:"level"`
	Updated time.Time `json:"updated"`
	// Its newest recording; none when it hasn't been recorded.
	Recording *Recording `json:"recording"`
	// The live class it waits for, when it hasn't been recorded yet.
	Live       *Live     `json:"live"`
	Place      Place     `json:"place"`
	Saved      bool      `json:"saved"`
	Objectives []string  `json:"objectives"`
	Chapters   []Chapter `json:"chapters"`
	Transcript []Line    `json:"transcript"`
	// The questions the teacher put at moments of the recording.
	Prompts       []Prompt   `json:"prompts"`
	Notes         []string   `json:"notes"`
	Next          *Next      `json:"next"`
	InCourse      *InCourse  `json:"in_course"`
	Check         *Check     `json:"check"`
	Exercises     []Exercise `json:"exercises"`
	Activities    []Activity `json:"activities"`
	PracticePaper *int64     `json:"practice_paper"`
	Quiz          *int64     `json:"quiz"`
}

type Recording struct {
	URL     string `json:"url"`
	Seconds int64  `json:"seconds"`
}

type Live struct {
	Session int64     `json:"session"`
	Start   time.Time `json:"start"`
}

// Place is where the learner is in the video, and whether they finished it (or attended the lesson).
type Place struct {
	Seconds int64 `json:"seconds"`
	Done    bool  `json:"done"`
}

type Chapter struct {
	At    int64  `json:"at"`
	Title string `json:"title"`
}

type Line struct {
	At   int64  `json:"at"`
	Text string `json:"text"`
}

// InCourse is the lesson's place among its class's lessons, in the course page's order: the N-th Of them, with the
// lessons either side.
type InCourse struct {
	Class    int64  `json:"class"`
	Title    string `json:"title"`
	N        int    `json:"n"`
	Of       int    `json:"of"`
	Previous *Step  `json:"previous"`
	Next     *Step  `json:"next"`
}

// Step is a lesson to go to.
type Step struct {
	ID    int64  `json:"id"`
	Title string `json:"title"`
}

// Next is the course's next lesson: its topic (else the class) and its recording's length, where it has one.
type Next struct {
	ID      int64  `json:"id"`
	Title   string `json:"title"`
	Topic   string `json:"topic"`
	Seconds *int64 `json:"seconds"`
}

// Check is the lesson's quick check, without its answer, and the learner's last answer to it.
type Check struct {
	Question string   `json:"question"`
	Options  []string `json:"options"`
	Result   *Result  `json:"result"`
}

type Result struct {
	Choice  int    `json:"choice"`
	Correct bool   `json:"correct"`
	Note    string `json:"note"`
}

// Exercise is one to do after the lesson, opened in its subject (SubjectKey): those the teacher placed after it, or some
// from the end of its sub-topic where they placed none. Best is the learner's best checked score, null before one.
type Exercise struct {
	ID         int64  `json:"id"`
	Title      string `json:"title"`
	SubjectKey string `json:"subject_key"`
	Difficulty string `json:"difficulty"`
	Questions  int64  `json:"questions"`
	Attempts   int64  `json:"attempts"`
	Best       *int   `json:"best"`
	// Placed is whether the teacher put it after this lesson.
	Placed bool `json:"placed"`
}

// Activity is one thing the lesson asks of the learner: watch, notes, check, exercise, practice or quiz; practice is
// done once the learner finishes its practice paper.
type Activity struct {
	Key  string `json:"key"`
	Done bool   `json:"done"`
}

type Handler struct {
	pool        *pgxpool.Pool
	gate        *access.Gate
	writer      messages.TeacherWriter
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, gate: access.NewGate(pool), writer: messages.NewPostgresStore(pool), requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathLesson, h.get)
		r.Post(pathLesson+"{id}/check/", h.answer)
		r.Put(pathLesson+"{id}/prompts/{prompt}/", h.reply)
		r.Get(classQuestionsPath, h.classQuestions)
		r.Put(classQuestionsPath+"{question}/", h.answerClass)
		r.Put(pathLesson+"{id}/notes-read/", h.notesRead)
		r.With(identity.RateLimit(messages.FaultsAMinute, time.Minute)).Post(pathLesson+"{id}/video-fault/", h.videoFault)
		r.Put(pathLesson+"{id}/saved/", h.save)
		r.Delete(pathLesson+"{id}/saved/", h.unsave)
	})
}

func serverError(w http.ResponseWriter, what string, err error) {
	if !errors.Is(err, context.Canceled) {
		slog.Error(what, "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// learner is the signed-in learner, having answered the request itself when the caller isn't one.
func learner(w http.ResponseWriter, r *http.Request) (int64, bool) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Lessons here are for learners.")
		return 0, false
	}
	return user.ID, true
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	var named *int64
	if raw := r.URL.Query().Get("id"); raw != "" {
		id, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || id <= 0 {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "That isn't a lesson.")
			return
		}
		named = &id
	}
	page, found, err := h.page(r.Context(), user, named)
	if err != nil {
		serverError(w, "learner lesson", err)
		return
	}
	if !found {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There's no such lesson in your classes.")
		return
	}
	// A lesson with nothing to watch yet uses none of the plan.
	if page.Recording != nil && !h.gate.Admit(w, r, access.KindLesson, page.ID) {
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}
