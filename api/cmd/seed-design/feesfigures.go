package main

// Fees & Finance's figures (school admin › Fees & Finance) for Kampala Hill School's open term. The design shows a
// term of 1,248 learners and UGX 185.6 million collected; the school's records hold a handful of invoices. As Edwin
// chose (9 Dec 2026), the design's figures are the open term's (Term 3) totals: Maple counts its records the way the
// page does and stores only the remainder as brought forward, so the page adds up to the design's figures. The
// design's six-month collection trend becomes the six months the page charts for the term.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	feesPage       = "fees"
	trendMonthsLen = 6
	whole          = 100
)

type feesExport struct {
	Fees struct {
		Stats []struct {
			Value    string  `json:"value"`
			Progress float64 `json:"progress"`
		} `json:"stats"`
		Trend struct {
			Collected   []float64 `json:"collected"`
			Outstanding []float64 `json:"outstanding"`
		} `json:"trend"`
		Status struct {
			Full    int64 `json:"full"`
			Partial int64 `json:"partial"`
			Arrears int64 `json:"arrears"`
		} `json:"status"`
	} `json:"fees"`
}

var notDigit = regexp.MustCompile(`\D`)

func figure(value string) (int64, error) {
	return strconv.ParseInt(notDigit.ReplaceAllString(value, ""), 10, 64)
}

// feesTargets are the design's figures by measure. The trend's values are millions of shillings, one per month the
// page charts (months, by short name).
func feesTargets(x feesExport, months []string) (map[string]int64, error) {
	f := x.Fees
	if len(f.Stats) < 4 || f.Stats[0].Progress <= 0 {
		return nil, errors.New("the fees sample has no collected, outstanding and student figures")
	}
	if len(f.Trend.Collected) != len(months) || len(f.Trend.Outstanding) != len(months) {
		return nil, fmt.Errorf("the design charts %d months; the page charts %d", len(f.Trend.Collected), len(months))
	}
	want := map[string]int64{"status:full": f.Status.Full, "status:partial": f.Status.Partial, "status:arrears": f.Status.Arrears}
	for i, measure := range map[int]string{0: "collected", 1: "outstanding", 3: "students"} {
		n, err := figure(f.Stats[i].Value)
		if err != nil {
			return nil, fmt.Errorf("the design's %s: %w", measure, err)
		}
		want[measure] = n
	}
	// The design shows collections as a share of the term's target: what the term billed.
	want["billed"] = int64(math.Round(float64(want["collected"]) / f.Stats[0].Progress))
	for i, m := range months {
		want["trend:collected:"+m] = int64(math.Round(f.Trend.Collected[i] * 1e6))
		want["trend:outstanding:"+m] = int64(math.Round(f.Trend.Outstanding[i] * 1e6))
	}
	return want, nil
}

type trendMonth struct{ key, name string }

// trendMonths are the six months the page charts for a term: up to its last month, or this month while it runs.
func trendMonths(termEnd, now time.Time) []trendMonth {
	last := termEnd
	if now.Before(last) {
		last = now
	}
	out := make([]trendMonth, trendMonthsLen)
	for i := range out {
		first := time.Date(last.Year(), last.Month()-time.Month(trendMonthsLen-1-i), 1, 0, 0, 0, 0, time.UTC)
		out[i] = trendMonth{key: first.Format("2006-01"), name: strings.ToLower(first.Format("Jan"))}
	}
	return out
}

type installmentStep struct {
	due     string
	percent int64
}

// lateUnderPlan: a share of the invoice fell due before today unpaid, as the page counts arrears.
func lateUnderPlan(total, settled int64, plan []installmentStep, today string) bool {
	var share int64
	for _, s := range plan {
		share += s.percent
		if s.due >= today {
			return false
		}
		if total*share > whole*settled {
			return true
		}
	}
	return false
}

type termInvoice struct {
	student               int64
	total, paid, credited int64
	due, created          string
}

type termPayment struct {
	amount int64
	month  string
}

// The term's invoices, payments and plan, as the page reads them (dates on Kampala's clock).
const (
	termInvoicesSQL = `
		SELECT i.student_id, i.total_minor, COALESCE(i.due_date::text, ''), (i.created_at AT TIME ZONE 'Africa/Kampala')::date::text,
		       COALESCE((SELECT sum(p.amount_minor) FROM fin_payments p WHERE p.invoice_id = i.id AND p.status = 'successful'), 0)::bigint,
		       (COALESCE((SELECT sum(a.amount_minor) FROM fin_bursary_awards a WHERE a.invoice_id = i.id AND a.reversed_at IS NULL), 0)
		        + COALESCE((SELECT sum(d.amount_minor) FROM fin_fee_adjustments d WHERE d.invoice_id = i.id AND d.reversed_at IS NULL), 0))::bigint
		FROM fin_invoices i WHERE i.school_id = $1 AND i.term_id = $2 AND i.status <> 'void' AND i.voided_at IS NULL`
	termPaymentsSQL = `
		SELECT p.amount_minor, to_char(COALESCE(p.completed_at, p.created_at) AT TIME ZONE 'Africa/Kampala', 'YYYY-MM')
		FROM fin_payments p JOIN fin_invoices i ON i.id = p.invoice_id
		WHERE p.status = 'successful' AND i.school_id = $1 AND i.term_id = $2 AND i.status <> 'void' AND i.voided_at IS NULL`
	termPlanSQL = `SELECT due_date::text, percent FROM fin_installments WHERE school_id = $1 AND term_id = $2 ORDER BY position`
)

func termRows[T any](ctx context.Context, tx pgx.Tx, sql string, school, term int64, scan func(pgx.CollectableRow) (T, error)) ([]T, error) {
	rows, err := tx.Query(ctx, sql, school, term)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scan)
}

// feesRecords counts the term's records as the page does: what was billed, collected and is outstanding, the learners
// billed and how they stand, and each charted month's collections and what was owed at its end.
func feesRecords(ctx context.Context, tx pgx.Tx, school, term int64, today string, months []trendMonth) (map[string]int64, error) {
	invoices, err := termRows(ctx, tx, termInvoicesSQL, school, term, func(r pgx.CollectableRow) (termInvoice, error) {
		var inv termInvoice
		err := r.Scan(&inv.student, &inv.total, &inv.due, &inv.created, &inv.paid, &inv.credited)
		return inv, err
	})
	if err != nil {
		return nil, fmt.Errorf("the term's invoices: %w", err)
	}
	plan, err := termRows(ctx, tx, termPlanSQL, school, term, func(r pgx.CollectableRow) (installmentStep, error) {
		var s installmentStep
		err := r.Scan(&s.due, &s.percent)
		return s, err
	})
	if err != nil {
		return nil, fmt.Errorf("the term's plan: %w", err)
	}
	payments, err := termRows(ctx, tx, termPaymentsSQL, school, term, func(r pgx.CollectableRow) (termPayment, error) {
		var p termPayment
		err := r.Scan(&p.amount, &p.month)
		return p, err
	})
	if err != nil {
		return nil, fmt.Errorf("the term's payments: %w", err)
	}
	got := invoiceFigures(invoices, plan, today)
	for k, v := range monthFigures(invoices, payments, months) {
		got[k] = v
	}
	return got, nil
}

// invoiceFigures: the term's totals, its learners and how they stand (paid in full, owing, or behind the plan).
func invoiceFigures(invoices []termInvoice, plan []installmentStep, today string) map[string]int64 {
	got := map[string]int64{}
	students, owing, late := map[int64]bool{}, map[int64]bool{}, map[int64]bool{}
	for _, inv := range invoices {
		balance := inv.total - inv.paid - inv.credited
		got["billed"] += inv.total
		got["collected"] += inv.paid
		got["outstanding"] += balance
		students[inv.student] = true
		if balance > 0 {
			owing[inv.student] = true
		}
		behind := lateUnderPlan(inv.total, inv.paid+inv.credited, plan, today)
		if len(plan) == 0 {
			behind = inv.due != "" && inv.due < today && balance > 0
		}
		if behind {
			late[inv.student] = true
		}
	}
	got["students"] = int64(len(students))
	got["status:arrears"] = int64(len(late))
	got["status:partial"] = int64(len(owing) - len(late))
	got["status:full"] = int64(len(students) - len(owing))
	return got
}

// monthFigures: each charted month's collections, and what was still owed at its end.
func monthFigures(invoices []termInvoice, payments []termPayment, months []trendMonth) map[string]int64 {
	got := map[string]int64{}
	for _, m := range months {
		var billedTo, paidTo int64
		for _, inv := range invoices {
			if inv.created[:7] <= m.key {
				billedTo += inv.total - inv.credited
			}
		}
		for _, p := range payments {
			if p.month <= m.key {
				paidTo += p.amount
			}
			if p.month == m.key {
				got["trend:collected:"+m.name] += p.amount
			}
		}
		got["trend:outstanding:"+m.name] = max(0, billedTo-paidTo)
	}
	return got
}

// openTerm is the school's active term and the months the page charts for it.
func openTerm(ctx context.Context, tx pgx.Tx, now time.Time) (school, term int64, months []trendMonth, err error) {
	var end time.Time
	if err := tx.QueryRow(ctx, `
		SELECT i.id, t.id, t.end_date FROM institutions_institution i
		JOIN scheduling_academicterm t ON t.institution_id = i.id AND t.is_active
		WHERE i.name = $1 ORDER BY i.id, t.start_date DESC LIMIT 1`, rosterSchool).Scan(&school, &term, &end); err != nil {
		return 0, 0, nil, fmt.Errorf("find %s's open term: %w", rosterSchool, err)
	}
	return school, term, trendMonths(end, now.In(seedZone)), nil
}

func seedFeesFigures(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, now time.Time) (int, error) {
	var x feesExport
	if err := json.Unmarshal(pages.Pages["schoolAdmin"], &x); err != nil {
		return 0, fmt.Errorf("fees: %w", err)
	}
	stored := 0
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		school, term, months, err := openTerm(ctx, tx, now)
		if err != nil {
			return err
		}
		names := make([]string, len(months))
		for i, m := range months {
			names[i] = m.name
		}
		want, err := feesTargets(x, names)
		if err != nil {
			return err
		}
		got, err := feesRecords(ctx, tx, school, term, now.In(seedZone).Format(time.DateOnly), months)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM school_brought_forward WHERE school_id = $1 AND page = $2`, school, feesPage); err != nil {
			return fmt.Errorf("clear the fees figures: %w", err)
		}
		for measure, n := range want {
			if _, err := tx.Exec(ctx, `INSERT INTO school_brought_forward (school_id, page, measure, term_id, amount) VALUES ($1, $2, $3, $4, $5)`,
				school, feesPage, measure, term, max(0, n-got[measure])); err != nil {
				return fmt.Errorf("store %s: %w", measure, err)
			}
			stored++
		}
		return nil
	})
	return stored, err
}
