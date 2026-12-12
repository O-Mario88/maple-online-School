package books

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// The continuous audit's exceptions (Edwin's audit spec, 12 Dec 2026, Tier 1; phase 27b): Maple's admins see the
// latest daily run and every open exception, and resolve one with a note. An open P1 blocker freezes payouts and
// keeps months from closing until then.

const auditPath = "/api/v1/command/audit/"

func (h *Handler) mountAudit(r chi.Router) {
	r.Get(auditPath, h.audit)
	r.Post(auditPath+"exceptions/{id}/resolve/", h.resolveAuditException)
}

func (h *Handler) audit(w http.ResponseWriter, r *http.Request) {
	var (
		latest *ledger.AuditRun
		open   []ledger.AuditException
		frozen bool
	)
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		if latest, err = ledger.LatestRun(r.Context(), tx); err != nil {
			return err
		}
		if open, err = ledger.OpenExceptions(r.Context(), tx); err != nil {
			return err
		}
		frozen, err = ledger.PayoutsFrozen(r.Context(), tx)
		return err
	})
	if err != nil {
		fail(w, "audit", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"latest_run": latest, "exceptions": open, "payouts_frozen": frozen})
}

func (h *Handler) resolveAuditException(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That audit exception doesn't exist.")
		return
	}
	var in struct {
		Note string `json:"note"`
	}
	_ = httpx.DecodeJSON(r, &in)
	admin := identity.UserFrom(r.Context()).ID
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		return ledger.ResolveException(r.Context(), tx, id, admin, in.Note)
	})
	switch {
	case errors.Is(err, ledger.ErrResolutionNote):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Explain how the exception was resolved.")
	case errors.Is(err, ledger.ErrAlreadyResolved):
		httpx.WriteError(w, http.StatusConflict, "duplicate", "That audit exception is already resolved.")
	case errors.Is(err, ledger.ErrNoException):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That audit exception doesn't exist.")
	case err != nil:
		fail(w, "resolve audit exception", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": id, "resolved": true})
	}
}
