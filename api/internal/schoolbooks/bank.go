package schoolbooks

// A school's bank statements and their reconciliation. A statement is a month of one bank account as the bank
// reports it; reconciling links each of its lines to the ledger entry on that account with the same amount, on the
// line's day or within matchDays of it. The bank balance is the statement's closing; the book balance is the
// account's balance at the month's end; what stays unreconciled is the money on lines the books don't have yet.

import (
	"context"
	"errors"
	"fmt"
	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	matchDays       = 3
	maxBankLines    = 2000
	maxLabel        = 120
	monthLayout     = "2006-01"
	maxBankAmount   = 1_000_000_000_000
	statementExists = "That account already has a statement for the month."
)

type statementOut struct {
	ID                int64   `json:"id"`
	Account           string  `json:"account"`
	AccountName       string  `json:"account_name"`
	Label             string  `json:"label"`
	Month             string  `json:"month"`
	BankMinor         int64   `json:"bank_minor"`
	BookMinor         int64   `json:"book_minor"`
	Lines             int32   `json:"lines"`
	Matched           int32   `json:"matched"`
	UnmatchedLines    int32   `json:"unmatched_lines"`
	UnreconciledMinor int64   `json:"unreconciled_minor"`
	ReconciledAt      *string `json:"reconciled_at"`
	NewlyMatched      int     `json:"newly_matched"`
}

type bankLineIn struct {
	Date        string `json:"date"`
	Description string `json:"description"`
	AmountMinor int64  `json:"amount_minor"`
}

type statementIn struct {
	Account      string       `json:"account"`
	Month        string       `json:"month"`
	Label        string       `json:"label"`
	ClosingMinor int64        `json:"closing_minor"`
	Lines        []bankLineIn `json:"lines"`
}

func monthEnd(first time.Time) time.Time { return first.AddDate(0, 1, -1) }

func (h *Handler) loadStatements(ctx context.Context, school int64) ([]statementOut, error) {
	rows, err := h.q.BankStatements(ctx, school)
	if err != nil {
		return nil, err
	}
	out := make([]statementOut, 0, len(rows))
	for _, s := range rows {
		b, err := h.q.AccountBalanceAt(ctx, dbgen.AccountBalanceAtParams{AccountID: s.AccountID, Day: pgtype.Date{Time: monthEnd(s.Month.Time), Valid: true}})
		if err != nil {
			return nil, fmt.Errorf("book balance: %w", err)
		}
		out = append(out, statementOut{
			ID: s.ID, Account: s.Account, AccountName: s.AccountName, Label: s.Label, Month: s.Month.Time.Format(monthLayout),
			BankMinor: s.ClosingMinor, BookMinor: balance(b.Kind, b.OpeningMinor, b.DebitMinor, b.CreditMinor),
			Lines: s.Lines, Matched: s.Matched, UnmatchedLines: s.Lines - s.Matched, UnreconciledMinor: s.UnreconciledMinor,
			ReconciledAt: stamp(s.ReconciledAt),
		})
	}
	return out, nil
}

// bankStatements answers GET books/bank/: every statement, the latest month first.
func (h *Handler) bankStatements(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	list, err := h.loadStatements(r.Context(), school)
	if err != nil {
		serverError(w, "statements", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": list})
}

func (h *Handler) answerStatement(w http.ResponseWriter, r *http.Request, school, id int64, status, newly int) {
	list, err := h.loadStatements(r.Context(), school)
	if err != nil {
		serverError(w, "statements", err)
		return
	}
	for _, s := range list {
		if s.ID == id {
			s.NewlyMatched = newly
			httpx.WriteJSON(w, status, s)
			return
		}
	}
	httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
}

// checkStatement answers what is wrong with a statement to load, or "", with the month's first day.
func checkStatement(in *statementIn) (time.Time, string) {
	in.Label = strings.TrimSpace(in.Label)
	first, err := time.Parse(monthLayout, in.Month)
	if err != nil {
		return first, "Give the statement's month as YYYY-MM."
	}
	if in.Label == "" || len([]rune(in.Label)) > maxLabel {
		return first, "Give the bank's name for the account, in at most 120 characters."
	}
	if len(in.Lines) > maxBankLines || in.ClosingMinor > maxBankAmount || in.ClosingMinor < -maxBankAmount {
		return first, "A statement holds at most 2,000 lines."
	}
	last := monthEnd(first)
	for i, l := range in.Lines {
		day, err := time.Parse(dateLayout, l.Date)
		if err != nil || day.Before(first) || day.After(last) {
			return first, fmt.Sprintf("Line %d's date must fall in %s (YYYY-MM-DD).", i+1, in.Month)
		}
		if l.AmountMinor == 0 || l.AmountMinor > maxBankAmount || l.AmountMinor < -maxBankAmount {
			return first, fmt.Sprintf("Line %d needs an amount: money in positive, money out negative.", i+1)
		}
	}
	return first, ""
}

// loadStatement answers POST books/bank/statements/: one month of one bank account, as the bank reports it.
func (h *Handler) loadStatement(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Reconcile)
	if !ok {
		return
	}
	var in statementIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the statement's account, month, the bank's name for it, its closing balance and its lines.")
		return
	}
	first, problem := checkStatement(&in)
	if problem != "" {
		badRequest(w, problem)
		return
	}
	ctx := r.Context()
	acc, err := h.q.AccountByCode(ctx, dbgen.AccountByCodeParams{SchoolID: school, Code: in.Account})
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && acc.Kind != "asset") {
		badRequest(w, "A statement belongs to one of the school's bank accounts.")
		return
	}
	if err != nil {
		serverError(w, "account", err)
		return
	}
	var id int64
	refusal, status, err := h.inTx(ctx, func(q *dbgen.Queries) (string, int, error) {
		id, err = q.CreateBankStatement(ctx, dbgen.CreateBankStatementParams{
			SchoolID: school, AccountID: acc.ID, Month: pgtype.Date{Time: first, Valid: true}, Label: in.Label,
			ClosingMinor: in.ClosingMinor, CreatedBy: actor(r),
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return statementExists, http.StatusConflict, nil
		}
		if err != nil {
			return "", 0, fmt.Errorf("statement: %w", err)
		}
		for _, l := range in.Lines {
			day, _ := time.Parse(dateLayout, l.Date)
			if err := q.AddBankLine(ctx, dbgen.AddBankLineParams{StatementID: id, LineDate: pgtype.Date{Time: day, Valid: true}, Description: strings.TrimSpace(l.Description), AmountMinor: l.AmountMinor}); err != nil {
				return "", 0, fmt.Errorf("line: %w", err)
			}
		}
		return "", 0, nil
	})
	if err != nil {
		serverError(w, "load statement", err)
		return
	}
	if refusal != "" {
		h.refuse(w, refusal, status)
		return
	}
	h.record(r, school, "statement_loaded", "bank_statement", id, in.Month, nil, map[string]any{"account": in.Account, "month": in.Month, "closing_minor": in.ClosingMinor, "lines": len(in.Lines)})
	h.answerStatement(w, r, school, id, http.StatusCreated, 0)
}

// reconcile answers POST books/bank/statements/{id}/reconcile/: it matches every line it can and says how many.
func (h *Handler) reconcile(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Reconcile)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	ctx := r.Context()
	newly := 0
	refusal, status, err := h.inTx(ctx, func(q *dbgen.Queries) (string, int, error) {
		if err := q.LockSchoolLedger(ctx, school); err != nil {
			return "", 0, fmt.Errorf("lock: %w", err)
		}
		s, err := q.LockBankStatement(ctx, dbgen.LockBankStatementParams{SchoolID: school, ID: id})
		if errors.Is(err, pgx.ErrNoRows) {
			return "Not found.", http.StatusNotFound, nil
		}
		if err != nil {
			return "", 0, fmt.Errorf("lock statement: %w", err)
		}
		newly, err = matchLines(ctx, q, s)
		if err != nil {
			return "", 0, err
		}
		return "", 0, q.MarkStatementReconciled(ctx, s.ID)
	})
	if err != nil {
		serverError(w, "reconcile", err)
		return
	}
	if refusal != "" {
		h.refuse(w, refusal, status)
		return
	}
	h.record(r, school, "statement_reconciled", "bank_statement", id, "", nil, map[string]any{"newly_matched": newly})
	h.answerStatement(w, r, school, id, http.StatusOK, newly)
}

// matchLines links each unmatched line to the closest-dated unmatched entry of the same amount and direction.
func matchLines(ctx context.Context, q *dbgen.Queries, s dbgen.LockBankStatementRow) (int, error) {
	lines, err := q.UnmatchedBankLines(ctx, s.ID)
	if err != nil || len(lines) == 0 {
		return 0, err
	}
	from := lines[0].LineDate.Time.AddDate(0, 0, -matchDays)
	to := lines[len(lines)-1].LineDate.Time.AddDate(0, 0, matchDays)
	entries, err := q.UnmatchedAccountEntries(ctx, dbgen.UnmatchedAccountEntriesParams{
		AccountID: s.AccountID, FromDay: pgtype.Date{Time: from, Valid: true}, ToDay: pgtype.Date{Time: to, Valid: true},
	})
	if err != nil {
		return 0, fmt.Errorf("entries: %w", err)
	}
	taken := make(map[int64]bool, len(entries))
	matched := 0
	for _, l := range lines {
		best, gap := int64(0), matchDays+1
		for _, e := range entries {
			if taken[e.ID] || e.DebitMinor-e.CreditMinor != l.AmountMinor {
				continue
			}
			d := int(e.Day.Time.Sub(l.LineDate.Time).Hours() / 24)
			if d < 0 {
				d = -d
			}
			if d < gap {
				best, gap = e.ID, d
			}
		}
		if best == 0 {
			continue
		}
		taken[best] = true
		if err := q.MatchBankLine(ctx, dbgen.MatchBankLineParams{ID: l.ID, EntryID: pgtype.Int8{Int64: best, Valid: true}}); err != nil {
			return 0, fmt.Errorf("match: %w", err)
		}
		matched++
	}
	return matched, nil
}
