package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
)

// What the design's Payroll shows beyond its sample staff and monthly runs, stored so the page draws the same:
//   - the whole company's totals for the closed month (251 employees, UGX 381,280,000): what the stored staff and the
//     closed run don't count is brought forward (maple_brought_forward, page "payroll": period "all" for today's
//     totals, the closed month for its run), and the draft month brings forward what it adds to the cost;
//   - the trend's net pay and cost for the months before the closed run, and the closed month's cost a year before
//     (from the Payroll Cost card's change), brought forward by month;
//   - the payroll calendar (maple_payroll_calendar) and the year-end bonus run (a maple_payroll_runs row of kind
//     bonus), moved as the runs are, the bonus kept in December;
//   - a work email for each sample person (maple_staff.email), on the reserved .test domain, for their payslip.

const staffMailDomain = "staff.maple.test"

type bonusSample struct {
	Period     string
	Amount     int64
	PreparedBy string
}

type calendarSample struct {
	Label string
	RunOn string
}

type monthSample struct {
	Net  int64
	Cost int64
}

type payrollPlans struct {
	// The months, YYYY-MM, of the approved run and the draft, as the seed moves them.
	Closed, Draft string
	Bonus         bonusSample
	Calendar      []calendarSample
	// The closed month's whole-company figures, in the API's measures.
	Totals map[string]int64
	Months map[string]monthSample
	// The draft's cost and the closed month's cost a year before.
	DraftCost, LastYearCost int64
}

type exportedPayrollPlans struct {
	PayTotals struct {
		Employees    int64 `json:"employees"`
		Gross        int64 `json:"gross"`
		Paye         int64 `json:"paye"`
		NssfEmployee int64 `json:"nssfEmployee"`
		Wht          int64 `json:"wht"`
		Deductions   int64 `json:"deductions"`
		Net          int64 `json:"net"`
		NssfEmployer int64 `json:"nssfEmployer"`
		Benefits     int64 `json:"benefits"`
		Cost         int64 `json:"cost"`
	} `json:"payTotals"`
	PayStats []struct {
		Label string `json:"label"`
		Delta string `json:"delta"`
		Down  bool   `json:"down"`
	} `json:"payStats"`
	PayTrend struct {
		Labels []string `json:"labels"`
		Net    []int64  `json:"net"`
		Total  []int64  `json:"total"`
	} `json:"payTrend"`
	Runs []struct {
		Period     string `json:"period"`
		Amount     int64  `json:"amount"`
		Status     string `json:"status"`
		PreparedBy string `json:"preparedBy"`
	} `json:"runs"`
	Calendar []struct {
		Label string `json:"label"`
		Run   string `json:"run"`
	} `json:"calendar"`
}

const (
	sampleMonth   = "Jan 2006"
	sampleRunDate = "Jan 2, 2006"
	periodMonth   = "2006-01"
)

func payrollPlansFromExport(pages pagesExport, now time.Time) (payrollPlans, error) {
	var center struct {
		PlatformFinance struct {
			Corporate exportedPayrollPlans `json:"corporate"`
		} `json:"platformFinance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return payrollPlans{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	c := center.PlatformFinance.Corporate
	closed, draft, err := sampleRunMonths(c)
	if err != nil {
		return payrollPlans{}, err
	}
	local := now.In(eat)
	shift := (local.Year()-draft.at.Year())*12 + int(local.Month()) - int(draft.at.Month())
	moved := func(t time.Time) time.Time { return t.AddDate(0, shift, 0) }
	t := c.PayTotals
	p := payrollPlans{
		Closed: moved(closed.at).Format(periodMonth), Draft: moved(draft.at).Format(periodMonth), DraftCost: draft.amount,
		Totals: map[string]int64{"staff": t.Employees, "gross": t.Gross, "paye": t.Paye, "nssf_employee": t.NssfEmployee, "wht": t.Wht,
			"deductions": t.Deductions, "net": t.Net, "nssf_employer": t.NssfEmployer, "benefits": t.Benefits, "cost": t.Cost},
		Months: map[string]monthSample{},
	}
	bonusYear := moved(draft.at).Year()
	for _, r := range c.Runs {
		if strings.Contains(r.Period, "Bonus") {
			p.Bonus = bonusSample{Period: fmt.Sprintf("%d-12-01", bonusYear), Amount: r.Amount, PreparedBy: r.PreparedBy}
		}
	}
	if err := p.addTrend(c, moved(closed.at)); err != nil {
		return payrollPlans{}, err
	}
	if p.LastYearCost, err = payrollLastYear(c, t.Cost); err != nil {
		return payrollPlans{}, err
	}
	for _, e := range c.Calendar {
		on, err := time.Parse(sampleRunDate, e.Run)
		if err != nil {
			return payrollPlans{}, fmt.Errorf("sample payroll date %q: %w", e.Run, err)
		}
		label := e.Label
		if strings.Contains(label, "Bonus") {
			on = time.Date(bonusYear, on.Month(), on.Day(), 0, 0, 0, 0, time.UTC)
		} else {
			on, label = moved(on), movedLabel(label, moved)
		}
		p.Calendar = append(p.Calendar, calendarSample{Label: label, RunOn: on.Format(time.DateOnly)})
	}
	return p, nil
}

type sampleRun struct {
	at     time.Time
	amount int64
}

// sampleRunMonths finds the latest approved or paid monthly run and the draft.
func sampleRunMonths(c exportedPayrollPlans) (closed, draft sampleRun, err error) {
	for _, r := range c.Runs {
		if strings.Contains(r.Period, "Bonus") {
			continue
		}
		at, err := time.Parse(sampleMonth, r.Period)
		if err != nil {
			return sampleRun{}, sampleRun{}, fmt.Errorf("sample run %q: %w", r.Period, err)
		}
		switch {
		case r.Status == "Draft" && at.After(draft.at):
			draft = sampleRun{at: at, amount: r.Amount}
		case (r.Status == "Approved" || r.Status == "Paid") && at.After(closed.at):
			closed = sampleRun{at: at, amount: r.Amount}
		}
	}
	if draft.at.IsZero() || closed.at.IsZero() {
		return sampleRun{}, sampleRun{}, fmt.Errorf("the sample needs an approved and a draft payroll run")
	}
	return closed, draft, nil
}

// addTrend reads the trend, in millions, whose last month is the closed run's.
func (p *payrollPlans) addTrend(c exportedPayrollPlans, closed time.Time) error {
	tr := c.PayTrend
	n := len(tr.Labels)
	if n == 0 || len(tr.Net) != n || len(tr.Total) != n {
		return fmt.Errorf("the sample payroll trend has %d months, %d net and %d totals", n, len(tr.Net), len(tr.Total))
	}
	for i := range n {
		month := closed.AddDate(0, i-(n-1), 0).Format(periodMonth)
		p.Months[month] = monthSample{Net: tr.Net[i] * million, Cost: tr.Total[i] * million}
	}
	return nil
}

// payrollLastYear is the closed month's cost a year before, from the Payroll Cost card's change.
func payrollLastYear(c exportedPayrollPlans, cost int64) (int64, error) {
	for _, s := range c.PayStats {
		if strings.HasPrefix(s.Label, "Payroll Cost") {
			return lastYearsSpending(cost, s.Delta, s.Down)
		}
	}
	return 0, fmt.Errorf("the sample has no Payroll Cost card")
}

// movedLabel moves a label that starts with its month ("Nov 2026 Payroll") with the runs.
func movedLabel(label string, moved func(time.Time) time.Time) string {
	words := strings.SplitN(label, " ", 3)
	if len(words) < 2 {
		return label
	}
	at, err := time.Parse(sampleMonth, words[0]+" "+words[1])
	if err != nil {
		return label
	}
	return strings.Join(append([]string{moved(at).Format(sampleMonth)}, words[2:]...), " ")
}

// payrollForward is what each period brings forward: the sample's figures less what the stored staff (staff) and the
// stored closed run (closed) already count, the draft's extra cost, and the earlier months' and last year's figures.
func payrollForward(p payrollPlans, staff, closed map[string]int64) map[string]map[string]int64 {
	out := map[string]map[string]int64{"all": {}, p.Closed: {}}
	for measure, v := range p.Totals {
		out["all"][measure] = v - staff[measure]
		out[p.Closed][measure] = v - closed[measure]
	}
	out[p.Draft] = map[string]int64{"cost": p.DraftCost - p.Totals["cost"]}
	for month, m := range p.Months {
		if month != p.Closed && month != p.Draft {
			out[month] = map[string]int64{"net": m.Net, "cost": m.Cost}
		}
	}
	lastYear, _ := time.Parse(periodMonth, p.Closed)
	ly := lastYear.AddDate(-1, 0, 0).Format(periodMonth)
	if out[ly] == nil {
		out[ly] = map[string]int64{}
	}
	out[ly]["cost"] = p.LastYearCost
	return out
}

func payrollMeasures(t books.Totals) map[string]int64 {
	return map[string]int64{"staff": int64(t.Staff), "gross": t.Gross, "paye": t.Paye, "nssf_employee": t.NssfEmployee, "wht": t.Wht,
		"deductions": t.Deductions, "net": t.Net, "nssf_employer": t.NssfEmployer, "benefits": t.Benefits, "cost": t.Cost}
}

// staffEmail is a sample person's work address: first.last on the reserved .test domain.
func staffEmail(name string) string {
	parts := strings.FieldsFunc(strings.ToLower(name), func(r rune) bool { return !unicode.IsLetter(r) })
	return strings.Join(parts, ".") + "@" + staffMailDomain
}

// seedPayrollPlans stores the bonus run, the calendar, the sample staff's emails and what the page brings forward,
// after seedPayroll has stored the staff and runs.
func seedPayrollPlans(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, now time.Time) error {
	p, err := payrollPlansFromExport(pages, now)
	if err != nil {
		return err
	}
	staff, err := payrollFromExport(pages, now)
	if err != nil {
		return err
	}
	current, closed, err := books.RecordedPayroll(ctx, pool)
	if err != nil {
		return fmt.Errorf("count the payroll: %w", err)
	}
	forward := payrollForward(p, payrollMeasures(current), payrollMeasures(closed))
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for _, s := range staff.staff {
			if _, err := tx.Exec(ctx, `UPDATE maple_staff SET email = $2 WHERE ref = $1`, s.Ref, staffEmail(s.Name)); err != nil {
				return fmt.Errorf("staff %s email: %w", s.Ref, err)
			}
		}
		if _, err := tx.Exec(ctx, `INSERT INTO maple_payroll_runs (period, kind, amount_ugx, prepared_by) VALUES ($1, 'bonus', $2, $3)
			ON CONFLICT (period, kind) DO UPDATE SET amount_ugx = EXCLUDED.amount_ugx, prepared_by = EXCLUDED.prepared_by, status = 'draft'`,
			p.Bonus.Period, p.Bonus.Amount, p.Bonus.PreparedBy); err != nil {
			return fmt.Errorf("the bonus run: %w", err)
		}
		// The sample's closed month has its statutory payments still due.
		if _, err := tx.Exec(ctx, `DELETE FROM maple_statutory_payments WHERE period = $1`, p.Closed+"-01"); err != nil {
			return fmt.Errorf("clear the sample month's statutory payments: %w", err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_payroll_calendar`); err != nil {
			return fmt.Errorf("clear the payroll calendar: %w", err)
		}
		for i, c := range p.Calendar {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_payroll_calendar (label, run_on, position) VALUES ($1, $2, $3)`, c.Label, c.RunOn, i+1); err != nil {
				return fmt.Errorf("payroll date %s: %w", c.Label, err)
			}
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = 'payroll'`); err != nil {
			return fmt.Errorf("clear what payroll brought forward: %w", err)
		}
		for period, measures := range forward {
			for measure, amount := range measures {
				if amount == 0 {
					continue
				}
				if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('payroll', $1, $2, $3)`,
					measure, period, amount); err != nil {
					return fmt.Errorf("bring forward %s %s: %w", measure, period, err)
				}
			}
		}
		return nil
	})
}
