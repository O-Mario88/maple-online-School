// Package classsquads is how a class's study squad is looked after (academic workflow audit of 24 Dec 2026, F-57).
// The class's teacher and the school's leaders read the squad, take a message out of it, take a learner out of it or
// put them back, and answer what a member reports; each of those is written to the school's activity log. A member
// reports a message, or the squad, from the squad itself. Nobody else is told a squad exists: every other caller
// gets Not found.
//
// A squad is made by the teacher of a class, for the one subject that class teaches (Edwin, 24 December 2026): the
// teacher says what it is for and places the class's learners in it (make.go), sets it up, opens its chat and runs
// its members (run.go, settings.go). A learner may be in several squads of a class. A school's leaders and the
// co-moderator the teacher names look after a squad, and do not run it.
//
// A report is read only by the people who look after the squad, never by other members. A squad that belongs to no
// class has nobody to look after it and is not served; one that has ended is kept, and only its log is read (log.go).
package classsquads

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/squadchat"
)

const (
	pathList   = "/api/v1/class-squads/"
	pathOne    = "/api/v1/class-squads/{squad}/"
	pathReport = "/api/v1/learner/squads/{slug}/reports/"

	// maxReason is the longest reason or answer a member of staff gives; maxReport the longest report.
	maxReason = 300
	maxReport = 500
	// messagesShown is how many of the squad's latest messages staff are sent.
	messagesShown = 200
)

var (
	errNotFound  = errors.New("not found")
	errNotMember = errors.New("not a member of the squad")
)

// Squad is a squad in the list of those a person looks after.
type Squad struct {
	ID         int64  `json:"id"`
	Slug       string `json:"slug"`
	Name       string `json:"name"`
	Subject    string `json:"subject"`
	Class      int64  `json:"class_id"`
	ClassTitle string `json:"class_title"`
	Topic      string `json:"topic"`
	Members    int    `json:"members"`
	Messages   int    `json:"messages"`
	OpenCases  int    `json:"open_cases"`
	// Questions are those nobody has answered yet, and Disputes the messages a learner challenged that the teacher has
	// not settled.
	Questions int `json:"open_questions"`
	Disputes  int `json:"disputes"`
	// Next is the squad's next study session, or the one that is running; null for none.
	Next   *Next  `json:"next_session"`
	Chat   string `json:"chat"`
	Setup  Setup  `json:"setup"`
	People []Face `json:"people"`
}

// Next is a session still to come or running now.
type Next struct {
	ID     int64     `json:"id"`
	Title  string    `json:"title"`
	Starts time.Time `json:"starts_at"`
	Way    string    `json:"way"`
}

// Face is a learner in a squad as its card shows them.
type Face struct {
	Learner int64  `json:"learner_id"`
	Name    string `json:"name"`
	Photo   string `json:"photo"`
}

// Removal is when a message or a member was taken out, by whom and why.
type Removal struct {
	At     time.Time `json:"at"`
	By     string    `json:"by"`
	Reason string    `json:"reason"`
}

// Member is a learner who joined the squad. InClass is whether they have a place in the class today; MutedUntil the
// last day they may not write, "" when they may.
type Member struct {
	Learner int64     `json:"learner_id"`
	Name    string    `json:"name"`
	Joined  time.Time `json:"joined_at"`
	InClass bool      `json:"in_class"`
	Photo   string    `json:"photo"`
	Role    string    `json:"role"`
	Muted   string    `json:"muted_until"`
	Removed *Removal  `json:"removed"`
}

// Message is one message in the squad. One that was taken out is still here, with Removed set. Activity is the
// activity whose discussion it belongs to (null for the squad's own room), and Staff marks one the class's teacher
// wrote there; Learner is whoever wrote it.
type Message struct {
	ID         int64     `json:"id"`
	Learner    *int64    `json:"learner_id"`
	Name       string    `json:"name"`
	Photo      string    `json:"photo"`
	Sent       time.Time `json:"sent_at"`
	Text       string    `json:"text"`
	Activity   *int64    `json:"activity_id"`
	Staff      bool      `json:"staff"`
	State      string    `json:"state"`
	Pinned     bool      `json:"pinned"`
	Verified   bool      `json:"verified"`
	Correction string    `json:"correction"`
	Removed    *Removal  `json:"removed"`
	// Part is what the message is to the others in the squad's own room.
	squadchat.Part
}

// Detail is one squad as the people who look after it read it.
type Detail struct {
	ID         int64     `json:"id"`
	Slug       string    `json:"slug"`
	Name       string    `json:"name"`
	Subject    string    `json:"subject"`
	Class      int64     `json:"class_id"`
	ClassTitle string    `json:"class_title"`
	Chat       string    `json:"chat"`
	Setup      Setup     `json:"setup"`
	Settings   Shown     `json:"settings"`
	Topic      *Topic    `json:"topic"`
	Outcomes   []string  `json:"outcomes"`
	Members    []Member  `json:"members"`
	Messages   []Message `json:"messages"`
}

// reported answers a member's report. Notified is whether the squad has a teacher who was told; a squad that
// belongs to no class has nobody, and the app says so instead of promising a review.
type reported struct {
	ID       int64 `json:"id"`
	Notified bool  `json:"notified"`
}

// Handler serves the routes.
type Handler struct {
	store       *store
	groups      grouper
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{store: &store{pool: pool}, requireUser: requireUser}
}

// WithSquadChat says whether this API was started with squad chat on; until it is, no squad's chat can be opened.
func (h *Handler) WithSquadChat(on bool) *Handler {
	h.store.squadChat = on
	return h
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathList, h.list)
		r.Post(pathList, h.create)
		r.Get(pathList+"roster/", h.roster)
		r.Post(pathList+"groups/", h.createGroups)
		r.Post(pathList+"groups/suggest/", h.suggest)
		r.Get(pathList+"from-class/", h.classesWaiting)
		r.Post(pathList+"from-class/{session}/", h.openFromClass)
		r.Get(pathList+"tasks/", h.tasks)
		r.Get(pathList+"{squad}/tasks/", h.projects)
		r.Post(pathList+"{squad}/tasks/", h.giveTask)
		r.Post(pathList+"{squad}/tasks/{activity}/remind/", h.remind)
		r.Get(pathList+"log/", h.log)
		r.Get(pathOne, h.one)
		r.Get(pathOne+"resources/", h.resources)
		r.Post(pathOne+"resources/", h.giveResource)
		r.Post(pathOne+"resources/remove/", h.takeResource)
		r.Get(pathOne+"progress/", h.progress)
		r.Put(pathOne+"settings/", h.saveSettings)
		r.Post(pathOne+"moderate/", h.moderate)
		r.Post(pathOne+"chat/", h.setChat)
		r.Post(pathOne+"end/", h.end)
		r.Post(pathOne+"members/{learner}/role/", h.setRole)
		r.Post(pathOne+"members/{learner}/mute/", h.mute)
		r.Post(pathOne+"members/{learner}/move/", h.move)
		r.Post(pathOne+"members/", h.addMembers)
		r.Post(pathOne+"messages/{message}/remove/", h.removeMessage)
		r.Get(pathList+"cases/", h.cases)
		r.Post(pathList+"cases/{case}/decide/", h.decide)
		r.Post(pathOne+"messages/", h.post)
		r.Post(pathOne+"messages/{message}/restore/", h.restoreMessage)
		r.Post(pathOne+"messages/{message}/escalate/", h.escalateMessage)
		r.Post(pathOne+"messages/{message}/pin/", h.pin)
		r.Post(pathOne+"messages/{message}/verify/", h.verify)
		r.Post(pathOne+"messages/{message}/correct/", h.correct)
		r.Post(pathOne+"messages/{message}/answered/", h.answered)
		r.Get(pathOne+"messages/{message}/file/", h.messageFile)
		r.Post(pathOne+"members/{learner}/remove/", h.removeMember)
		r.Post(pathOne+"members/{learner}/restore/", h.restoreMember)
		r.Post(pathReport, h.report)
		r.Get(pathOne+"invitations/", h.invited)
		r.Post(pathOne+"invitations/", h.invite)
		r.Post(pathOne+"invitations/{invitation}/withdraw/", h.withdraw)
		r.Get(pathInvited, h.asked)
		r.Post(pathInvited+"{invitation}/", h.reply)
		r.Post(pathLeave, h.leave)
		r.Put(pathAsk, h.ask)
		r.Get(pathRequests, h.joinRequests)
		r.Post(pathRequests+"{request}/answer/", h.answerRequest)
		h.mountSessions(r)
	})
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	squads, err := h.store.list(r.Context(), callerOf(r))
	if err != nil {
		fail(w, "list class squads", err)
		return
	}
	classes, err := h.store.choices(r.Context(), callerOf(r))
	if err != nil {
		fail(w, "list class squads", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"squads": squads, "classes": classes})
}

func (h *Handler) one(w http.ResponseWriter, r *http.Request) {
	sq, ok := h.squad(w, r)
	if !ok {
		return
	}
	out, err := h.store.detail(r.Context(), sq, callerOf(r))
	if err != nil {
		fail(w, "read a class squad", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// create is the class's teacher making a study squad for the one subject their class teaches.
func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	var in NewSquad
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Class <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the class, what the squad is for and its learners.")
		return
	}
	in.Settings = in.trimmed()
	if why := in.problem(); why != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", why)
		return
	}
	if !learnersOK(w, in.Learners) {
		return
	}
	out, err := h.store.create(r.Context(), identity.UserFrom(r.Context()).ID, in)
	h.made(w, http.StatusCreated, out, err)
}

// addMembers is the class's teacher placing more of the class's learners in one of its squads.
func (h *Handler) addMembers(w http.ResponseWriter, r *http.Request) {
	squad, err := strconv.ParseInt(chi.URLParam(r, "squad"), 10, 64)
	if err != nil || squad <= 0 {
		notFound(w)
		return
	}
	var in struct {
		Learners []int64 `json:"learner_ids"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || len(in.Learners) == 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose the learners to add.")
		return
	}
	if !learnersOK(w, in.Learners) {
		return
	}
	out, err := h.store.addMembers(r.Context(), identity.UserFrom(r.Context()).ID, squad, in.Learners)
	h.made(w, http.StatusOK, out, err)
}

// learnersOK is whether the learners a teacher chose can be read as a list: each once, and not too many.
func learnersOK(w http.ResponseWriter, learners []int64) bool {
	seen := make(map[int64]bool, len(learners))
	for _, id := range learners {
		if id <= 0 || seen[id] {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose each learner once.")
			return false
		}
		seen[id] = true
	}
	if len(learners) > maxPlaced {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Add up to 60 learners at a time.")
		return false
	}
	return true
}

// made answers a teacher who made a squad or placed learners in one.
func (h *Handler) made(w http.ResponseWriter, status int, out Detail, err error) {
	var no refused
	switch {
	case errors.As(err, &no):
		httpx.WriteError(w, no.status, no.code, no.why)
	case errors.Is(err, errNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such class or study squad of yours.")
	case errors.Is(err, errNoSubject):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "A study squad is for one subject. Choose a class that teaches one subject.")
	case errors.Is(err, errNotInClass):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Every learner in a study squad must have a place in its class.")
	case err != nil:
		fail(w, "make a class squad", err)
	default:
		httpx.WriteJSON(w, status, out)
	}
}

func (h *Handler) removeMember(w http.ResponseWriter, r *http.Request) {
	h.change(w, r, "learner", true, h.store.removeMember)
}

func (h *Handler) restoreMember(w http.ResponseWriter, r *http.Request) {
	h.change(w, r, "learner", false, h.store.restoreMember)
}

// change runs one of the things staff do to a squad: it finds the squad the caller looks after, reads the thing's id
// from the path and, where one is needed, the words that go with it (a reason, or the answer to a report).
func (h *Handler) change(w http.ResponseWriter, r *http.Request, param string, needsWords bool, do changeFunc) {
	sq, ok := h.squad(w, r)
	if !ok {
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, param), 10, 64)
	if err != nil || id <= 0 {
		notFound(w)
		return
	}
	words := ""
	if needsWords {
		if words, ok = wordsFrom(w, r); !ok {
			return
		}
	}
	err = do(r.Context(), sq, identity.UserFrom(r.Context()).ID, id, words)
	var no refused
	if errors.As(err, &no) {
		httpx.WriteError(w, no.status, no.code, no.why)
		return
	}
	if errors.Is(err, errNotFound) {
		notFound(w)
		return
	}
	if err != nil {
		fail(w, "change a class squad", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// wordsFrom reads the reason for taking something out, or the answer to a report: a few words, always given.
func wordsFrom(w http.ResponseWriter, r *http.Request) (string, bool) {
	var in struct {
		Reason string `json:"reason"`
		Note   string `json:"note"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say why, in a few words.")
		return "", false
	}
	words := strings.TrimSpace(in.Reason + in.Note)
	if words == "" || utf8.RuneCountInString(words) > maxReason {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say why, in a few words (up to 300 characters).")
		return "", false
	}
	return words, true
}

// squad is the squad in the path, when the caller looks after it; otherwise it answers Not found.
func (h *Handler) squad(w http.ResponseWriter, r *http.Request) (squadRef, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "squad"), 10, 64)
	if err != nil || id <= 0 {
		notFound(w)
		return squadRef{}, false
	}
	sq, err := h.store.lookedAfter(r.Context(), identity.UserFrom(r.Context()).ID, id)
	if errors.Is(err, errNotFound) {
		notFound(w)
		return squadRef{}, false
	}
	if err != nil {
		fail(w, "find a class squad", err)
		return squadRef{}, false
	}
	return sq, true
}

// report is a member telling the people who look after the squad that something is wrong.
func (h *Handler) report(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Message string `json:"message_id"`
		Reason  string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say what is wrong.")
		return
	}
	reason := strings.TrimSpace(in.Reason)
	if reason == "" || utf8.RuneCountInString(reason) > maxReport {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say what is wrong, in up to 500 characters.")
		return
	}
	var message int64
	if in.Message != "" {
		var err error
		if message, err = strconv.ParseInt(in.Message, 10, 64); err != nil || message <= 0 {
			httpx.WriteError(w, http.StatusNotFound, "not_found", "That message isn't in this squad.")
			return
		}
	}
	id, created, told, err := h.store.report(r.Context(), identity.UserFrom(r.Context()).ID, strings.TrimSpace(chi.URLParam(r, "slug")), message, reason)
	switch {
	case errors.Is(err, errNotMember):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "You are not a member of this study squad.")
	case errors.Is(err, errNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That message isn't in this squad.")
	case err != nil:
		fail(w, "report a squad problem", err)
	case created:
		httpx.WriteJSON(w, http.StatusCreated, reported{ID: id, Notified: told})
	default:
		httpx.WriteJSON(w, http.StatusOK, reported{ID: id, Notified: told})
	}
}

func notFound(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "No such study squad.")
}

func fail(w http.ResponseWriter, what string, err error) {
	if !errors.Is(err, context.Canceled) {
		slog.Error(what, "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
