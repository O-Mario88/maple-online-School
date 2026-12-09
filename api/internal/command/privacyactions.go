package command

// A privacy request decided or verified by the signed-in admin: approve, reject with a reason, ask for more information,
// or verify the requester's identity or the guardian. Each is checked against the design's rules under a lock on the
// request, kept with the admin's name, and linked into the audit log's chain in the same transaction.

import (
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// privacyKind is how the audit log files a privacy decision: data access.
const privacyKind = "Data Access"

type privacyAnswer struct {
	Ref              string     `json:"ref"`
	Status           string     `json:"status"`
	IdentityVerified bool       `json:"identity_verified"`
	GuardianVerified bool       `json:"guardian_verified"`
	Note             string     `json:"note"`
	Retained         []string   `json:"retained"`
	LinkExpires      *time.Time `json:"link_expires"`
	Audit            string     `json:"audit"`
}

// privacyChange turns a request's state into its next one and the audit log's words for it, or refuses.
type privacyChange func(s privacyState, now time.Time) (privacyState, string, *refused)

func (h *Handler) approveRequest(w http.ResponseWriter, r *http.Request) {
	h.changeRequest(w, r, false, func(s privacyState, now time.Time) (privacyState, string, *refused) {
		next, no := decide(s, "approve", "", now)
		return next, fmt.Sprintf("Approved %s request", s.Kind), no
	})
}

func (h *Handler) rejectRequest(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Reason string `json:"reason"`
	}
	if httpx.DecodeJSON(r, &body) != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the reason as JSON.")
		return
	}
	h.changeRequest(w, r, false, func(s privacyState, now time.Time) (privacyState, string, *refused) {
		next, no := decide(s, "reject", body.Reason, now)
		return next, fmt.Sprintf("Rejected %s request", s.Kind), no
	})
}

func (h *Handler) askRequester(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Note string `json:"note"`
	}
	if httpx.DecodeJSON(r, &body) != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the note as JSON.")
		return
	}
	h.changeRequest(w, r, false, func(s privacyState, now time.Time) (privacyState, string, *refused) {
		next, no := decide(s, "info", body.Note, now)
		return next, fmt.Sprintf("Asked for more information on %s request", s.Kind), no
	})
}

func (h *Handler) verifyRequest(w http.ResponseWriter, r *http.Request) {
	var body struct {
		What string `json:"what"`
	}
	if httpx.DecodeJSON(r, &body) != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say what to verify: identity or guardian.")
		return
	}
	h.changeRequest(w, r, true, func(s privacyState, _ time.Time) (privacyState, string, *refused) {
		next, no := verify(s, body.What)
		if body.What == "guardian" {
			return next, "Verified the guardian on a data request", no
		}
		return next, "Verified the requester's identity on a data request", no
	})
}

// changeRequest applies one change to the request named in the path, keeping it with the admin's name and in the log.
func (h *Handler) changeRequest(w http.ResponseWriter, r *http.Request, verifying bool, change privacyChange) {
	ref := chi.URLParam(r, "ref")
	var answer privacyAnswer
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		row, err := q.PrivacyRequestForUpdate(r.Context(), ref)
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{http.StatusNotFound, "not_found", "That request isn't in the register."}
		}
		if err != nil {
			return fmt.Errorf("request %s: %w", ref, err)
		}
		actor, err := auditActor(r.Context(), q, r)
		if err != nil {
			return err
		}
		now := time.Now().UTC()
		before := privacyState{Ref: row.Ref, Kind: row.Kind, Status: row.Status, Minor: row.Minor, IdentityVerified: row.IdentityVerified,
			GuardianVerified: row.GuardianVerified, Scope: row.Scope, Note: row.DecisionNote}
		next, action, no := change(before, now)
		if no != nil {
			return *no
		}
		if verifying {
			err = q.VerifyPrivacyRequest(r.Context(), verified(row.ID, before, next, actor.FullName))
		} else {
			err = q.DecidePrivacyRequest(r.Context(), requestDecision(row.ID, next, actor.FullName, now))
		}
		if err != nil {
			return fmt.Errorf("request %s: %w", ref, err)
		}
		logRef, err := appendAudit(q, r, privacyKind, action, row.Ref)
		if err != nil {
			return err
		}
		answer = privacyAnswer{Ref: row.Ref, Status: next.Status, IdentityVerified: next.IdentityVerified, GuardianVerified: next.GuardianVerified,
			Note: next.Note, Retained: nonNil(next.Retained), LinkExpires: next.LinkExpires, Audit: logRef}
		return nil
	})
	if err != nil {
		fail(w, "data request", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, answer)
}

func requestDecision(id int64, s privacyState, by string, now time.Time) dbgen.DecidePrivacyRequestParams {
	p := dbgen.DecidePrivacyRequestParams{ID: id, Status: s.Status, DecisionNote: s.Note, Retained: nonNil(s.Retained), DecidedAt: stamp(now), DecidedBy: by}
	if s.LinkExpires != nil {
		p.LinkExpires = pgtype.Timestamptz{Time: *s.LinkExpires, Valid: true}
	}
	return p
}

// verified records who checked what; a check already made keeps the name it was made under (an empty name keeps it).
func verified(id int64, before, after privacyState, by string) dbgen.VerifyPrivacyRequestParams {
	p := dbgen.VerifyPrivacyRequestParams{ID: id, IdentityVerified: after.IdentityVerified, GuardianVerified: after.GuardianVerified}
	if after.IdentityVerified && !before.IdentityVerified {
		p.IdentityVerifiedBy = by
	}
	if after.GuardianVerified && !before.GuardianVerified {
		p.GuardianVerifiedBy = by
	}
	return p
}
