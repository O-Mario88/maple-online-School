package books

import (
	"context"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The Invoices page's figures: how many invoices each tab holds, and each recent month's invoiced, paid, pending
// and overdue amounts (in UGX) and the institutions and learners billed. Each is counted from the invoices here,
// plus what the page brought forward from before them (maple_brought_forward, page "invoices"): the tabs under
// "tab:<key>" for period "all", the months under the measure's JSON name for period YYYY-MM.

const (
	invoicesPage = "invoices"
	// figureMonths is how many months the page gets: the three its range box offers and the one before them,
	// for the change against last month.
	figureMonths = 4
	allPeriods   = "all"
)

type InvoiceTabs struct {
	All         int64 `json:"all"`
	Institution int64 `json:"institution"`
	Student     int64 `json:"student"`
	Draft       int64 `json:"draft"`
	Overdue     int64 `json:"overdue"`
	Recurring   int64 `json:"recurring"`
}

type MonthFigures struct {
	Month        string `json:"month"`
	InvoicedUGX  int64  `json:"invoiced_ugx"`
	PaidUGX      int64  `json:"paid_ugx"`
	PendingUGX   int64  `json:"pending_ugx"`
	OverdueUGX   int64  `json:"overdue_ugx"`
	Institutions int64  `json:"institutions"`
	Learners     int64  `json:"learners"`
}

// forwardOf looks up what a page brought forward, by measure and period.
type forwardOf map[[2]string]int64

func forwardFrom(rows []dbgen.MapleBroughtForwardRow) forwardOf {
	out := forwardOf{}
	for _, r := range rows {
		out[[2]string{r.Measure, r.Period}] = r.Amount
	}
	return out
}

func (f forwardOf) get(measure, period string) int64 { return f[[2]string{measure, period}] }

func invoiceTabs(list []Invoice, rows []dbgen.MapleBroughtForwardRow) InvoiceTabs {
	f := forwardFrom(rows)
	t := InvoiceTabs{
		All: f.get("tab:all", allPeriods), Institution: f.get("tab:institution", allPeriods), Student: f.get("tab:student", allPeriods),
		Draft: f.get("tab:draft", allPeriods), Overdue: f.get("tab:overdue", allPeriods), Recurring: f.get("tab:recurring", allPeriods),
	}
	for _, i := range list {
		t.All++
		if i.Kind == institution {
			t.Institution++
		} else {
			t.Student++
		}
		if i.Status == "Draft" {
			t.Draft++
		}
		if i.Status == "Overdue" {
			t.Overdue++
		}
		if i.Recurring {
			t.Recurring++
		}
	}
	return t
}

// monthKeys are this month and the months before it, newest first, as YYYY-MM.
func monthKeys(today time.Time) []string {
	first := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC)
	out := make([]string, figureMonths)
	for n := range out {
		out[n] = first.AddDate(0, -n, 0).Format("2006-01")
	}
	return out
}

func invoiceMonths(list []Invoice, rows []dbgen.MapleBroughtForwardRow, today time.Time) []MonthFigures {
	f := forwardFrom(rows)
	keys := monthKeys(today)
	at := map[string]*MonthFigures{}
	out := make([]MonthFigures, len(keys))
	customers := map[string]map[string]bool{}
	for n, k := range keys {
		out[n] = MonthFigures{Month: k, InvoicedUGX: f.get("invoiced_ugx", k), PaidUGX: f.get("paid_ugx", k), PendingUGX: f.get("pending_ugx", k),
			OverdueUGX: f.get("overdue_ugx", k), Institutions: f.get("institutions", k), Learners: f.get("learners", k)}
		at[k] = &out[n]
		customers[k] = map[string]bool{}
	}
	for _, i := range list {
		for _, p := range i.Payments {
			if m := at[p.PaidOn[:7]]; m != nil {
				m.PaidUGX += toUGX(p.AmountMinor, i.Currency, i.UGXRate)
			}
		}
		m := at[i.IssuedOn[:7]]
		if i.Draft || m == nil {
			continue
		}
		m.InvoicedUGX += i.Totals.TotalUGX
		if i.Status == "Overdue" {
			m.OverdueUGX += i.Totals.BalanceUGX
		} else {
			m.PendingUGX += i.Totals.BalanceUGX
		}
		who := i.Kind + "|" + strings.ToLower(i.Customer)
		if customers[m.Month][who] {
			continue
		}
		customers[m.Month][who] = true
		if i.Kind == institution {
			m.Institutions++
		} else {
			m.Learners++
		}
	}
	return out
}

// RecordFigures are the Invoices page's tabs and months counted from the invoices alone, without what the page
// brought forward. The design seeder brings forward the rest of the sample's figures from them.
func RecordFigures(ctx context.Context, pool *pgxpool.Pool, today time.Time) (InvoiceTabs, []MonthFigures, error) {
	q := dbgen.New(pool)
	rows, err := q.MapleInvoices(ctx)
	if err != nil {
		return InvoiceTabs{}, nil, err
	}
	list, err := assemble(ctx, q, rows, today)
	if err != nil {
		return InvoiceTabs{}, nil, err
	}
	return invoiceTabs(list, nil), invoiceMonths(list, nil, today), nil
}
