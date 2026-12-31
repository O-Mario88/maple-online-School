package schoollearners

import (
	"errors"
	"net/http"
	"regexp"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/signup"
)

const (
	linkPath = minePath + "link/{token}/"
	// linkLimit is how often one address may try guardians' links.
	linkLimit  = 30
	linkWindow = 10 * time.Minute
)

var (
	linkToken   = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)
	linkUnknown = refusal{http.StatusNotFound, "not_found", "This link isn't recognised."}
	linkGone    = refusal{http.StatusGone, "link_gone", "This link has expired or was already used. Ask the school to send a new one."}
)

// mountLink adds the guardian's private link: no sign-in, so it is rate limited, never cached and never indexed.
func (h *Handler) mountLink(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(httpx.RateLimit(linkLimit, linkWindow), noStore, noIndex)
		r.Get(linkPath, h.openLink)
		r.Post(linkPath, h.answerLink)
	})
}

func noIndex(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Robots-Tag", "noindex, nofollow")
		next.ServeHTTP(w, r)
	})
}

// linked is the invitation a guardian's link opens, locked, or why it doesn't.
func linked(r *http.Request, tx pgx.Tx) (invitation, error) {
	token := chi.URLParam(r, "token")
	if !linkToken.MatchString(token) {
		return invitation{}, linkUnknown
	}
	v, err := lockInvitation(r.Context(), tx, `v.guardian_token = $1`, signup.HashConsentToken(token))
	if errors.Is(err, pgx.ErrNoRows) {
		return v, linkUnknown
	}
	if err == nil && (!v.open || v.parentAgreed) {
		return v, linkGone
	}
	return v, err
}

func (h *Handler) openLink(w http.ResponseWriter, r *http.Request) {
	var v invitation
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) (err error) {
		v, err = linked(r, tx)
		return err
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"learner": first(v.learnerName), "school": v.schoolName, "class": v.class})
}

func (h *Handler) answerLink(w http.ResponseWriter, r *http.Request) {
	accept, err := readAnswer(r)
	if err != nil {
		fail(w, r, err)
		return
	}
	var status string
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		v, err := linked(r, tx)
		if err != nil {
			return err
		}
		status, err = settleInvitation(r.Context(), tx, v, true, nil, accept)
		return err
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"status": status})
}
