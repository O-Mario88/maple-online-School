package books

// What an admin does on Financial Integrations: sync, pause, resume or rotate one integration, sync them all, and
// review, retry or resolve an exception. Each is on the audit trail.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

type integrationRequest struct {
	Action string `json:"action"`
	Secret string `json:"secret"`
	Note   string `json:"note"`
}

func lockedIntegration(ctx context.Context, tx pgx.Tx, code string) (integration, error) {
	var i integration
	err := tx.QueryRow(ctx, `SELECT code, name, kind, status, secret_hint, to_char(last_rotated, 'YYYY-MM-DD'), last_sync_at
		FROM maple_integrations WHERE code = $1 FOR UPDATE`, code).Scan(&i.ID, &i.Name, &i.Kind, &i.Status, &i.Credential, &i.LastRotated, &i.LastSync)
	if errors.Is(err, pgx.ErrNoRows) {
		return i, refused{http.StatusNotFound, "not_found", "There is no such integration."}
	}
	return i, err
}

func (h *Handler) integrationAction(w http.ResponseWriter, r *http.Request) {
	var in integrationRequest
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose sync, pause, resume or rotate.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	out := map[string]any{}
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		i, err := lockedIntegration(r.Context(), tx, chi.URLParam(r, "code"))
		if err != nil {
			return err
		}
		return h.applyIntegrationAction(r.Context(), tx, i, in, me, out)
	})
	if err != nil {
		fail(w, "change an integration", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) applyIntegrationAction(ctx context.Context, tx pgx.Tx, i integration, in integrationRequest, me int64, out map[string]any) error {
	switch in.Action {
	case "sync":
		if i.Status != "Connected" {
			return refused{http.StatusConflict, "paused", i.Name + " is " + strings.ToLower(i.Status) + ". Resume it to sync."}
		}
		n, err := syncOne(ctx, tx, i)
		if err != nil {
			return err
		}
		out["records"] = n
		return note(ctx, tx, me, fmt.Sprintf("synced %s: %s", i.Name, recordsOf(n)))
	case "pause", "resume":
		status, verb := "Paused", "paused"
		if in.Action == "resume" {
			status, verb = "Connected", "resumed"
		}
		if _, err := tx.Exec(ctx, `UPDATE maple_integrations SET status = $1 WHERE code = $2`, status, i.ID); err != nil {
			return err
		}
		out["status"] = status
		return note(ctx, tx, me, verb+" "+i.Name)
	case "rotate":
		return h.rotate(ctx, tx, i, strings.TrimSpace(in.Secret), me)
	}
	return refused{http.StatusBadRequest, "invalid", "Choose sync, pause, resume or rotate."}
}

func recordsOf(n *int64) string {
	if n == nil {
		return "export completed"
	}
	return fmt.Sprintf("%d imported", *n)
}

// rotate replaces the credential with a new one of the admin's; the old key is gone.
func (h *Handler) rotate(ctx context.Context, tx pgx.Tx, i integration, secret string, me int64) error {
	if len(secret) < minSecretLength || len(secret) > maxSecretLength {
		return refused{http.StatusBadRequest, "invalid", "Paste the new API key (at least 12 characters)."}
	}
	if old, err := h.openIn(ctx, tx, i.ID); err == nil && old == secret {
		return refused{http.StatusBadRequest, "invalid", "That is the key already in use. Paste the new one."}
	}
	sealed, err := h.seal(secret)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE maple_integrations SET secret_cipher = $1, secret_hint = $2, last_rotated = $3 WHERE code = $4`,
		sealed, maskSecret(secret), h.today(), i.ID); err != nil {
		return err
	}
	return note(ctx, tx, me, fmt.Sprintf("rotated the %s credential; now %s", i.Name, maskSecret(secret)))
}

// openIn reads the stored credential inside the transaction, for comparing a new key with it.
func (h *Handler) openIn(ctx context.Context, tx pgx.Tx, code string) (string, error) {
	g, err := h.aead()
	if err != nil {
		return "", err
	}
	var sealed []byte
	if err := tx.QueryRow(ctx, `SELECT secret_cipher FROM maple_integrations WHERE code = $1`, code).Scan(&sealed); err != nil {
		return "", err
	}
	if len(sealed) < g.NonceSize() {
		return "", errors.New("no credential")
	}
	plain, err := g.Open(nil, sealed[:g.NonceSize()], sealed[g.NonceSize():], nil)
	return string(plain), err
}

// syncAllIntegrations syncs every connected integration and batches the days' provider money for Settlements.
func (h *Handler) syncAllIntegrations(w http.ResponseWriter, r *http.Request) {
	me := identity.UserFrom(r.Context()).ID
	var imported int64
	var batches int
	err := h.inTreasury(r.Context(), func(tx pgx.Tx) error {
		groups, order, err := unbatched(r.Context(), tx, h.today())
		if err != nil {
			return err
		}
		for _, k := range order {
			if err := newBatch(r.Context(), tx, k, groups[k], me); err != nil {
				return err
			}
		}
		batches = len(order)
		list, err := integrationsOf(r.Context(), tx, h.today())
		if err != nil {
			return err
		}
		for _, i := range list {
			if i.Status != "Connected" {
				continue
			}
			n, err := syncOne(r.Context(), tx, i)
			if err != nil {
				return err
			}
			if n != nil {
				imported += *n
			}
		}
		return note(r.Context(), tx, me, fmt.Sprintf("manual sync: %d imported, %d settlement batches made", imported, batches))
	})
	if err != nil {
		fail(w, "sync the integrations", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"records": imported, "batches": batches})
}

func (h *Handler) integrationExceptionAction(w http.ResponseWriter, r *http.Request) {
	var in integrationRequest
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose review, retry or resolve.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var out integrationException
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		e, err := lockedException(r.Context(), tx, chi.URLParam(r, "code"))
		if err != nil {
			return err
		}
		if out, err = handleException(e, in, h.whoIs(r.Context(), tx, me), h.now().In(eat)); err != nil {
			return err
		}
		if _, err := tx.Exec(r.Context(), `UPDATE maple_integration_exceptions SET status = $1, attempts = $2, log = $3 WHERE code = $4`,
			out.Status, out.Attempts, out.Log, out.ID); err != nil {
			return err
		}
		return note(r.Context(), tx, me, fmt.Sprintf("%s: %s", out.ID, out.Log[len(out.Log)-1]))
	})
	if err != nil {
		fail(w, "handle an exception", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func lockedException(ctx context.Context, tx pgx.Tx, code string) (integrationException, error) {
	var e integrationException
	err := tx.QueryRow(ctx, `SELECT code, raised_at, source, issue, status, attempts, log FROM maple_integration_exceptions WHERE code = $1 FOR UPDATE`, code).
		Scan(&e.ID, &e.At, &e.Source, &e.Issue, &e.Status, &e.Attempts, &e.Log)
	if errors.Is(err, pgx.ErrNoRows) {
		return e, refused{http.StatusNotFound, "not_found", "There is no such exception."}
	}
	return e, err
}

// handleException is the exception after the admin's action: reviewing puts it in progress, a retry backs off until
// the last automatic attempt is used and it stays open, and resolving takes a note. A resolved one stays resolved.
func handleException(e integrationException, in integrationRequest, by string, now time.Time) (integrationException, error) {
	if e.Status == "Resolved" {
		return e, refused{http.StatusConflict, "resolved", e.ID + " is already resolved."}
	}
	at := now.Format("15:04")
	text := strings.TrimSpace(in.Note)
	switch in.Action {
	case "review":
		e.Status = "In Progress"
		e.Log = append(e.Log, at+" "+by+" started review")
	case "retry":
		e.Attempts++
		e.Status = "Retrying"
		if e.Attempts >= maxRetryAttempts {
			e.Status = "Open"
		}
		e.Log = append(e.Log, at+" "+by+" queued a retry")
	case "resolve":
		if text == "" || len([]rune(text)) > maxNote {
			return e, refused{http.StatusBadRequest, "invalid", "Add a note saying how it was resolved; it goes on the audit log."}
		}
		e.Status = "Resolved"
		e.Log = append(e.Log, at+" "+by+" resolved: "+text)
	default:
		return e, refused{http.StatusBadRequest, "invalid", "Choose review, retry or resolve."}
	}
	return e, nil
}

// whoIs is a person's name for a log line.
func (h *Handler) whoIs(ctx context.Context, tx pgx.Tx, id int64) string {
	var name string
	if err := tx.QueryRow(ctx, `SELECT COALESCE(NULLIF(full_name, ''), email) FROM accounts_user WHERE id = $1`, id).Scan(&name); err != nil {
		return "An admin"
	}
	return name
}
