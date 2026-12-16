// Package learnerplan serves a learner's Personalized Learning Plan (/learn/plan): what Maple offers every
// plan (goals, target dates, lengths, learning styles, phases, the weekly schedule, tips and picks; site_content
// 'learner-plan') and what the learner chose and keeps in theirs (learner_plans), checked against that offer.
// The plan's week counts from the day the learner first saved it. Subject progress is the learner's own
// progress (internal/subjects), not kept here.
package learnerplan

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

const (
	learnerRole = "student"
	contentKey  = "learner-plan"
	pathPlan    = "/api/v1/learner/plan/"
	pathMine    = pathPlan + "mine/"
	daysPerWeek = 7
)

var errNoTemplate = errors.New("no learner plan written")

// Phase is one stretch of the plan, from its first to its last week.
type Phase struct {
	Title string `json:"title"`
	From  int    `json:"from"`
	To    int    `json:"to"`
	About string `json:"about"`
}

// Day is one day of the weekly study schedule.
type Day struct {
	Day   string   `json:"day"`
	Items []string `json:"items"`
}

// Tip is a next step drawn from how the learner's subjects are going.
type Tip struct {
	ID      string `json:"id"`
	Title   string `json:"title"`
	Sub     string `json:"sub"`
	Subject string `json:"subject"`
	Action  string `json:"action"`
	Href    string `json:"href"`
}

// Template is what Maple offers every plan. Hero is a site picture key, served as its URL.
type Template struct {
	Hero        *string           `json:"hero"`
	Goals       []string          `json:"goals"`
	Targets     []string          `json:"targets"`
	Lengths     []int             `json:"lengths"`
	Weeks       int               `json:"weeks"`
	Styles      []string          `json:"styles"`
	Phases      []Phase           `json:"phases"`
	GoalNote    string            `json:"goal_note"`
	Schedule    []Day             `json:"schedule"`
	Tips        []Tip             `json:"tips"`
	Recommended []string          `json:"recommended"`
	Picks       map[string]string `json:"picks"`
	Addable     []string          `json:"addable"`
}

// Focus is one thing to do this week, with the Maple page it opens.
type Focus struct {
	ID   string `json:"id"`
	Text string `json:"text"`
	Done bool   `json:"done"`
	Href string `json:"href"`
}

// Milestone is a goal on the way to the main one, in a week of the plan.
type Milestone struct {
	ID       string  `json:"id"`
	Title    string  `json:"title"`
	Week     int     `json:"week"`
	Done     bool    `json:"done"`
	Progress float64 `json:"progress"`
}

// Session is a weekly study session or break.
type Session struct {
	Day     string `json:"day"`
	Start   string `json:"start"`
	End     string `json:"end"`
	Subject string `json:"subject"`
	Topic   string `json:"topic"`
	Kind    string `json:"kind"`
}

// Mine is what the learner chose and keeps in their plan. Private to them.
type Mine struct {
	Goal       string      `json:"goal"`
	Target     string      `json:"target"`
	Weeks      int         `json:"weeks"`
	Style      string      `json:"style"`
	Focus      []Focus     `json:"focus"`
	Milestones []Milestone `json:"milestones"`
	Sessions   []Session   `json:"sessions"`
	Subjects   []string    `json:"subjects"`
}

// Plan is GET /api/v1/learner/plan/: the offer, the learner's plan, the week of it they are in and
// its subjects.
type Plan struct {
	Plan     Template     `json:"plan"`
	Mine     Mine         `json:"mine"`
	Week     int          `json:"week"`
	Subjects []SubjectRow `json:"subjects"`
}

// saved is a learner's stored plan.
type saved struct {
	mine    Mine
	started time.Time
	before  []Before
}

func orEmpty[T any](xs []T) []T {
	if xs == nil {
		return []T{}
	}
	return xs
}

func first[T any](xs []T) T {
	var zero T
	if len(xs) == 0 {
		return zero
	}
	return xs[0]
}

// tidy is m with every list present, never null.
func tidy(m Mine) Mine {
	out := m
	out.Focus, out.Milestones, out.Sessions, out.Subjects = orEmpty(m.Focus), orEmpty(m.Milestones), orEmpty(m.Sessions), orEmpty(m.Subjects)
	return out
}

// fresh is the plan of a learner who hasn't set one: the offer's first choices and its usual length.
func fresh(t Template) Mine {
	weeks := t.Weeks
	if weeks == 0 {
		weeks = first(t.Lengths)
	}
	return tidy(Mine{Goal: first(t.Goals), Target: first(t.Targets), Weeks: weeks, Style: first(t.Styles)})
}

// weekOf is the plan's week on day today for a plan started on started, from 1 to its length.
func weekOf(started, today time.Time, weeks int) int {
	days := int(today.Sub(started).Hours() / 24)
	return min(max(days/daysPerWeek+1, 1), max(weeks, 1))
}

func served(t Template) Template {
	out := t
	if t.Hero != nil && *t.Hero != "" {
		u := site.AssetURL(*t.Hero)
		out.Hero = &u
	}
	out.Goals, out.Targets, out.Lengths, out.Styles = orEmpty(t.Goals), orEmpty(t.Targets), orEmpty(t.Lengths), orEmpty(t.Styles)
	out.Phases, out.Schedule, out.Tips = orEmpty(t.Phases), orEmpty(t.Schedule), orEmpty(t.Tips)
	out.Recommended, out.Addable = orEmpty(t.Recommended), orEmpty(t.Addable)
	if out.Picks == nil {
		out.Picks = map[string]string{}
	}
	return out
}

type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathPlan, h.get)
		r.Put(pathMine, h.put)
	})
}

func learner(w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "The learning plan is for learners.")
		return identity.User{}, false
	}
	return user, true
}

func (h *Handler) template(ctx context.Context) (Template, error) {
	var body []byte
	err := h.pool.QueryRow(ctx, `SELECT body FROM site_content WHERE key = $1`, contentKey).Scan(&body)
	if errors.Is(err, pgx.ErrNoRows) {
		return Template{}, errNoTemplate
	}
	if err != nil {
		return Template{}, fmt.Errorf("read the plan's offer: %w", err)
	}
	var t Template
	if err := json.Unmarshal(body, &t); err != nil {
		return Template{}, fmt.Errorf("read the plan's offer: %w", err)
	}
	return t, nil
}

// stored is the learner's plan, the day it started and the progress it brought forward; ok is false when
// they haven't saved one.
func (h *Handler) stored(ctx context.Context, userID int64) (saved, bool, error) {
	var state, before []byte
	var out saved
	err := h.pool.QueryRow(ctx, `SELECT state, started_on, subjects_before FROM learner_plans WHERE account_id = $1`, userID).
		Scan(&state, &out.started, &before)
	if errors.Is(err, pgx.ErrNoRows) {
		return saved{}, false, nil
	}
	if err != nil {
		return saved{}, false, fmt.Errorf("read the learner's plan: %w", err)
	}
	if err := json.Unmarshal(state, &out.mine); err != nil {
		return saved{}, false, fmt.Errorf("read the learner's plan: %w", err)
	}
	if err := json.Unmarshal(before, &out.before); err != nil {
		return saved{}, false, fmt.Errorf("read the progress brought forward: %w", err)
	}
	out.mine = tidy(out.mine)
	return out, true, nil
}

func failed(w http.ResponseWriter, err error) {
	if errors.Is(err, errNoTemplate) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "The learning plan isn't ready yet.")
		return
	}
	if !errors.Is(err, context.Canceled) {
		slog.Error("learner plan", "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	t, err := h.template(r.Context())
	if err != nil {
		failed(w, err)
		return
	}
	s, ok, err := h.stored(r.Context(), user.ID)
	if err != nil {
		failed(w, err)
		return
	}
	setUp, err := h.setUpSubjects(r.Context(), user.ID)
	if err != nil {
		failed(w, err)
		return
	}
	out := Plan{Plan: served(t), Mine: fresh(t), Week: 1}
	if ok {
		today := time.Now().In(schoolday.Zone)
		out.Mine, out.Week = s.mine, weekOf(s.started, today, s.mine.Weeks)
	}
	out.Subjects = subjectRows(setUp, s.before, out.Mine.Subjects)
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) put(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	var in Mine
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send your plan's goal, target, length, style, focus, milestones, sessions and subjects.")
		return
	}
	t, err := h.template(r.Context())
	if err != nil {
		failed(w, err)
		return
	}
	in = tidy(in)
	if problem := Check(in, t); problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
		return
	}
	body, err := json.Marshal(in)
	if err != nil {
		failed(w, err)
		return
	}
	// The plan starts the first time it is saved; saving again keeps that day.
	if _, err := h.pool.Exec(r.Context(), `INSERT INTO learner_plans (account_id, state) VALUES ($1, $2)
		ON CONFLICT (account_id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`, user.ID, body); err != nil {
		failed(w, fmt.Errorf("save the learner's plan: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, in)
}
