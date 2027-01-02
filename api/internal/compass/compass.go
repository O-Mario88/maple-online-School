// Package compass serves a learner's Career Compass (/learn/careers): the directory Maple writes
// (careers, scholarships, career events, the interest activity and the University & Programs
// Directory, site_content 'career-compass') and what the learner keeps there themselves
// (learner_compass), checked against that directory. The University & Programs Directory is also
// public (/universities), for anyone, signed in or not.
package compass

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	learnerRole = "student"
	pathCompass = "/api/v1/learner/careers/"
	pathMine    = pathCompass + "mine/"
	badSave     = "invalid"
)

var errNoDirectory = errors.New("no Career Compass directory")

// Compass is GET /api/v1/learner/careers/.
type Compass struct {
	Compass Directory `json:"compass"`
	Mine    Mine      `json:"mine"`
}

type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Get(pathUniversities, h.universities)
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathCompass, h.get)
		r.Put(pathMine, h.put)
	})
}

// learner is the signed-in learner, or false after answering 403 for anyone else.
func learner(w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Career Compass is for learners.")
		return identity.User{}, false
	}
	return user, true
}

func (h *Handler) directory(ctx context.Context) (Directory, error) {
	body, err := dbgen.New(h.pool).SiteContent(ctx, contentKey)
	if errors.Is(err, pgx.ErrNoRows) {
		return Directory{}, errNoDirectory
	}
	if err != nil {
		return Directory{}, fmt.Errorf("read the directory: %w", err)
	}
	var d Directory
	if err := json.Unmarshal(body, &d); err != nil {
		return Directory{}, fmt.Errorf("read the directory: %w", err)
	}
	return d, nil
}

func (h *Handler) mine(ctx context.Context, userID int64) (Mine, error) {
	body, err := dbgen.New(h.pool).LearnerCompass(ctx, userID)
	if errors.Is(err, pgx.ErrNoRows) {
		return tidy(Mine{}), nil
	}
	if err != nil {
		return Mine{}, fmt.Errorf("read the learner's compass: %w", err)
	}
	var m Mine
	if err := json.Unmarshal(body, &m); err != nil {
		return Mine{}, fmt.Errorf("read the learner's compass: %w", err)
	}
	return tidy(m), nil
}

// withJoins is the communities with the learners who joined each one here added to its members.
func (h *Handler) withJoins(ctx context.Context, communities []Community) ([]Community, error) {
	rows, err := h.pool.Query(ctx, `SELECT c, count(*)::int FROM learner_compass, jsonb_array_elements_text(COALESCE(state->'communities', '[]')) c GROUP BY c`)
	if err != nil {
		return nil, fmt.Errorf("count community members: %w", err)
	}
	defer rows.Close()
	joined := map[string]int{}
	for rows.Next() {
		var id string
		var n int
		if err := rows.Scan(&id, &n); err != nil {
			return nil, fmt.Errorf("count community members: %w", err)
		}
		joined[id] = n
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("count community members: %w", err)
	}
	out := make([]Community, len(communities))
	for i, c := range communities {
		c.Members += joined[c.ID]
		out[i] = c
	}
	return out, nil
}

// failed answers 404 when Maple hasn't written the directory yet, 500 otherwise.
func failed(w http.ResponseWriter, err error) {
	if errors.Is(err, errNoDirectory) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Career Compass isn't ready yet.")
		return
	}
	if !errors.Is(err, context.Canceled) {
		slog.Error("compass", "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	d, err := h.directory(r.Context())
	if err != nil {
		failed(w, err)
		return
	}
	m, err := h.mine(r.Context(), user.ID)
	if err != nil {
		failed(w, err)
		return
	}
	s := served(d)
	if s.Communities, err = h.withJoins(r.Context(), s.Communities); err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, Compass{Compass: s, Mine: m})
}

func (h *Handler) put(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	var in save
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, badSave, "Send your Career Compass answers, saves, steps and events.")
		return
	}
	d, err := h.directory(r.Context())
	if err != nil {
		failed(w, err)
		return
	}
	m := tidy(trimmed(in.Mine))
	if problem := Check(m, d); problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, badSave, problem)
		return
	}
	saved, err := h.keep(r.Context(), user.ID, m, in.Base)
	if errors.Is(err, errTooMany) {
		httpx.WriteError(w, http.StatusBadRequest, badSave, tooManySteps)
		return
	}
	if err != nil {
		failed(w, fmt.Errorf("save the learner's compass: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, saved)
}

// save is a learner's Career Compass as a page holds it, and the copy that page started from. Without one it replaces
// what is stored.
type save struct {
	Mine
	Base *Mine `json:"base"`
}

var errTooMany = errors.New("too many steps")

// keep stores m, or with a base only what changed from it, and returns what is stored.
func (h *Handler) keep(ctx context.Context, userID int64, m Mine, base *Mine) (Mine, error) {
	tx, err := h.pool.Begin(ctx)
	if err != nil {
		return Mine{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := dbgen.New(tx)
	if base != nil {
		// Two devices saving at once take turns.
		if err := q.StartLearnerCompass(ctx, userID); err != nil {
			return Mine{}, err
		}
		body, err := q.LearnerCompassForUpdate(ctx, userID)
		if err != nil {
			return Mine{}, err
		}
		var stored Mine
		if err := json.Unmarshal(body, &stored); err != nil {
			return Mine{}, err
		}
		m = merge(stored, trimmed(*base), m)
		if len(m.Actions) > maxActions {
			return Mine{}, errTooMany
		}
	}
	body, err := json.Marshal(m)
	if err != nil {
		return Mine{}, err
	}
	if err := q.SaveLearnerCompass(ctx, dbgen.SaveLearnerCompassParams{AccountID: userID, State: body}); err != nil {
		return Mine{}, err
	}
	return m, tx.Commit(ctx)
}
