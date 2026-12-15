package command

// Maple Command › Security's controls: an admin contains an open cross-tenant alert and resolves a contained one with
// a note saying what was fixed, their name in its trail; and runs the row-level security audit, which records the run
// with who started it and opens a critical alert for each table that leaks rows to another tenant and has no alert
// still open. Nothing reads the database's own policies yet, so the audit runs over the stored policies.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	alertOpen      = "Open"
	alertContained = "Contained"
	alertResolved  = "Resolved"
	maxAlertNote   = 1000
)

type alertStepAnswer struct {
	Ref    string `json:"ref"`
	Status string `json:"status"`
}

type rlsFailure struct {
	Table string `json:"table"`
	Why   string `json:"why"`
}

type rlsRunAnswer struct {
	Failed []rlsFailure `json:"failed"`
	Opened []string     `json:"opened"`
}

func isNoRows(err error) bool { return errors.Is(err, pgx.ErrNoRows) }

// readAlertNote reads the optional note; an empty body is no note.
func readAlertNote(r *http.Request) (string, error) {
	var body struct {
		Note string `json:"note"`
	}
	if r.ContentLength != 0 && httpx.DecodeJSON(r, &body) != nil {
		return "", refused{http.StatusBadRequest, "invalid", "Send the note as JSON."}
	}
	note := strings.TrimSpace(body.Note)
	if len([]rune(note)) > maxAlertNote {
		return "", refused{http.StatusBadRequest, "note_too_long", "Keep the note under 1,000 characters."}
	}
	return note, nil
}

// alertNext is the step after an alert's status: open is contained, contained is resolved with a note.
func alertNext(status, note string) (string, error) {
	switch status {
	case alertOpen:
		return alertContained, nil
	case alertContained:
		if note == "" {
			return "", refused{http.StatusBadRequest, "note_needed", "Add a note saying how it was fixed before resolving."}
		}
		return alertResolved, nil
	}
	return "", nil
}

// advanceAlert moves a cross-tenant alert to its next step; a resolved one stays resolved.
func (h *Handler) advanceAlert(w http.ResponseWriter, r *http.Request) {
	ref := chi.URLParam(r, "ref")
	note, err := readAlertNote(r)
	if err != nil {
		fail(w, "advance alert", err)
		return
	}
	var answer alertStepAnswer
	err = h.inTx(r.Context(), func(q *dbgen.Queries) error {
		a, err := q.LockSecurityAlert(r.Context(), ref)
		if isNoRows(err) {
			return refused{http.StatusNotFound, "not_found", "There is no such alert."}
		}
		if err != nil {
			return fmt.Errorf("lock alert: %w", err)
		}
		if a.Status == alertResolved {
			return refused{http.StatusConflict, "already_resolved", a.Ref + " is already resolved."}
		}
		next, err := alertNext(a.Status, note)
		if err != nil {
			return err
		}
		by, err := adminName(r.Context(), q, r)
		if err != nil {
			return err
		}
		kept := ""
		if next == alertResolved {
			kept = note
		}
		if err := q.SetSecurityAlert(r.Context(), dbgen.SetSecurityAlertParams{Status: next, Note: kept, ID: a.ID}); err != nil {
			return fmt.Errorf("move alert: %w", err)
		}
		me := identity.UserFrom(r.Context()).ID
		if err := q.AddSecurityAlertStep(r.Context(), dbgen.AddSecurityAlertStepParams{
			AlertID: a.ID, FromStatus: a.Status, ToStatus: next, Note: note, ByUser: pgtype.Int8{Int64: me, Valid: true}, ByName: by,
		}); err != nil {
			return fmt.Errorf("record the step: %w", err)
		}
		answer = alertStepAnswer{Ref: a.Ref, Status: next}
		return nil
	})
	if err != nil {
		fail(w, "advance alert", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, answer)
}

// rlsFailures are the tables whose policy is off or leaks rows to another tenant.
func rlsFailures(policies []dbgen.RlsPoliciesRow) []rlsFailure {
	out := []rlsFailure{}
	for _, p := range policies {
		switch {
		case !p.Enforced:
			out = append(out, rlsFailure{Table: p.TableName, Why: "Policy not enforced"})
		case p.CrossTenantRows > 0:
			out = append(out, rlsFailure{Table: p.TableName, Why: fmt.Sprintf("%d rows visible to another tenant", p.CrossTenantRows)})
		}
	}
	return out
}

// runRlsAudit records an admin's run of the tenant audit and opens an alert for each failing table without one.
func (h *Handler) runRlsAudit(w http.ResponseWriter, r *http.Request) {
	answer := rlsRunAnswer{Opened: []string{}}
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		policies, err := q.RlsPolicies(r.Context())
		if err != nil {
			return fmt.Errorf("policies: %w", err)
		}
		answer.Failed = rlsFailures(policies)
		by, err := adminName(r.Context(), q, r)
		if err != nil {
			return err
		}
		me := pgtype.Int8{Int64: identity.UserFrom(r.Context()).ID, Valid: true}
		if _, err := q.AddRlsRun(r.Context(), dbgen.AddRlsRunParams{Failed: int32(len(answer.Failed)), ByUser: me, ByName: by}); err != nil {
			return fmt.Errorf("record the run: %w", err)
		}
		for _, f := range answer.Failed {
			ref, err := openTableAlert(r.Context(), q, f)
			if err != nil {
				return err
			}
			if ref != "" {
				answer.Opened = append(answer.Opened, ref)
			}
		}
		return nil
	})
	if err != nil {
		fail(w, "run tenant audit", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, answer)
}

// openTableAlert opens an alert for a failing table unless one is still open or contained; it answers the new ref.
func openTableAlert(ctx context.Context, q *dbgen.Queries, f rlsFailure) (string, error) {
	open, err := q.UnresolvedAlertOnTable(ctx, f.Table)
	if err != nil {
		return "", fmt.Errorf("alerts on %s: %w", f.Table, err)
	}
	if open {
		return "", nil
	}
	n, err := q.NextAlertNumber(ctx)
	if err != nil {
		return "", fmt.Errorf("next alert: %w", err)
	}
	ref := fmt.Sprintf("CTA-%d", n)
	if err := q.AddSecurityAlert(ctx, dbgen.AddSecurityAlertParams{
		Ref: ref, Title: "Tenant table failed the row-level security audit", Detail: fmt.Sprintf("%s table: %s.", f.Table, strings.ToLower(f.Why[:1])+f.Why[1:]),
		Tenants: "RLS audit", TableName: f.Table,
	}); err != nil {
		return "", fmt.Errorf("open alert on %s: %w", f.Table, err)
	}
	return ref, nil
}
