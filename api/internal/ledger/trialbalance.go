package ledger

import (
	"context"
	"encoding/csv"
	"fmt"
	"io"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
)

// The year's trial balance and general ledger, for the external auditor and the audit pack (the audit and tax spec,
// Tier 3). Maple's ledger never closes income and expense to equity, so the trial balance shows each balance-sheet
// account's balance at the year's end, each income and expense account's movement in the year, and the earlier
// years' profit as retained earnings, which keeps it in balance.

// RetainedEarningsLine is the trial balance's line for the earlier years' profit.
const RetainedEarningsLine = "RE"

type TrialBalanceLine struct {
	Account string `json:"account"`
	Name    string `json:"name"`
	Type    string `json:"type"`
	Debit   int64  `json:"debit_ugx"`
	Credit  int64  `json:"credit_ugx"`
}

type TrialBalance struct {
	FiscalYear string             `json:"fiscal_year"`
	YearEnd    string             `json:"year_end"`
	Lines      []TrialBalanceLine `json:"lines"`
	Debits     int64              `json:"debits"`
	Credits    int64              `json:"credits"`
}

// TrialBalanceFor answers the trial balance of the fiscal year starting start.
func TrialBalanceFor(ctx context.Context, tx pgx.Tx, start time.Time) (TrialBalance, error) {
	end := start.AddDate(1, 0, -1)
	tb := TrialBalance{FiscalYear: FiscalYear(start), YearEnd: end.Format(time.DateOnly), Lines: []TrialBalanceLine{}}
	rows, err := tx.Query(ctx, `SELECT a.code, a.name, a.account_type,
			COALESCE(sum(l.debit_minor - l.credit_minor) FILTER (WHERE e.entry_date < $1), 0)::bigint,
			COALESCE(sum(l.debit_minor - l.credit_minor) FILTER (WHERE e.entry_date BETWEEN $1 AND $2), 0)::bigint
		FROM chart_of_accounts a JOIN journal_lines l ON l.account_code = a.code JOIN journal_entries e ON e.id = l.entry_id
		WHERE e.entry_date <= $2 GROUP BY a.code, a.name, a.account_type ORDER BY a.code`, start, end)
	if err != nil {
		return tb, fmt.Errorf("the trial balance: %w", err)
	}
	defer rows.Close()
	var retained int64 // the earlier years' income less expense, as a debit balance
	for rows.Next() {
		var l TrialBalanceLine
		var before, during int64
		if err := rows.Scan(&l.Account, &l.Name, &l.Type, &before, &during); err != nil {
			return tb, fmt.Errorf("the trial balance: %w", err)
		}
		balance := before + during
		if l.Type == "revenue" || l.Type == "expense" {
			retained += before
			balance = during
		}
		tb.add(l, balance)
	}
	if err := rows.Err(); err != nil {
		return tb, fmt.Errorf("the trial balance: %w", err)
	}
	tb.add(TrialBalanceLine{Account: RetainedEarningsLine, Name: "Retained earnings (earlier years' profit)", Type: "equity"}, retained)
	return tb, nil
}

func (tb *TrialBalance) add(l TrialBalanceLine, balance int64) {
	if balance == 0 {
		return
	}
	if balance > 0 {
		l.Debit = balance
	} else {
		l.Credit = -balance
	}
	tb.Debits += l.Debit
	tb.Credits += l.Credit
	tb.Lines = append(tb.Lines, l)
}

// WriteGeneralLedger writes the fiscal year's journal lines as CSV, in date and entry order, each with its entry's
// link in the hash chain.
func WriteGeneralLedger(ctx context.Context, tx pgx.Tx, start time.Time, out io.Writer) error {
	rows, err := tx.Query(ctx, `SELECT e.entry_date, e.id, e.idempotency_key, e.description, e.source_type, e.source_id, l.account_code,
			l.debit_minor, l.credit_minor, COALESCE(c.entry_hash, '')
		FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id LEFT JOIN journal_chain c ON c.entry_id = e.id
		WHERE e.entry_date BETWEEN $1 AND $2 ORDER BY e.entry_date, e.id, l.id`, start, start.AddDate(1, 0, -1))
	if err != nil {
		return fmt.Errorf("the general ledger: %w", err)
	}
	defer rows.Close()
	w := csv.NewWriter(out)
	if err := w.Write([]string{"entry_date", "entry_id", "key", "description", "source_type", "source_id", "account", "debit_ugx", "credit_ugx", "entry_hash"}); err != nil {
		return err
	}
	for rows.Next() {
		var date time.Time
		var id, debit, credit int64
		var key, description, sourceType, sourceID, account, hash string
		if err := rows.Scan(&date, &id, &key, &description, &sourceType, &sourceID, &account, &debit, &credit, &hash); err != nil {
			return fmt.Errorf("the general ledger: %w", err)
		}
		if err := w.Write([]string{date.Format(time.DateOnly), strconv.FormatInt(id, 10), key, CSVSafe(description), sourceType, sourceID,
			account, strconv.FormatInt(debit, 10), strconv.FormatInt(credit, 10), hash}); err != nil {
			return err
		}
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("the general ledger: %w", err)
	}
	w.Flush()
	return w.Error()
}

// CSVSafe keeps a spreadsheet from reading text as a formula.
func CSVSafe(s string) string {
	if s != "" && (s[0] == '=' || s[0] == '+' || s[0] == '-' || s[0] == '@') {
		return "'" + s
	}
	return s
}
