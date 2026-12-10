package schoolbooks

// The Accounting overview's six financial reports for a term, each built as a table of rows that reportfiles.go
// draws as a PDF or writes as a CSV. Balances are as at the term's end (or today, while it runs); movements are the
// term's postings. Every figure comes from the ledger and the accounts' opening balances.

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

type rowKind int

const (
	rowPlain rowKind = iota
	rowHeading
	rowTotal
)

// cell is a column's text, or an amount (blank when it has none).
type cell struct {
	text  string
	n     int64
	isNum bool
}

func txt(s string) cell { return cell{text: s} }
func amt(n int64) cell  { return cell{n: n, isNum: true} }
func blank() cell       { return cell{} }
func amtOrBlank(n int64) cell {
	if n == 0 {
		return blank()
	}
	return amt(n)
}

type reportRow struct {
	kind  rowKind
	cells []cell
}

// reportCol places a column on the PDF page: text starts at x; figures end at x.
type reportCol struct {
	label string
	x     int
	right bool
	chars int
}

type report struct {
	title string
	cols  []reportCol
	rows  []reportRow
}

func (r *report) add(kind rowKind, cells ...cell) {
	r.rows = append(r.rows, reportRow{kind: kind, cells: cells})
}

// period is what a report covers: the term's days, or everything up to today when the school has no terms.
type period struct {
	from, end time.Time
	term      *dbgen.BooksTermRow
}

func (p period) day(t time.Time) pgtype.Date { return pgtype.Date{Time: t, Valid: true} }

// ledgerBooks is what the reports read: the accounts at the period's start and end, its postings and its budget.
type ledgerBooks struct {
	accounts []dbgen.ChartAccountsRow
	byID     map[int64]dbgen.ChartAccountsRow
	opening  map[int64]int64
	closing  map[int64]int64
	lines    []dbgen.LedgerLinesRow
	budget   budgetOut
	bf       flows
}

func (h *Handler) loadLedgerBooks(ctx context.Context, school int64, p period) (ledgerBooks, error) {
	var b ledgerBooks
	var err error
	if b.accounts, err = h.q.ChartAccounts(ctx, dbgen.ChartAccountsParams{SchoolID: school, AsOf: p.day(p.end)}); err != nil {
		return b, fmt.Errorf("accounts: %w", err)
	}
	before, err := h.q.ChartAccounts(ctx, dbgen.ChartAccountsParams{SchoolID: school, AsOf: p.day(p.from.AddDate(0, 0, -1))})
	if err != nil {
		return b, fmt.Errorf("opening: %w", err)
	}
	slices.SortStableFunc(b.accounts, func(x, y dbgen.ChartAccountsRow) int { return compareCodes(x.Code, y.Code) })
	b.byID, b.opening, b.closing = map[int64]dbgen.ChartAccountsRow{}, map[int64]int64{}, map[int64]int64{}
	for _, a := range b.accounts {
		b.byID[a.ID] = a
		b.closing[a.ID] = balance(a.Kind, a.OpeningMinor, a.DebitMinor, a.CreditMinor)
	}
	for _, a := range before {
		b.opening[a.ID] = balance(a.Kind, a.OpeningMinor, a.DebitMinor, a.CreditMinor)
	}
	if b.lines, err = h.q.LedgerLines(ctx, dbgen.LedgerLinesParams{SchoolID: school, FromDay: p.day(p.from), ToDay: p.day(p.end)}); err != nil {
		return b, fmt.Errorf("lines: %w", err)
	}
	if p.term != nil {
		if b.budget, err = termBudget(ctx, h.q, school, p.term); err != nil {
			return b, err
		}
		bf, err := h.loadBroughtForward(ctx, school)
		if err != nil {
			return b, fmt.Errorf("brought forward: %w", err)
		}
		b.bf = flows{IncomeMinor: bf.byTerm[p.term.ID]["income"], ExpensesMinor: bf.byTerm[p.term.ID]["expenses"]}
	}
	return b, nil
}

func compareCodes(a, b string) int {
	if len(a) != len(b) {
		return len(a) - len(b)
	}
	switch {
	case a < b:
		return -1
	case a > b:
		return 1
	}
	return 0
}

// movement is each account's postings in the period on its normal side.
func (b ledgerBooks) movement() map[int64]int64 {
	out := map[int64]int64{}
	for _, l := range b.lines {
		a := b.byID[l.AccountID]
		out[l.AccountID] += balance(a.Kind, 0, l.DebitMinor, l.CreditMinor)
	}
	return out
}

var (
	threeCols = []reportCol{{label: "Code", x: 50, chars: 8}, {label: "Account", x: 100, chars: 60}, {label: "Amount (UGX)", x: 545, right: true}}
	reports   = map[string]func(ledgerBooks) report{
		"trial-balance": trialBalance, "income-expenditure": incomeExpenditure, "balance-sheet": balanceSheet,
		"general-ledger": generalLedger, "cash-flow": cashFlow, "budget-vs-actual": budgetVsActual,
	}
)

func trialBalance(b ledgerBooks) report {
	r := report{title: "Trial Balance", cols: []reportCol{{label: "Code", x: 50, chars: 8}, {label: "Account", x: 100, chars: 50},
		{label: "Debit (UGX)", x: 450, right: true}, {label: "Credit (UGX)", x: 545, right: true}}}
	var debit, credit int64
	for _, a := range b.accounts {
		bal := b.closing[a.ID]
		if bal == 0 {
			continue
		}
		dr := a.Kind == "asset" || a.Kind == "expense"
		if bal < 0 {
			dr, bal = !dr, -bal
		}
		if dr {
			debit += bal
			r.add(rowPlain, txt(a.Code), txt(a.Name), amt(bal), blank())
		} else {
			credit += bal
			r.add(rowPlain, txt(a.Code), txt(a.Name), blank(), amt(bal))
		}
	}
	r.add(rowTotal, txt("Total"), blank(), amt(debit), amt(credit))
	return r
}

func incomeExpenditure(b ledgerBooks) report {
	r := report{title: "Income & Expenditure", cols: threeCols}
	moved := b.movement()
	totals := map[string]int64{}
	for _, part := range []struct{ kind, heading, total string }{{"income", "Income", "Total income"}, {"expense", "Expenses", "Total expenses"}} {
		r.add(rowHeading, txt(part.heading), blank(), blank())
		for _, a := range b.accounts {
			if a.Kind == part.kind && moved[a.ID] != 0 {
				totals[part.kind] += moved[a.ID]
				r.add(rowPlain, txt(a.Code), txt(a.Name), amt(moved[a.ID]))
			}
		}
		bf := map[string]int64{"income": b.bf.IncomeMinor, "expense": b.bf.ExpensesMinor}[part.kind]
		if bf != 0 {
			totals[part.kind] += bf
			r.add(rowPlain, blank(), txt("Brought forward from before Maple kept the books"), amt(bf))
		}
		r.add(rowTotal, txt(part.total), blank(), amt(totals[part.kind]))
	}
	if surplus := totals["income"] - totals["expense"]; surplus >= 0 {
		r.add(rowTotal, txt("Surplus"), blank(), amt(surplus))
	} else {
		r.add(rowTotal, txt("Deficit"), blank(), amt(-surplus))
	}
	return r
}

func balanceSheet(b ledgerBooks) report {
	r := report{title: "Balance Sheet", cols: threeCols}
	totals := map[string]int64{}
	for _, a := range b.accounts {
		totals[a.Kind] += b.closing[a.ID]
	}
	surplus := totals["income"] - totals["expense"]
	section := func(kind, heading string) {
		r.add(rowHeading, txt(heading), blank(), blank())
		for _, a := range b.accounts {
			if a.Kind == kind && b.closing[a.ID] != 0 {
				r.add(rowPlain, txt(a.Code), txt(a.Name), amt(b.closing[a.ID]))
			}
		}
	}
	section("asset", "Assets")
	r.add(rowTotal, txt("Total assets"), blank(), amt(totals["asset"]))
	section("liability", "Liabilities")
	r.add(rowTotal, txt("Total liabilities"), blank(), amt(totals["liability"]))
	section("equity", "Equity")
	r.add(rowPlain, txt("Surplus to date"), blank(), amt(surplus))
	r.add(rowTotal, txt("Total equity"), blank(), amt(totals["equity"]+surplus))
	both := totals["liability"] + totals["equity"] + surplus
	r.add(rowTotal, txt("Total liabilities and equity"), blank(), amt(both))
	if diff := totals["asset"] - both; diff != 0 {
		r.add(rowPlain, txt("Difference to review (opening balances)"), blank(), amt(diff))
	}
	return r
}

func generalLedger(b ledgerBooks) report {
	r := report{title: "General Ledger", cols: []reportCol{{label: "Date", x: 50, chars: 10}, {label: "Reference", x: 112, chars: 10},
		{label: "Description", x: 172, chars: 30}, {label: "Debit (UGX)", x: 395, right: true}, {label: "Credit (UGX)", x: 470, right: true}, {label: "Balance (UGX)", x: 545, right: true}}}
	byAccount := map[int64][]dbgen.LedgerLinesRow{}
	for _, l := range b.lines {
		byAccount[l.AccountID] = append(byAccount[l.AccountID], l)
	}
	for _, a := range b.accounts {
		lines := byAccount[a.ID]
		if len(lines) == 0 {
			continue
		}
		run := b.opening[a.ID]
		r.add(rowHeading, txt(a.Code+" "+a.Name), blank(), blank(), blank(), blank(), blank())
		r.add(rowPlain, blank(), blank(), txt("Opening balance"), blank(), blank(), amt(run))
		for _, l := range lines {
			run += balance(a.Kind, 0, l.DebitMinor, l.CreditMinor)
			r.add(rowPlain, txt(l.Day.Time.Format(dateLayout)), txt(l.Reference), txt(l.Memo), amtOrBlank(l.DebitMinor), amtOrBlank(l.CreditMinor), amt(run))
		}
		r.add(rowTotal, blank(), blank(), txt("Closing balance"), blank(), blank(), amt(run))
	}
	return r
}

var cashRoles = []string{"cash", "bank", "mobile", "card"}

// cashFlowLabels names where cash came from or went, by the kind of the journal's main other account.
var cashFlowLabels = []struct{ kind, label string }{
	{"income", "Received from fees and other income"}, {"expense", "Paid for expenses"},
	{"liability", "Borrowed, owed or repaid"}, {"asset", "Bought or sold assets"}, {"equity", "Capital put in or taken out"},
}

func cashFlow(b ledgerBooks) report {
	r := report{title: "Cash Flow Statement", cols: []reportCol{{label: "Item", x: 50, chars: 60}, {label: "Amount (UGX)", x: 545, right: true}}}
	isCash := func(id int64) bool { a := b.byID[id]; return a.IsBank || slices.Contains(cashRoles, a.Role) }
	var opening, closing int64
	for _, a := range b.accounts {
		if isCash(a.ID) {
			opening += b.opening[a.ID]
			closing += b.closing[a.ID]
		}
	}
	journals := map[int64][]dbgen.LedgerLinesRow{}
	order := []int64{}
	for _, l := range b.lines {
		if journals[l.JournalID] == nil {
			order = append(order, l.JournalID)
		}
		journals[l.JournalID] = append(journals[l.JournalID], l)
	}
	byKind := map[string]int64{}
	for _, id := range order {
		var cash, biggest int64
		kind := ""
		for _, l := range journals[id] {
			if isCash(l.AccountID) {
				cash += l.DebitMinor - l.CreditMinor
			} else if size := l.DebitMinor + l.CreditMinor; size > biggest {
				biggest, kind = size, b.byID[l.AccountID].Kind
			}
		}
		if cash != 0 && kind != "" {
			byKind[kind] += cash
		}
	}
	r.add(rowTotal, txt("Opening cash"), amt(opening))
	for _, c := range cashFlowLabels {
		if byKind[c.kind] != 0 {
			r.add(rowPlain, txt(c.label), amt(byKind[c.kind]))
		}
	}
	r.add(rowTotal, txt("Net change in cash"), amt(closing-opening))
	r.add(rowTotal, txt("Closing cash"), amt(closing))
	return r
}

func usedShare(actual, budget int64) cell {
	if budget <= 0 {
		return txt("—")
	}
	return txt(fmt.Sprintf("%d%%", (actual*100+budget/2)/budget))
}

func budgetVsActual(b ledgerBooks) report {
	r := report{title: "Budget vs Actual", cols: []reportCol{{label: "Code", x: 50, chars: 8}, {label: "Account", x: 95, chars: 28},
		{label: "Budget (UGX)", x: 330, right: true}, {label: "Actual (UGX)", x: 405, right: true}, {label: "Variance (UGX)", x: 480, right: true}, {label: "Used", x: 545, right: true}}}
	var budget, actual int64
	budgeted := map[string]bool{}
	for _, l := range b.budget.Lines {
		budgeted[l.Account] = true
		budget += l.AmountMinor
		actual += l.SpentMinor
		r.add(rowPlain, txt(l.Account), txt(l.AccountName), amt(l.AmountMinor), amt(l.SpentMinor), amt(l.AmountMinor-l.SpentMinor), usedShare(l.SpentMinor, l.AmountMinor))
	}
	moved := b.movement()
	for _, a := range b.accounts {
		if a.Kind == "expense" && !budgeted[a.Code] && moved[a.ID] != 0 {
			actual += moved[a.ID]
			r.add(rowPlain, txt(a.Code), txt(a.Name), amt(0), amt(moved[a.ID]), amt(-moved[a.ID]), usedShare(moved[a.ID], 0))
		}
	}
	r.add(rowTotal, txt("Total"), blank(), amt(budget), amt(actual), amt(budget-actual), usedShare(actual, budget))
	return r
}
