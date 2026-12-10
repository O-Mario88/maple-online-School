package schoolbooks

// A school's budget for a term: what it plans to spend from each expense account, against what the term spent.

import (
	"context"
	"errors"
	"fmt"
	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const maxBudgetLines = 500

type budgetLine struct {
	Account     string `json:"account"`
	AccountName string `json:"account_name"`
	AmountMinor int64  `json:"amount_minor"`
	SpentMinor  int64  `json:"spent_minor"`
}

type budgetOut struct {
	Term        int64        `json:"term"`
	BudgetMinor int64        `json:"budget_minor"`
	SpentMinor  int64        `json:"spent_minor"`
	Lines       []budgetLine `json:"lines"`
}

// termBudget answers the term's budget, and what the term spent from every expense account; nil lines mean none set.
func termBudget(ctx context.Context, q *dbgen.Queries, school int64, term *dbgen.BooksTermRow) (budgetOut, error) {
	rows, err := q.TermBudget(ctx, dbgen.TermBudgetParams{SchoolID: school, TermID: term.ID, FromDay: term.StartDate, ToDay: term.EndDate})
	if err != nil {
		return budgetOut{}, fmt.Errorf("budget: %w", err)
	}
	f, err := q.BooksFlows(ctx, dbgen.BooksFlowsParams{SchoolID: school, FromDay: term.StartDate, ToDay: term.EndDate})
	if err != nil {
		return budgetOut{}, fmt.Errorf("spent: %w", err)
	}
	out := budgetOut{Term: term.ID, SpentMinor: f.ExpensesMinor, Lines: make([]budgetLine, 0, len(rows))}
	for _, b := range rows {
		out.BudgetMinor += b.AmountMinor
		out.Lines = append(out.Lines, budgetLine{Account: b.Account, AccountName: b.AccountName, AmountMinor: b.AmountMinor, SpentMinor: b.SpentMinor})
	}
	return out, nil
}

// budgetTerm finds the term asked for, or writes why there is none.
func (h *Handler) budgetTerm(w http.ResponseWriter, r *http.Request, school int64) (*dbgen.BooksTermRow, bool) {
	term, found, err := h.term(r, school)
	if err != nil {
		serverError(w, "term", err)
		return nil, false
	}
	if !found || term == nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "A budget belongs to one of the school's terms.")
		return nil, false
	}
	return term, true
}

// budget answers GET books/budget/?term=.
func (h *Handler) budget(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	term, ok := h.budgetTerm(w, r, school)
	if !ok {
		return
	}
	out, err := termBudget(r.Context(), h.q, school, term)
	if err != nil {
		serverError(w, "budget", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// setBudget answers PUT books/budget/?term=: the term's budget, replaced by the lines sent.
func (h *Handler) setBudget(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Approve)
	if !ok {
		return
	}
	term, ok := h.budgetTerm(w, r, school)
	if !ok {
		return
	}
	var in struct {
		Lines []struct {
			Account     string `json:"account"`
			AmountMinor int64  `json:"amount_minor"`
		} `json:"lines"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || len(in.Lines) > maxBudgetLines {
		badRequest(w, "Send the budget's lines: each expense account and the amount planned for it.")
		return
	}
	ctx := r.Context()
	refusal, _, err := h.inTx(ctx, func(q *dbgen.Queries) (string, int, error) {
		if err := q.ClearTermBudget(ctx, dbgen.ClearTermBudgetParams{SchoolID: school, TermID: term.ID}); err != nil {
			return "", 0, fmt.Errorf("clear: %w", err)
		}
		for i, l := range in.Lines {
			acc, err := q.AccountByCode(ctx, dbgen.AccountByCodeParams{SchoolID: school, Code: l.Account})
			if errors.Is(err, pgx.ErrNoRows) || (err == nil && acc.Kind != "expense") {
				return fmt.Sprintf("Line %d: a budget is for the school's expense accounts.", i+1), http.StatusBadRequest, nil
			}
			if err != nil {
				return "", 0, fmt.Errorf("account: %w", err)
			}
			if l.AmountMinor < 0 || l.AmountMinor > maxBillAmount {
				return fmt.Sprintf("Line %d: the amount can't be below nothing.", i+1), http.StatusBadRequest, nil
			}
			if err := q.SetBudgetLine(ctx, dbgen.SetBudgetLineParams{SchoolID: school, TermID: term.ID, AccountID: acc.ID, AmountMinor: l.AmountMinor}); err != nil {
				return "", 0, fmt.Errorf("line: %w", err)
			}
		}
		return "", 0, nil
	})
	if err != nil {
		serverError(w, "set budget", err)
		return
	}
	if refusal != "" {
		badRequest(w, refusal)
		return
	}
	out, err := termBudget(ctx, h.q, school, term)
	if err != nil {
		serverError(w, "budget", err)
		return
	}
	h.record(r, school, "budget_set", "budget", 0, "", nil, map[string]any{"lines": in.Lines})
	httpx.WriteJSON(w, http.StatusOK, out)
}
