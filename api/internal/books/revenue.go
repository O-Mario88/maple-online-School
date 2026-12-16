package books

// Platform Revenue, Escrow & Commission Ledger (Maple Command › Finance › Revenue). It reads the settlement batches
// (Settlements, phase 23g) and splits each one: what its ledger entries hold for teachers (the teacher pools,
// payables and tutoring escrow) is escrow, and the rest of what reached Maple after fees and refunds is Maple's. A
// month's totals add what the page brought forward from before its records (maple_brought_forward, page "revenue":
// gross, fees, refunds, escrow, maple and transactions, plus byos_gross and byos_transactions, the money schools run
// through Maple at 0%). Amounts are whole shillings.

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

const (
	revenuePath = "/api/v1/command/revenue/"
	// revenueMonths is how many months the page's charts show, ending at the month chosen.
	revenueMonths = 12
	revenuePage   = "revenue"
)

// escrowAccounts hold money for teachers until it is paid out.
var escrowAccounts = []string{ledger.AsyncPool, ledger.LivePool, ledger.TeacherPayable, ledger.TutoringEscrow}

type revenueBatch struct {
	Reference    string `json:"reference"`
	Provider     string `json:"provider"`
	Day          string `json:"day"`
	Transactions int    `json:"transactions"`
	Gross        int64  `json:"gross"`
	Fees         int64  `json:"fees"`
	Refunds      int64  `json:"refunds"`
	Escrow       int64  `json:"escrow"`
	Maple        int64  `json:"maple"`
	// Status is how the page labels the batch: Settling until its deposit is matched, Mismatch while a difference
	// waits to be explained, Settled after.
	Status string `json:"status"`
}

type revenueTotals struct {
	Gross            int64 `json:"gross"`
	Fees             int64 `json:"fees"`
	Refunds          int64 `json:"refunds"`
	Escrow           int64 `json:"escrow"`
	Maple            int64 `json:"maple"`
	Transactions     int64 `json:"transactions"`
	ByosGross        int64 `json:"byos_gross"`
	ByosTransactions int64 `json:"byos_transactions"`
}

type revenueMonth struct {
	Month  string `json:"month"`
	Gross  int64  `json:"gross"`
	Fees   int64  `json:"fees"`
	Escrow int64  `json:"escrow"`
	Maple  int64  `json:"maple"`
	Byos   int64  `json:"byos"`
}

func (h *Handler) mountRevenue(r chi.Router) {
	r.Get(revenuePath, h.revenue)
}

func batchStatus(b settlementBatch) string {
	switch {
	case b.Deposit == nil:
		return "Settling"
	case *b.Deposit != b.Expected && !b.Resolved:
		return "Mismatch"
	default:
		return "Settled"
	}
}

// revenueBatches are the batches made on days in [from, to), newest first, each with its escrow.
func revenueBatches(ctx context.Context, tx pgx.Tx, from, to time.Time) ([]revenueBatch, error) {
	rows, err := tx.Query(ctx, `SELECT `+batchColumns+`,
			COALESCE((SELECT sum(l.credit_minor - l.debit_minor) FROM maple_settlement_batch_entries be
				JOIN journal_lines l ON l.entry_id = be.entry_id
				WHERE be.batch_id = b.id AND l.account_code = ANY($3)), 0)::bigint
		FROM maple_settlement_batches b WHERE day >= $1 AND day < $2 ORDER BY day DESC, id DESC`, from, to, escrowAccounts)
	if err != nil {
		return nil, fmt.Errorf("revenue batches: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (revenueBatch, error) {
		var escrow int64
		b, err := scanBatch(row, &escrow)
		if err != nil {
			return revenueBatch{}, err
		}
		return revenueBatch{Reference: b.Reference, Provider: b.Provider, Day: b.Day, Transactions: b.Transactions, Gross: b.Gross,
			Fees: b.Fees, Refunds: b.Refunds, Escrow: escrow, Maple: b.Expected - escrow, Status: batchStatus(b)}, nil
	})
}

// broughtForward is what a page brought forward, by measure and period.
func broughtForward(ctx context.Context, tx pgx.Tx, page string) (forwardOf, error) {
	rows, err := tx.Query(ctx, `SELECT measure, period, amount FROM maple_brought_forward WHERE page = $1`, page)
	if err != nil {
		return nil, fmt.Errorf("brought forward: %w", err)
	}
	defer rows.Close()
	out := forwardOf{}
	for rows.Next() {
		var measure, period string
		var amount int64
		if err := rows.Scan(&measure, &period, &amount); err != nil {
			return nil, err
		}
		out[[2]string{measure, period}] = amount
	}
	return out, rows.Err()
}

func revenueOf(batches []revenueBatch, month string, f forwardOf) revenueTotals {
	t := revenueTotals{
		Gross: f.get("gross", month), Fees: f.get("fees", month), Refunds: f.get("refunds", month), Escrow: f.get("escrow", month),
		Maple: f.get("maple", month), Transactions: f.get("transactions", month),
		ByosGross: f.get("byos_gross", month), ByosTransactions: f.get("byos_transactions", month),
	}
	for _, b := range batches {
		if b.Day[:7] != month {
			continue
		}
		t.Gross += b.Gross
		t.Fees += b.Fees
		t.Refunds += b.Refunds
		t.Escrow += b.Escrow
		t.Maple += b.Maple
		t.Transactions += int64(b.Transactions)
	}
	return t
}

// revenue is the page for a month (?month=YYYY-MM; by default the newest month with batches, else this month).
func (h *Handler) revenue(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	var out map[string]any
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		mrows, err := tx.Query(ctx, `SELECT DISTINCT to_char(day, 'YYYY-MM') FROM maple_settlement_batches ORDER BY 1 DESC`)
		if err != nil {
			return fmt.Errorf("revenue months: %w", err)
		}
		months, err := pgx.CollectRows(mrows, pgx.RowTo[string])
		if err != nil {
			return fmt.Errorf("revenue months: %w", err)
		}
		month := r.URL.Query().Get("month")
		if month == "" {
			month = h.today().Format("2006-01")
			if len(months) > 0 {
				month = months[0]
			}
		}
		start, err := time.Parse("2006-01", month)
		if err != nil {
			return refused{http.StatusBadRequest, "invalid", "Choose a month such as 2026-12."}
		}
		first := start.AddDate(0, 1-revenueMonths, 0)
		batches, err := revenueBatches(ctx, tx, first, start.AddDate(0, 1, 0))
		if err != nil {
			return err
		}
		f, err := broughtForward(ctx, tx, revenuePage)
		if err != nil {
			return err
		}
		shown := []revenueBatch{}
		for _, b := range batches {
			if b.Day[:7] == month {
				shown = append(shown, b)
			}
		}
		history := make([]revenueMonth, 0, revenueMonths)
		for i := range revenueMonths {
			m := first.AddDate(0, i, 0).Format("2006-01")
			t := revenueOf(batches, m, f)
			history = append(history, revenueMonth{Month: m, Gross: t.Gross, Fees: t.Fees, Escrow: t.Escrow, Maple: t.Maple, Byos: t.ByosGross})
		}
		out = map[string]any{
			"as_of": h.today().Format(time.DateOnly), "month": month, "months": months, "batches": shown,
			"totals":   revenueOf(batches, month, f),
			"previous": revenueOf(batches, start.AddDate(0, -1, 0).Format("2006-01"), f),
			"history":  history,
		}
		return nil
	})
	if err != nil {
		fail(w, "revenue", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}
