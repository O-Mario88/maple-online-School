package main

// Kampala Hill's Accounting overview (school admin › Accounting): the page's own records on the school's one set of
// books. The term's balances are the ledger's; what the ledger can't hold is brought forward under page "accounting":
// this term's income and expenses beyond the ledger's, up to the design's tiles, over the term's months so far; last
// term's income and expenses, 12% and 5% below this term's as the design's tiles say,
// and the months before Maple kept the books in the shape of the design's trend, adding up to those terms. The design's
// five vendor bills go in with their days moved to the seed's (the approved one posted to Accounts Payable 2001), the
// Stanbic and Centenary statements hold the accounts' ledger lines, matched, with one deposit of UGX 300,000 the books
// don't have yet, and the term's budget is set so the term has used 92% of it.

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	accountingPage = "accounting"
	// The design's tiles: income 12%, expenses 5% and the surplus 28% up on last term, and 92% of the budget used.
	incomeChange, expensesChange, surplusChange = 12, 5, 28
	budgetUsed                                  = 0.92
	// How finely lastTermFlows searches for last term's figures (UGX).
	flowStep        = 10_000
	billLeadDays    = 14
	sampleDayLayout = "Jan 2, 2006"
	// The day the design's bills are written against: due in the days after it, one approved.
	overviewToday = "Oct 10, 2026"
	// The design's trend runs January to October; the months before last term's end come from it.
	broughtForwardMonths   = 9
	termOneFrom, termOneTo = 2, 4
	termTwoFrom, termTwoTo = 5, 8
)

// billAccounts charges each of the design's vendors to the chart's expense account for what they sell.
var billAccounts = map[string]string{
	"ABC Stationery": "5301", "UMEME": "5200", "Safe Water Ltd": "5201", "School Meals Co.": "5208", "ICT Solutions": "5105",
}

// statementAccounts are the design's two bank accounts, in the order its picker lists them.
var statementAccounts = []string{"1001", "1002"}

type sampleOverviewBill struct {
	ID     string `json:"id"`
	Vendor string `json:"vendor"`
	Amount int64  `json:"amount"`
	Due    string `json:"due"`
	Status string `json:"status"`
}

type sampleStat struct {
	Label string `json:"label"`
	Value string `json:"value"`
}

type sampleOverview struct {
	Stats []sampleStat `json:"stats"`
	Trend struct {
		Income   []float64 `json:"income"`
		Expenses []float64 `json:"expenses"`
	} `json:"trend"`
	Journal []struct {
		Date string `json:"date"`
	} `json:"journal"`
	Bills []sampleOverviewBill `json:"bills"`
	Bank  struct {
		Accounts     []string `json:"accounts"`
		Unreconciled int64    `json:"unreconciled"`
	} `json:"bank"`
}

type seedBill struct {
	number         int
	vendor, status string
	account        string
	amount         int64
	date, due      time.Time
}

// monthsBroughtForward spreads a term's figure over the year's first months in the design's shape: the months from
// termFrom to termTo add up to it exactly, and the others follow at the same scale.
func monthsBroughtForward(design []float64, upTo, termFrom, termTo int, termTotal int64) map[int]int64 {
	var inTerm float64
	for m := termFrom; m <= termTo; m++ {
		inTerm += design[m-1]
	}
	out := map[int]int64{}
	if inTerm == 0 {
		return out
	}
	scale := float64(termTotal) / inTerm
	var held int64
	for m := 1; m <= upTo && m <= len(design); m++ {
		out[m] = int64(math.Round(design[m-1] * scale))
		if m >= termFrom && m <= termTo {
			held += out[m]
		}
	}
	out[termTo] += termTotal - held
	return out
}

// termTiles reads this term's income and expenses from the design's tiles ("UGX 185,600,000").
func termTiles(stats []sampleStat) (income, expenses int64, err error) {
	for _, st := range stats {
		var into *int64
		switch st.Label {
		case "Total Income":
			into = &income
		case "Total Expenses":
			into = &expenses
		default:
			continue
		}
		n, err := strconv.ParseInt(strings.ReplaceAll(strings.TrimPrefix(st.Value, "UGX "), ",", ""), 10, 64)
		if err != nil {
			return 0, 0, fmt.Errorf("the tile %q: %w", st.Label, err)
		}
		*into = n
	}
	return income, expenses, nil
}

// beyondLedger is what of a figure the ledger doesn't hold: the part from before Maple kept the books.
func beyondLedger(figure, ledger int64) int64 { return max(0, figure-ledger) }

// spreadOver shares an amount between months in equal parts, the last taking what rounding leaves.
func spreadOver(amount int64, months []int) map[int]int64 {
	out := map[int]int64{}
	if len(months) == 0 {
		return out
	}
	each := amount / int64(len(months))
	for _, m := range months {
		out[m] = each
	}
	out[months[len(months)-1]] += amount - each*int64(len(months))
	return out
}

// budgetFor plans each account's spending so what it has spent is the share used of it.
func budgetFor(spent map[string]int64, used float64) map[string]int64 {
	out := map[string]int64{}
	for code, n := range spent {
		if n > 0 {
			out[code] = int64(math.Round(float64(n) / used))
		}
	}
	return out
}

func sampleBill(b sampleOverviewBill, sh shift) (seedBill, error) {
	n, err := strconv.Atoi(strings.TrimPrefix(b.ID, "B-"))
	if err != nil {
		return seedBill{}, fmt.Errorf("bill %q: %w", b.ID, err)
	}
	account, ok := billAccounts[b.Vendor]
	if !ok {
		return seedBill{}, fmt.Errorf("bill %s: no expense account for %q", b.ID, b.Vendor)
	}
	due, err := time.ParseInLocation(sampleDayLayout, b.Due, sh.zone)
	if err != nil {
		return seedBill{}, fmt.Errorf("bill %s's due date: %w", b.ID, err)
	}
	due = due.AddDate(0, 0, sh.days)
	return seedBill{number: n, vendor: b.Vendor, status: strings.ToLower(b.Status), account: account, amount: b.Amount,
		due: due, date: due.AddDate(0, 0, -billLeadDays)}, nil
}

func loadSampleOverview(pages pagesExport) (sampleOverview, error) {
	var admin struct {
		Accounting sampleOverview `json:"accounting"`
	}
	if err := json.Unmarshal(pages.Pages["schoolAdmin"], &admin); err != nil {
		return sampleOverview{}, fmt.Errorf("the accounting sample: %w", err)
	}
	if len(admin.Accounting.Journal) == 0 || len(admin.Accounting.Bills) == 0 {
		return sampleOverview{}, errors.New("the accounting sample has no journal or bills")
	}
	return admin.Accounting, nil
}

// seedAccountingOverview runs once the school's fees are posted and its earlier terms stored.
func (s *seeder) seedAccountingOverview() error {
	sample, err := loadSampleOverview(s.pages)
	if err != nil {
		return err
	}
	zone, err := time.LoadLocation("Africa/Kampala")
	if err != nil {
		return err
	}
	then, err := time.ParseInLocation(sampleDayLayout, overviewToday, zone)
	if err != nil {
		return fmt.Errorf("the accounting sample's today: %w", err)
	}
	sh, err := newShift(then.Format("2006-01-02"), time.Now())
	if err != nil {
		return err
	}
	school := s.schools[1]
	head, err := s.user(s.data.Accounts["institution"].FullName)
	if err != nil {
		return err
	}
	if err := s.seedBills(sample, school, head, sh); err != nil {
		return err
	}
	if err := s.seedStatements(sample, school, head, sh); err != nil {
		return err
	}
	return s.seedOverviewFigures(sample, school)
}

func (s *seeder) seedBills(sample sampleOverview, school, head int64, sh shift) error {
	for _, raw := range sample.Bills {
		b, err := sampleBill(raw, sh)
		if err != nil {
			return err
		}
		id, err := s.scalar(`INSERT INTO fin_bills (school_id, number, vendor, description, account_id, amount_minor, bill_date, due_on, status, created_by, created_at)
			VALUES ($1, $2, $3, $4, (SELECT id FROM fin_accounts WHERE school_id = $1 AND code = $5), $6, $7::date, $8, 'pending', $9, $7::date::timestamp AT TIME ZONE 'Africa/Kampala')
			RETURNING id`, school, b.number, b.vendor, "", b.account, b.amount, b.date, b.due, head)
		if err != nil {
			return fmt.Errorf("bill %d: %w", b.number, err)
		}
		switch b.status {
		case "draft":
			err = s.exec(`UPDATE fin_bills SET status = 'draft' WHERE id = $1`, id)
		case "approved":
			err = s.approveSampleBill(id, school, head, b)
		}
		if err != nil {
			return fmt.Errorf("bill %d: %w", b.number, err)
		}
	}
	return nil
}

// approveSampleBill posts the bill's expense against Accounts Payable the day after it came in.
func (s *seeder) approveSampleBill(id, school, head int64, b seedBill) error {
	at := b.date.AddDate(0, 0, 1).Add(10 * time.Hour)
	journal, err := s.scalar(`INSERT INTO fin_journals (school_id, kind, reference, memo, created_by, created_at)
		VALUES ($1, 'adjustment', $2, $3, $4, $5) RETURNING id`, school, fmt.Sprintf("B-%04d", b.number), "Bill from "+b.vendor, head, at)
	if err != nil {
		return err
	}
	if err := s.exec(`INSERT INTO fin_entries (journal_id, account_id, currency, debit_minor, credit_minor) VALUES
		($1, (SELECT id FROM fin_accounts WHERE school_id = $2 AND code = $3), 'UGX', $4, 0),
		($1, (SELECT id FROM fin_accounts WHERE school_id = $2 AND role = 'payable'), 'UGX', 0, $4)`, journal, school, b.account, b.amount); err != nil {
		return err
	}
	return s.exec(`UPDATE fin_bills SET status = 'approved', approved_by = $2, approved_at = $3, approve_journal_id = $4 WHERE id = $1`, id, head, at, journal)
}

// seedStatements gives each bank account a statement for this month and last, its ledger lines matched, with the
// design's unreconciled deposit on this month's Stanbic statement.
func (s *seeder) seedStatements(sample sampleOverview, school, head int64, sh shift) error {
	today := sh.today()
	thisMonth := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC)
	q := dbgen.New(s.pool)
	for i, code := range statementAccounts {
		if i >= len(sample.Bank.Accounts) {
			break
		}
		account, err := s.scalar(`SELECT id FROM fin_accounts WHERE school_id = $1 AND code = $2`, school, code)
		if err != nil {
			return fmt.Errorf("bank account %s: %w", code, err)
		}
		for _, month := range []time.Time{thisMonth, thisMonth.AddDate(0, -1, 0)} {
			deposit := int64(0)
			if i == 0 && month.Equal(thisMonth) {
				deposit = sample.Bank.Unreconciled
			}
			if err := s.seedStatement(q, school, head, account, month, sample.Bank.Accounts[i], deposit, today); err != nil {
				return fmt.Errorf("statement %s %s: %w", code, month.Format("2006-01"), err)
			}
		}
	}
	return nil
}

func (s *seeder) seedStatement(q *dbgen.Queries, school, head, account int64, month time.Time, label string, deposit int64, today time.Time) error {
	last := month.AddDate(0, 1, -1)
	entries, err := q.UnmatchedAccountEntries(s.ctx, dbgen.UnmatchedAccountEntriesParams{
		AccountID: account, FromDay: pgtype.Date{Time: month, Valid: true}, ToDay: pgtype.Date{Time: last, Valid: true},
	})
	if err != nil {
		return err
	}
	if len(entries) == 0 && deposit == 0 {
		return nil
	}
	book, err := q.AccountBalanceAt(s.ctx, dbgen.AccountBalanceAtParams{AccountID: account, Day: pgtype.Date{Time: last, Valid: true}})
	if err != nil {
		return err
	}
	closing := book.OpeningMinor + book.DebitMinor - book.CreditMinor + deposit
	statement, err := s.scalar(`INSERT INTO fin_bank_statements (school_id, account_id, month, label, closing_minor, created_by, reconciled_at)
		VALUES ($1, $2, $3, $4, $5, $6, now() - interval '1 day') RETURNING id`, school, account, month, label, closing, head)
	if err != nil {
		return err
	}
	for _, e := range entries {
		if err := s.exec(`INSERT INTO fin_bank_lines (statement_id, line_date, description, amount_minor, entry_id)
			VALUES ($1, $2, (SELECT j.memo FROM fin_entries en JOIN fin_journals j ON j.id = en.journal_id WHERE en.id = $3), $4, $3)`,
			statement, e.Day, e.ID, e.DebitMinor-e.CreditMinor); err != nil {
			return err
		}
	}
	if deposit == 0 {
		return nil
	}
	day := today.AddDate(0, 0, -1)
	if day.Before(month) {
		day = today
	}
	return s.exec(`INSERT INTO fin_bank_lines (statement_id, line_date, description, amount_minor) VALUES ($1, $2, 'Cash deposit', $3)`,
		statement, time.Date(day.Year(), day.Month(), day.Day(), 0, 0, 0, 0, time.UTC), deposit)
}

// seedOverviewFigures brings forward last term's income and expenses and the year's earlier months, and sets the
// term's budget from what each account has spent.
func (s *seeder) seedOverviewFigures(sample sampleOverview, school int64) error {
	q := dbgen.New(s.pool)
	now, err := q.BooksOpenTerm(s.ctx, school)
	if err != nil {
		return fmt.Errorf("the open term: %w", err)
	}
	last, err := q.BooksTermBefore(s.ctx, dbgen.BooksTermBeforeParams{SchoolID: school, Before: now.StartDate})
	if err != nil {
		return fmt.Errorf("last term: %w", err)
	}
	first, err := q.BooksTermBefore(s.ctx, dbgen.BooksTermBeforeParams{SchoolID: school, Before: last.StartDate})
	if err != nil {
		return fmt.Errorf("the term before last: %w", err)
	}
	term, err := q.BooksFlows(s.ctx, dbgen.BooksFlowsParams{SchoolID: school, FromDay: now.StartDate, ToDay: now.EndDate})
	if err != nil {
		return err
	}
	if term, err = s.bringThisTermForward(sample, school, now, term); err != nil {
		return err
	}
	lastIncome, lastExpenses := lastTermFlows(term.IncomeMinor, term.ExpensesMinor, incomeChange, expensesChange, surplusChange)
	year := last.EndDate.Time.Year()
	recorded, err := q.BooksMonthFlows(s.ctx, dbgen.BooksMonthFlowsParams{SchoolID: school, Year: int32(year)})
	if err != nil {
		return err
	}
	for _, part := range []struct {
		measure string
		design  []float64
		target  int64
		ledger  func(dbgen.BooksMonthFlowsRow) int64
	}{
		{"income", sample.Trend.Income, lastIncome, func(m dbgen.BooksMonthFlowsRow) int64 { return m.IncomeMinor }},
		{"expenses", sample.Trend.Expenses, lastExpenses, func(m dbgen.BooksMonthFlowsRow) int64 { return m.ExpensesMinor }},
	} {
		months := monthsBroughtForward(part.design, broughtForwardMonths, termTwoFrom, termTwoTo, part.target)
		terms := map[int64]int64{}
		for m, amount := range months {
			amount = max(0, amount-part.ledger(recorded[m-1]))
			if err := s.bringForwardOn(accountingPage, school, first.ID, fmt.Sprintf("%s:%04d-%02d", part.measure, year, m), amount); err != nil {
				return err
			}
			switch {
			case m >= termOneFrom && m <= termOneTo:
				terms[first.ID] += amount
			case m >= termTwoFrom && m <= termTwoTo:
				terms[last.ID] += amount
			}
		}
		for t, amount := range terms {
			if err := s.bringForwardOn(accountingPage, school, t, part.measure, amount); err != nil {
				return err
			}
		}
	}
	return s.seedTermBudget(school, now)
}

// bringThisTermForward stores what of this term's income and expenses, as the design's tiles give them, the ledger
// doesn't hold, spread over the term's months so far, and answers the term's figures with it.
func (s *seeder) bringThisTermForward(sample sampleOverview, school int64, now dbgen.BooksOpenTermRow, term dbgen.BooksFlowsRow) (dbgen.BooksFlowsRow, error) {
	income, expenses, err := termTiles(sample.Stats)
	if err != nil {
		return term, err
	}
	var months []time.Time
	today := time.Now().In(eat)
	for m := time.Date(now.StartDate.Time.Year(), now.StartDate.Time.Month(), 1, 0, 0, 0, 0, eat); !m.After(today); m = m.AddDate(0, 1, 0) {
		months = append(months, m)
	}
	keys := make([]int, len(months))
	for i := range months {
		keys[i] = i
	}
	for _, part := range []struct {
		measure        string
		figure, ledger int64
	}{{"income", income, term.IncomeMinor}, {"expenses", expenses, term.ExpensesMinor}} {
		extra := beyondLedger(part.figure, part.ledger)
		if err := s.bringForwardOn(accountingPage, school, now.ID, part.measure, extra); err != nil {
			return term, err
		}
		for i, amount := range spreadOver(extra, keys) {
			if err := s.bringForwardOn(accountingPage, school, now.ID, fmt.Sprintf("%s:%s", part.measure, months[i].Format("2006-01")), amount); err != nil {
				return term, err
			}
		}
	}
	term.IncomeMinor += beyondLedger(income, term.IncomeMinor)
	term.ExpensesMinor += beyondLedger(expenses, term.ExpensesMinor)
	return term, nil
}

func (s *seeder) bringForwardOn(page string, school, term int64, measure string, amount int64) error {
	return s.exec(`INSERT INTO school_brought_forward (school_id, page, measure, term_id, amount) VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (school_id, page, measure, term_id) DO UPDATE SET amount = EXCLUDED.amount`, school, page, measure, term, amount)
}

func (s *seeder) seedTermBudget(school int64, term dbgen.BooksOpenTermRow) error {
	rows, err := s.pool.Query(s.ctx, `SELECT a.code, sum(en.debit_minor - en.credit_minor)::bigint
		FROM fin_entries en JOIN fin_journals j ON j.id = en.journal_id JOIN fin_accounts a ON a.id = en.account_id
		WHERE j.school_id = $1 AND a.kind = 'expense'
		  AND j.created_at >= $2::date::timestamp AT TIME ZONE 'Africa/Kampala'
		  AND j.created_at < ($3::date + 1)::timestamp AT TIME ZONE 'Africa/Kampala'
		GROUP BY a.code`, school, term.StartDate, term.EndDate)
	if err != nil {
		return err
	}
	spent := map[string]int64{}
	for rows.Next() {
		var code string
		var n int64
		if err := rows.Scan(&code, &n); err != nil {
			rows.Close()
			return err
		}
		spent[code] = n
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	for code, amount := range budgetFor(spent, budgetUsed) {
		if err := s.exec(`INSERT INTO fin_budgets (school_id, term_id, account_id, amount_minor)
			VALUES ($1, $2, (SELECT id FROM fin_accounts WHERE school_id = $1 AND code = $3), $4)`, school, term.ID, code, amount); err != nil {
			return fmt.Errorf("budget %s: %w", code, err)
		}
	}
	return nil
}

// lastTermFlows is last term's income and expenses for this term's, such that the page's whole-percent changes in
// income, expenses and the surplus are the ones given: of the pairs that round to all three, in flowStep steps, the one
// nearest the income and expense changes alone. Where none does, it is the pair from those two changes alone.
func lastTermFlows(income, expenses int64, incomePct, expensesPct, surplusPct int) (int64, int64) {
	rounds := func(now, before int64, want int) bool {
		return before > 0 && int(math.Round(float64(now-before)/float64(before)*100)) == want
	}
	nominal := func(now int64, pct int) int64 { return int64(math.Round(float64(now) / (1 + float64(pct)/100))) }
	idealIncome, idealExpenses := nominal(income, incomePct), nominal(expenses, expensesPct)
	bestIncome, bestExpenses := idealIncome, idealExpenses
	found := false
	var bestOff int64
	span := max(idealIncome, idealExpenses) / 50
	for i := idealIncome - span; i <= idealIncome+span; i += flowStep {
		if !rounds(income, i, incomePct) {
			continue
		}
		for e := idealExpenses - span; e <= idealExpenses+span; e += flowStep {
			if !rounds(expenses, e, expensesPct) || !rounds(income-expenses, i-e, surplusPct) {
				continue
			}
			if off := abs64(i-idealIncome) + abs64(e-idealExpenses); !found || off < bestOff {
				bestIncome, bestExpenses, bestOff, found = i, e, off, true
			}
		}
	}
	return bestIncome, bestExpenses
}

func abs64(n int64) int64 {
	if n < 0 {
		return -n
	}
	return n
}
