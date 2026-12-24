package schoolbooks

// The Accounting overview's figures: a term's income and expenses with the term before's for the change, the
// year's months for the trend, and the balance sheet's top level (each asset, liability and equity sub-category).
// All of it comes from the ledger, plus what the school brought forward from before Maple kept its books
// (school_brought_forward, page "accounting": "income" and "expenses" for a term, "income:2026-01" for a month).

import (
	"context"
	"errors"
	"fmt"
	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const overviewPage = "accounting"

// kampala is the school day's clock: terms, months and "today" are Kampala's.
var kampala = time.FixedZone("EAT", 3*60*60)

// schoolDay is the school's own calendar day at an instant, whatever zone the server's clock is in.
func schoolDay(at time.Time) pgtype.Date {
	return pgtype.Date{Time: at.In(kampala), Valid: true}
}

type flows struct {
	IncomeMinor   int64 `json:"income_minor"`
	ExpensesMinor int64 `json:"expenses_minor"`
}

type monthFlows struct {
	Month int32 `json:"month"`
	flows
}

type topBalance struct {
	Kind         string `json:"kind"`
	Sub          string `json:"sub"`
	BalanceMinor int64  `json:"balance_minor"`
}

// broughtForward is a page's stored figures: by term and measure, and by measure alone for the months.
type broughtForward struct {
	byTerm  map[int64]map[string]int64
	byMonth map[string]int64
}

func (h *Handler) loadBroughtForward(ctx context.Context, school int64) (broughtForward, error) {
	rows, err := h.q.BroughtForwardFor(ctx, dbgen.BroughtForwardForParams{SchoolID: school, Page: overviewPage})
	if err != nil {
		return broughtForward{}, err
	}
	bf := broughtForward{byTerm: map[int64]map[string]int64{}, byMonth: map[string]int64{}}
	for _, r := range rows {
		if r.Measure == "income" || r.Measure == "expenses" {
			if bf.byTerm[r.TermID] == nil {
				bf.byTerm[r.TermID] = map[string]int64{}
			}
			bf.byTerm[r.TermID][r.Measure] += r.Amount
			continue
		}
		bf.byMonth[r.Measure] += r.Amount
	}
	return bf, nil
}

// overview answers GET books/overview/?term=&year=.
func (h *Handler) overview(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	ctx := r.Context()
	today := time.Now().In(kampala)
	year := today.Year()
	if asked := r.URL.Query().Get("year"); asked != "" {
		y, err := strconv.Atoi(asked)
		if err != nil || y < 2000 || y > 2100 {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "The year must be one like 2026.")
			return
		}
		year = y
	}
	term, found, err := h.term(r, school)
	if err != nil {
		serverError(w, "term", err)
		return
	}
	if !found {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "The school has no such term.")
		return
	}
	out, err := h.overviewFor(ctx, school, term, year, today)
	if err != nil {
		serverError(w, "overview", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) overviewFor(ctx context.Context, school int64, term *dbgen.BooksTermRow, year int, today time.Time) (map[string]any, error) {
	bf, err := h.loadBroughtForward(ctx, school)
	if err != nil {
		return nil, fmt.Errorf("brought forward: %w", err)
	}
	out := map[string]any{"term": nil, "previous": nil, "budget": nil}
	from := pgtype.Date{Time: time.Date(1900, 1, 1, 0, 0, 0, 0, time.UTC), Valid: true}
	to := pgtype.Date{Time: time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, time.UTC), Valid: true}
	asOf := pgtype.Date{}
	if term != nil {
		out["term"] = term.ID
		from, to = term.StartDate, term.EndDate
		if term.EndDate.Time.Format(dateLayout) < today.Format(dateLayout) {
			asOf = term.EndDate
		}
	}
	if out["figures"], err = h.termFlows(ctx, school, term, from, to, bf); err != nil {
		return nil, err
	}
	if term != nil {
		b, err := termBudget(ctx, h.q, school, term)
		if err != nil {
			return nil, err
		}
		if len(b.Lines) > 0 {
			out["budget"] = map[string]any{"budget_minor": b.BudgetMinor, "spent_minor": b.SpentMinor}
		}
	}
	if term != nil {
		before, err := h.q.BooksTermBefore(ctx, dbgen.BooksTermBeforeParams{SchoolID: school, Before: term.StartDate})
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return nil, fmt.Errorf("last term: %w", err)
		}
		if err == nil {
			prev := dbgen.BooksTermRow(before)
			if out["previous"], err = h.termFlows(ctx, school, &prev, prev.StartDate, prev.EndDate, bf); err != nil {
				return nil, err
			}
		}
	}
	balances, assets, err := h.topBalances(ctx, school, asOf)
	if err != nil {
		return nil, err
	}
	out["balances"], out["total_assets_minor"] = balances, assets
	months, err := h.q.BooksMonthFlows(ctx, dbgen.BooksMonthFlowsParams{SchoolID: school, Year: int32(year)})
	if err != nil {
		return nil, fmt.Errorf("months: %w", err)
	}
	trend := make([]monthFlows, 0, len(months))
	for _, m := range months {
		key := fmt.Sprintf("%04d-%02d", year, m.Month)
		trend = append(trend, monthFlows{Month: m.Month, flows: flows{
			IncomeMinor:   m.IncomeMinor + bf.byMonth["income:"+key],
			ExpensesMinor: m.ExpensesMinor + bf.byMonth["expenses:"+key],
		}})
	}
	out["trend"] = map[string]any{"year": year, "months": trend}
	return out, nil
}

func (h *Handler) termFlows(ctx context.Context, school int64, term *dbgen.BooksTermRow, from, to pgtype.Date, bf broughtForward) (flows, error) {
	f, err := h.q.BooksFlows(ctx, dbgen.BooksFlowsParams{SchoolID: school, FromDay: from, ToDay: to})
	if err != nil {
		return flows{}, fmt.Errorf("flows: %w", err)
	}
	out := flows{IncomeMinor: f.IncomeMinor, ExpensesMinor: f.ExpensesMinor}
	if term != nil {
		out.IncomeMinor += bf.byTerm[term.ID]["income"]
		out.ExpensesMinor += bf.byTerm[term.ID]["expenses"]
	}
	return out, nil
}

// topBalances sums the balance sheet's accounts by sub-category, in the order the school set them up, as at the
// end of asOf when it is given; it also answers the total of the assets.
func (h *Handler) topBalances(ctx context.Context, school int64, asOf pgtype.Date) ([]topBalance, int64, error) {
	accounts, err := h.q.ChartAccounts(ctx, dbgen.ChartAccountsParams{SchoolID: school, AsOf: asOf})
	if err != nil {
		return nil, 0, fmt.Errorf("accounts: %w", err)
	}
	out := []topBalance{}
	at := map[string]int{}
	var assets int64
	for _, a := range accounts {
		if a.Kind != "asset" && a.Kind != "liability" && a.Kind != "equity" {
			continue
		}
		b := balance(a.Kind, a.OpeningMinor, a.DebitMinor, a.CreditMinor)
		if a.Kind == "asset" {
			assets += b
		}
		key := a.Kind + "|" + a.Sub
		if i, ok := at[key]; ok {
			out[i].BalanceMinor += b
			continue
		}
		at[key] = len(out)
		out = append(out, topBalance{Kind: a.Kind, Sub: a.Sub, BalanceMinor: b})
	}
	return out, assets, nil
}
