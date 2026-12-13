package books

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// The fiscal year's close (the audit and tax spec, Tier 3; phase 27k). Once a year has ended, an admin proposes a
// year-end adjustment (CLOSING: accruals, cut-off, revaluation; AUDIT_ADJUSTMENT: one the external auditor agreed)
// as balanced lines that never touch cash (10xx); another admin approves it, which posts it dated 30 June into the
// closed June (ledger.PostYearEndAdjustment) and trues the year's corporate and deferred tax up to it.

const (
	yearEndPath        = "/api/v1/command/year-end/"
	maxAdjustmentLines = 20
	adjustmentsShown   = 200
	cashAccountsPrefix = "10"
)

type AdjustmentLine struct {
	Account   string `json:"account"`
	DebitUGX  int64  `json:"debit_ugx"`
	CreditUGX int64  `json:"credit_ugx"`
}

type YearEndAdjustment struct {
	ID          int64            `json:"id"`
	FiscalYear  string           `json:"fiscal_year"`
	Kind        string           `json:"kind"`
	Description string           `json:"description"`
	Lines       []AdjustmentLine `json:"lines"`
	Status      string           `json:"status"`
	ProposedBy  string           `json:"proposed_by"`
	ProposedAt  time.Time        `json:"proposed_at"`
	DecidedBy   *string          `json:"decided_by"`
	DecidedAt   *time.Time       `json:"decided_at"`
	Note        string           `json:"note"`
	EntryKey    *string          `json:"entry_key"`
}

func (h *Handler) mountYearEnd(r chi.Router) {
	r.Get(yearEndPath, h.yearEnd)
	r.Post(yearEndPath+"adjustments/", h.proposeAdjustment)
	r.Post(yearEndPath+"adjustments/{id}/approve/", h.approveAdjustment)
	r.Post(yearEndPath+"adjustments/{id}/reject/", h.rejectAdjustment)
	r.Get(yearEndPath+"pack.zip", h.adminPack)
	r.Post(yearEndPath+"lock/", h.proposeLock)
	r.Post(yearEndPath+"lock/confirm/", h.confirmLock)
	r.Post(yearEndPath+"lock/cancel/", h.cancelLock)
}

const adjustmentSQL = `SELECT j.id, f.fy, j.kind, j.description, j.lines, j.status, COALESCE(NULLIF(p.full_name, ''), p.email), j.proposed_at,
		COALESCE(NULLIF(d.full_name, ''), d.email), j.decided_at, j.note, j.entry_key
	FROM year_end_adjustments j
	CROSS JOIN LATERAL (SELECT 'FY' || extract(year FROM j.year_start)::int || '-' || lpad(((extract(year FROM j.year_start)::int + 1) % 100)::text, 2, '0') AS fy) f
	JOIN accounts_user p ON p.id = j.proposed_by LEFT JOIN accounts_user d ON d.id = j.decided_by`

func adjustmentsWhere(ctx context.Context, tx pgx.Tx, where string, args ...any) ([]YearEndAdjustment, error) {
	rows, err := tx.Query(ctx, adjustmentSQL+" "+where, args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (a YearEndAdjustment, err error) {
		var lines []byte
		if err = r.Scan(&a.ID, &a.FiscalYear, &a.Kind, &a.Description, &lines, &a.Status, &a.ProposedBy, &a.ProposedAt,
			&a.DecidedBy, &a.DecidedAt, &a.Note, &a.EntryKey); err != nil {
			return
		}
		err = json.Unmarshal(lines, &a.Lines)
		return
	})
}

func adjustment(ctx context.Context, tx pgx.Tx, id int64) (YearEndAdjustment, error) {
	list, err := adjustmentsWhere(ctx, tx, "WHERE j.id = $1", id)
	if err != nil {
		return YearEndAdjustment{}, err
	}
	if len(list) == 0 {
		return YearEndAdjustment{}, refused{http.StatusNotFound, "not_found", "There is no such adjustment."}
	}
	return list[0], nil
}

// yearEnd answers a fiscal year's close (?fy=; last year by default): whether it has ended, its status and its
// adjustments, newest first.
func (h *Handler) yearEnd(w http.ResponseWriter, r *http.Request) {
	today := h.today()
	fy := r.URL.Query().Get("fy")
	if fy == "" {
		fy = ledger.FiscalYear(today.AddDate(-1, 0, 0))
	}
	start, ok := ledger.FiscalYearStart(fy)
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Name the fiscal year like FY2026-27.")
		return
	}
	out := struct {
		FiscalYear  string              `json:"fiscal_year"`
		YearEnd     string              `json:"year_end"`
		Ended       bool                `json:"ended"`
		Status      string              `json:"status"`
		Lock        YearLock            `json:"lock"`
		Adjustments []YearEndAdjustment `json:"adjustments"`
	}{FiscalYear: fy, YearEnd: start.AddDate(1, 0, -1).Format(time.DateOnly), Ended: !today.Before(start.AddDate(1, 0, 0))}
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) (err error) {
		if out.Lock, err = yearLock(r.Context(), tx, start); err != nil {
			return err
		}
		out.Status = out.Lock.Status
		out.Adjustments, err = adjustmentsWhere(r.Context(), tx, "WHERE j.year_start = $1 ORDER BY j.id DESC LIMIT $2", start, adjustmentsShown)
		return err
	})
	if err != nil {
		fail(w, "read the year's close", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

type adjustmentProposal struct {
	FiscalYear  string           `json:"fiscal_year"`
	Kind        string           `json:"kind"`
	Description string           `json:"description"`
	Lines       []AdjustmentLine `json:"lines"`
}

// check answers the year's start and the problem with the proposal, if any; accounts are checked in the database.
func (in adjustmentProposal) check() (time.Time, string) {
	start, ok := ledger.FiscalYearStart(in.FiscalYear)
	switch {
	case !ok:
		return start, "Name the fiscal year like FY2026-27."
	case in.Kind != "CLOSING" && in.Kind != "AUDIT_ADJUSTMENT":
		return start, "The kind is CLOSING or AUDIT_ADJUSTMENT."
	case in.Description == "" || len(in.Description) > maxReason:
		return start, "Describe the adjustment in under 300 characters."
	case len(in.Lines) < 2 || len(in.Lines) > maxAdjustmentLines:
		return start, "Give from 2 to 20 lines."
	}
	var debits, credits int64
	for _, l := range in.Lines {
		switch {
		case (l.DebitUGX > 0) == (l.CreditUGX > 0) || l.DebitUGX < 0 || l.CreditUGX < 0:
			return start, "Each line is a debit or a credit in whole shillings, not both."
		case strings.HasPrefix(l.Account, cashAccountsPrefix):
			return start, "A year-end adjustment never moves cash: leave out the bank and clearing accounts (10xx)."
		}
		debits += l.DebitUGX
		credits += l.CreditUGX
	}
	if debits != credits {
		return start, fmt.Sprintf("The debits (%d) and credits (%d) must balance.", debits, credits)
	}
	return start, ""
}

// proposeAdjustment has an admin propose a year-end adjustment to a year that has ended, waiting for a second admin.
func (h *Handler) proposeAdjustment(w http.ResponseWriter, r *http.Request) {
	var in adjustmentProposal
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the adjustment's details.")
		return
	}
	in.Description = strings.TrimSpace(in.Description)
	start, msg := in.check()
	if msg != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", msg)
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var out YearEndAdjustment
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		accounts := make([]string, 0, len(in.Lines))
		for _, l := range in.Lines {
			accounts = append(accounts, l.Account)
		}
		var known int
		if err := tx.QueryRow(r.Context(), `SELECT count(DISTINCT code) FROM chart_of_accounts WHERE code = ANY($1)`, accounts).Scan(&known); err != nil {
			return err
		}
		distinct := map[string]bool{}
		for _, a := range accounts {
			distinct[a] = true
		}
		lock, err := yearLock(r.Context(), tx, start)
		if err != nil {
			return err
		}
		switch {
		case known != len(distinct):
			return refused{http.StatusBadRequest, "invalid", "Use accounts from Maple's chart of accounts."}
		case h.today().Before(start.AddDate(1, 0, 0)):
			return conflict("year_open", "That year hasn't ended; post to it as usual.")
		case lock.Status == "AUDITED_LOCKED":
			return conflict("year_locked", "That year is audited and locked.")
		case lock.Status == "LOCK_PROPOSED":
			return conflict("lock_proposed", "That year's lock is waiting; cancel it to adjust the year.")
		}
		lines, err := json.Marshal(in.Lines)
		if err != nil {
			return err
		}
		var id int64
		if err := tx.QueryRow(r.Context(), `INSERT INTO year_end_adjustments (year_start, kind, description, lines, proposed_by)
			VALUES ($1, $2, $3, $4, $5) RETURNING id`, start, in.Kind, in.Description, lines, me).Scan(&id); err != nil {
			return err
		}
		out, err = adjustment(r.Context(), tx, id)
		return err
	})
	if err != nil {
		fail(w, "propose a year-end adjustment", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

// decideAdjustment locks a proposed adjustment for a decision by an admin other than its proposer, applies it and
// answers it.
func (h *Handler) decideAdjustment(w http.ResponseWriter, r *http.Request, what string, apply func(tx pgx.Tx, a YearEndAdjustment, me int64) error) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There is no such adjustment.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var out YearEndAdjustment
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var proposer int64
		if err := tx.QueryRow(r.Context(), `SELECT proposed_by FROM year_end_adjustments WHERE id = $1 FOR UPDATE`, id).Scan(&proposer); errors.Is(err, pgx.ErrNoRows) {
			return refused{http.StatusNotFound, "not_found", "There is no such adjustment."}
		} else if err != nil {
			return err
		}
		a, err := adjustment(r.Context(), tx, id)
		switch {
		case err != nil:
			return err
		case a.Status != "Proposed":
			return conflict("decided", "That adjustment is already "+strings.ToLower(a.Status)+".")
		case proposer == me:
			return refused{http.StatusForbidden, "own_request", "A second admin decides on a year-end adjustment; you proposed this one."}
		}
		if err := apply(tx, a, me); err != nil {
			return err
		}
		out, err = adjustment(r.Context(), tx, id)
		return err
	})
	if err != nil {
		fail(w, what, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// approveAdjustment posts the adjustment dated the year's last day and trues the year's taxes up to it.
func (h *Handler) approveAdjustment(w http.ResponseWriter, r *http.Request) {
	h.decideAdjustment(w, r, "approve a year-end adjustment", func(tx pgx.Tx, a YearEndAdjustment, me int64) error {
		start, _ := ledger.FiscalYearStart(a.FiscalYear)
		yearEnd := start.AddDate(1, 0, -1)
		source := "year_end_adjustment"
		if a.Kind == "AUDIT_ADJUSTMENT" {
			source = "audit_adjustment"
		}
		e := ledger.Entry{Key: fmt.Sprintf("yearend:%s:%d", a.FiscalYear, a.ID), Stream: ledger.Settlement, Date: yearEnd,
			Description: a.Description, SourceType: source, SourceID: a.FiscalYear, PostedBy: &me,
			Metadata: map[string]any{"adjustment": a.ID, "kind": a.Kind}}
		for _, l := range a.Lines {
			e.Lines = append(e.Lines, ledger.Line{Account: l.Account, Debit: l.DebitUGX, Credit: l.CreditUGX})
		}
		if _, err := ledger.PostYearEndAdjustment(r.Context(), tx, e); errors.Is(err, ledger.ErrYearLocked) {
			return conflict("year_locked", "That year is audited and locked.")
		} else if err != nil {
			return err
		}
		if _, err := tx.Exec(r.Context(), `UPDATE year_end_adjustments SET status = 'Approved', decided_by = $2, decided_at = now(), entry_key = $3
			WHERE id = $1`, a.ID, me, e.Key); err != nil {
			return err
		}
		_, _, err := ledger.TrueUpYearEndTax(r.Context(), tx, yearEnd, fmt.Sprintf("adj%d", a.ID))
		return err
	})
}

func (h *Handler) rejectAdjustment(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Reason string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || strings.TrimSpace(in.Reason) == "" || len(in.Reason) > maxReason {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the reason in under 300 characters.")
		return
	}
	h.decideAdjustment(w, r, "reject a year-end adjustment", func(tx pgx.Tx, a YearEndAdjustment, me int64) error {
		_, err := tx.Exec(r.Context(), `UPDATE year_end_adjustments SET status = 'Rejected', decided_by = $2, decided_at = now(), note = $3
			WHERE id = $1`, a.ID, me, strings.TrimSpace(in.Reason))
		return err
	})
}
