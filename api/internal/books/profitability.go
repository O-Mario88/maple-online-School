// Maple Command › Finance › Unit Economics & Profitability (GET /api/v1/command/profitability/):
// combines live Corporate General Ledger totals with profitability segment allocation weights,
// direct delivery cost splits, subject-level revenue/direct ratios, monthly trend points and
// paying-learner/churn figures stored in PostgreSQL.
package books

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const profitabilityPath = "/api/v1/command/profitability/"

type ProfitLearnersDTO struct {
	Paying       int64   `json:"paying"`
	NewYtd       int64   `json:"new_ytd"`
	MonthlyChurn float64 `json:"monthly_churn"`
	Months       int64   `json:"months"`
}

type ProfitSegmentDTO struct {
	Name     string  `json:"name"`
	Revenue  float64 `json:"revenue"`
	Direct   float64 `json:"direct"`
	Learners float64 `json:"learners"`
}

type ProfitCostPartDTO struct {
	Name   string `json:"name"`
	Amount int64  `json:"amount"`
	Icon   string `json:"icon"`
}

type ProfitCostGroupDTO struct {
	Account string              `json:"account"`
	Parts   []ProfitCostPartDTO `json:"parts"`
}

type ProfitCourseDTO struct {
	Name        string  `json:"name"`
	Learners    int     `json:"learners"`
	Revenue     int64   `json:"revenue"`
	DirectRatio float64 `json:"direct_ratio"`
}

type ProfitTrendDTO struct {
	Labels  []string  `json:"labels"`
	Revenue []float64 `json:"revenue"`
	Direct  []float64 `json:"direct"`
}

type ProfitSummaryDTO struct {
	Revenue         int64 `json:"revenue"`
	Direct          int64 `json:"direct"`
	Acquisition     int64 `json:"acquisition"`
	Overhead        int64 `json:"overhead"`
	GrossProfit     int64 `json:"gross_profit"`
	Contribution    int64 `json:"contribution"`
	OperatingProfit int64 `json:"operating_profit"`
	SplitTiesLedger bool  `json:"split_ties_to_ledger"`
}

type ProfitabilityPage struct {
	Ledger      LedgerPage                    `json:"ledger"`
	Learners    ProfitLearnersDTO             `json:"learners"`
	Dimensions  map[string][]ProfitSegmentDTO `json:"dimensions"`
	CostSplit   []ProfitCostGroupDTO          `json:"cost_split"`
	Courses     []ProfitCourseDTO             `json:"courses"`
	ProfitTrend ProfitTrendDTO                `json:"profit_trend"`
	Periods     []string                      `json:"periods"`
	Summary     ProfitSummaryDTO              `json:"summary"`
}

func (h *Handler) loadProfitability(ctx context.Context) (ProfitabilityPage, error) {
	ledger, err := h.loadLedger(ctx)
	if err != nil {
		return ProfitabilityPage{}, err
	}
	page := ProfitabilityPage{
		Ledger: ledger,
		Dimensions: map[string][]ProfitSegmentDTO{
			"By Region":            {},
			"By Curriculum":        {},
			"By Subscription Plan": {},
			"By Channel":           {},
		},
		CostSplit: []ProfitCostGroupDTO{},
		Courses:   []ProfitCourseDTO{},
		ProfitTrend: ProfitTrendDTO{
			Labels:  []string{},
			Revenue: []float64{},
			Direct:  []float64{},
		},
		Periods: []string{"Jan 1 – Oct 31, 2026 (YTD)"},
	}

	// 1. Learner unit-economics parameters from maple_brought_forward (page = 'profitability')
	bfRows, err := h.pool.Query(ctx, `
		SELECT measure, amount FROM maple_brought_forward
		WHERE page = 'profitability' AND period = 'all'`)
	if err != nil {
		return page, fmt.Errorf("load profitability brought forward: %w", err)
	}
	defer bfRows.Close()
	for bfRows.Next() {
		var measure string
		var amt int64
		if err := bfRows.Scan(&measure, &amt); err != nil {
			return page, fmt.Errorf("scan profitability brought forward: %w", err)
		}
		switch measure {
		case "learners_paying":
			page.Learners.Paying = amt
		case "learners_new_ytd":
			page.Learners.NewYtd = amt
		case "monthly_churn_ppm":
			page.Learners.MonthlyChurn = float64(amt) / 1_000_000.0
		case "ytd_months":
			page.Learners.Months = amt
		}
	}
	if err := bfRows.Err(); err != nil {
		return page, err
	}

	// 2. Dimension segment weights
	dimRows, err := h.pool.Query(ctx, `
		SELECT dimension, name, revenue_weight, direct_weight, learners_weight
		FROM maple_profitability_dimensions
		ORDER BY dimension ASC, sort_order ASC, id ASC`)
	if err != nil {
		return page, fmt.Errorf("load profitability dimensions: %w", err)
	}
	defer dimRows.Close()
	for dimRows.Next() {
		var dim string
		var seg ProfitSegmentDTO
		if err := dimRows.Scan(&dim, &seg.Name, &seg.Revenue, &seg.Direct, &seg.Learners); err != nil {
			return page, fmt.Errorf("scan profitability dimension: %w", err)
		}
		page.Dimensions[dim] = append(page.Dimensions[dim], seg)
	}
	if err := dimRows.Err(); err != nil {
		return page, err
	}

	// 3. Direct delivery cost splits grouped by account code in sort_order
	csRows, err := h.pool.Query(ctx, `
		SELECT account_code, name, amount, icon
		FROM maple_profitability_cost_splits
		ORDER BY sort_order ASC, id ASC`)
	if err != nil {
		return page, fmt.Errorf("load profitability cost splits: %w", err)
	}
	defer csRows.Close()
	groupIdx := map[string]int{}
	for csRows.Next() {
		var acct string
		var part ProfitCostPartDTO
		if err := csRows.Scan(&acct, &part.Name, &part.Amount, &part.Icon); err != nil {
			return page, fmt.Errorf("scan profitability cost split: %w", err)
		}
		idx, ok := groupIdx[acct]
		if !ok {
			idx = len(page.CostSplit)
			groupIdx[acct] = idx
			page.CostSplit = append(page.CostSplit, ProfitCostGroupDTO{Account: acct, Parts: []ProfitCostPartDTO{}})
		}
		page.CostSplit[idx].Parts = append(page.CostSplit[idx].Parts, part)
	}
	if err := csRows.Err(); err != nil {
		return page, err
	}

	// 4. Subject / course profitability rows
	cRows, err := h.pool.Query(ctx, `
		SELECT name, learners, revenue, direct_ratio
		FROM maple_profitability_courses
		ORDER BY sort_order ASC, id ASC`)
	if err != nil {
		return page, fmt.Errorf("load profitability courses: %w", err)
	}
	defer cRows.Close()
	for cRows.Next() {
		var c ProfitCourseDTO
		if err := cRows.Scan(&c.Name, &c.Learners, &c.Revenue, &c.DirectRatio); err != nil {
			return page, fmt.Errorf("scan profitability course: %w", err)
		}
		page.Courses = append(page.Courses, c)
	}
	if err := cRows.Err(); err != nil {
		return page, err
	}

	// 5. Monthly revenue & direct cost trend points
	tRows, err := h.pool.Query(ctx, `
		SELECT label, revenue_millions, direct_millions
		FROM maple_profitability_trend
		ORDER BY month_order ASC`)
	if err != nil {
		return page, fmt.Errorf("load profitability trend: %w", err)
	}
	defer tRows.Close()
	for tRows.Next() {
		var lbl string
		var rev, dir float64
		if err := tRows.Scan(&lbl, &rev, &dir); err != nil {
			return page, fmt.Errorf("scan profitability trend: %w", err)
		}
		page.ProfitTrend.Labels = append(page.ProfitTrend.Labels, lbl)
		page.ProfitTrend.Revenue = append(page.ProfitTrend.Revenue, rev)
		page.ProfitTrend.Direct = append(page.ProfitTrend.Direct, dir)
	}
	if err := tRows.Err(); err != nil {
		return page, err
	}

	// 6. Compute authoritative summary directly from live General Ledger balances
	bal := glAccountBalances(ledger.Accounts, ledger.Entries)
	var revenue, costOfSales, operatingExpenses int64
	for _, a := range ledger.Accounts {
		switch {
		case a.Type == "Income" && a.Sub != "Other Income":
			revenue += bal[a.Code]
		case a.Type == "Expense" && a.Sub == "Cost of Sales":
			costOfSales += bal[a.Code]
		case a.Type == "Expense" && a.Sub != "Cost of Sales":
			operatingExpenses += bal[a.Code]
		}
	}
	direct := costOfSales + bal["6200"] + bal["6210"]
	acquisition := bal["6300"]
	overhead := operatingExpenses - bal["6200"] - bal["6210"] - acquisition
	gross := revenue - direct
	contribution := gross - acquisition
	operating := contribution - overhead
	splitOk := len(page.CostSplit) > 0
	for _, g := range page.CostSplit {
		var sum int64
		for _, p := range g.Parts {
			sum += p.Amount
		}
		if sum != bal[g.Account] {
			splitOk = false
			break
		}
	}
	page.Summary = ProfitSummaryDTO{
		Revenue:         revenue,
		Direct:          direct,
		Acquisition:     acquisition,
		Overhead:        overhead,
		GrossProfit:     gross,
		Contribution:    contribution,
		OperatingProfit: operating,
		SplitTiesLedger: splitOk,
	}

	return page, nil
}

func (h *Handler) profitability(w http.ResponseWriter, r *http.Request) {
	page, err := h.loadProfitability(r.Context())
	if err != nil {
		slog.Error("load profitability failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not load profitability data.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}
