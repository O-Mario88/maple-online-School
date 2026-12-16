// Maple Command › Finance › Financial Forecasting & Treasury Planning
// (GET /api/v1/command/forecast/, PUT .../custom-scenario/, PUT .../assumptions/, POST .../runs/):
// combines the live Corporate General Ledger balance sheet (for liquidity ratio) with the 12-month
// operating plan, editable treasury assumptions, custom what-if scenario and persisted forecast runs.
package books

import (
	"context"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const forecastPath = "/api/v1/command/forecast/"

type ForecastLineDTO struct {
	Name   string  `json:"name"`
	Kind   string  `json:"kind"`
	Values []int64 `json:"values"`
}

type ForecastLastYearDTO struct {
	Revenue  int64 `json:"revenue"`
	Expenses int64 `json:"expenses"`
}

type ForecastTreasuryDTO struct {
	Opening          int64               `json:"opening"`
	OpeningLabel     string              `json:"opening_label"`
	CollectedInMonth float64             `json:"collected_in_month"`
	LastRevenue      int64               `json:"last_revenue"`
	Capex            []int64             `json:"capex"`
	Financing        []int64             `json:"financing"`
	RunwayTarget     int                 `json:"runway_target"`
	ReserveMonths    int                 `json:"reserve_months"`
	LiquidityTarget  float64             `json:"liquidity_target"`
	LastYear         ForecastLastYearDTO `json:"last_year"`
}

type ForecastCustomScenarioDTO struct {
	Name    string  `json:"name"`
	Note    string  `json:"note"`
	Revenue float64 `json:"revenue"`
	Fixed   float64 `json:"fixed"`
}

type ForecastRunDTO struct {
	ID               string  `json:"id"`
	ScenarioKey      string  `json:"scenario_key"`
	ScenarioName     string  `json:"scenario_name"`
	RevenueFactor    float64 `json:"revenue_factor"`
	FixedFactor      float64 `json:"fixed_factor"`
	CollectedInMonth float64 `json:"collected_in_month"`
	Revenue          int64   `json:"revenue"`
	Expenses         int64   `json:"expenses"`
	Surplus          int64   `json:"surplus"`
	ClosingCash      int64   `json:"closing_cash"`
	RunwayMonths     float64 `json:"runway_months"`
	By               string  `json:"by"`
	At               string  `json:"at"`
}

type ForecastPage struct {
	Ledger         LedgerPage                `json:"ledger"`
	Months         []string                  `json:"months"`
	Plan           []ForecastLineDTO         `json:"plan"`
	Treasury       ForecastTreasuryDTO       `json:"treasury"`
	CustomScenario ForecastCustomScenarioDTO `json:"custom_scenario"`
	LastRun        *ForecastRunDTO           `json:"last_run,omitempty"`
	Runs           []ForecastRunDTO          `json:"runs"`
	Periods        []string                  `json:"periods"`
}

func (h *Handler) loadForecast(ctx context.Context) (ForecastPage, error) {
	ledger, err := h.loadLedger(ctx)
	if err != nil {
		return ForecastPage{}, err
	}
	page := ForecastPage{
		Ledger: ledger,
		Months: []string{},
		Plan:   []ForecastLineDTO{},
		Treasury: ForecastTreasuryDTO{
			OpeningLabel:     "Opening Cash (Nov 1, 2026)",
			CollectedInMonth: 0.8,
			Capex:            []int64{},
			Financing:        []int64{},
			RunwayTarget:     12,
			ReserveMonths:    3,
			LiquidityTarget:  1.5,
		},
		CustomScenario: ForecastCustomScenarioDTO{
			Name:    "Custom",
			Note:    "+10% rev, −5% fixed",
			Revenue: 1.1,
			Fixed:   0.95,
		},
		Runs:    []ForecastRunDTO{},
		Periods: []string{"Nov 2026 – Oct 2027"},
	}

	// 1. Months, capex and financing outflows
	mRows, err := h.pool.Query(ctx, `
		SELECT month_order, label, capex, financing
		FROM maple_forecast_months
		ORDER BY month_order ASC`)
	if err != nil {
		return page, fmt.Errorf("load forecast months: %w", err)
	}
	defer mRows.Close()
	monthIndex := map[int]int{}
	for mRows.Next() {
		var order int
		var lbl string
		var capex, fin int64
		if err := mRows.Scan(&order, &lbl, &capex, &fin); err != nil {
			return page, fmt.Errorf("scan forecast month: %w", err)
		}
		monthIndex[order] = len(page.Months)
		page.Months = append(page.Months, lbl)
		page.Treasury.Capex = append(page.Treasury.Capex, capex)
		page.Treasury.Financing = append(page.Treasury.Financing, fin)
	}
	if err := mRows.Err(); err != nil {
		return page, err
	}

	// 2. Plan lines and monthly amounts
	lRows, err := h.pool.Query(ctx, `
		SELECT id, name, kind FROM maple_forecast_lines
		ORDER BY sort_order ASC, id ASC`)
	if err != nil {
		return page, fmt.Errorf("load forecast lines: %w", err)
	}
	defer lRows.Close()
	lineIdx := map[int64]int{}
	for lRows.Next() {
		var id int64
		var name, kind string
		if err := lRows.Scan(&id, &name, &kind); err != nil {
			return page, fmt.Errorf("scan forecast line: %w", err)
		}
		lineIdx[id] = len(page.Plan)
		page.Plan = append(page.Plan, ForecastLineDTO{
			Name:   name,
			Kind:   kind,
			Values: make([]int64, len(page.Months)),
		})
	}
	if err := lRows.Err(); err != nil {
		return page, err
	}

	if len(page.Plan) > 0 && len(page.Months) > 0 {
		vRows, err := h.pool.Query(ctx, `
			SELECT line_id, month_order, amount
			FROM maple_forecast_line_values`)
		if err != nil {
			return page, fmt.Errorf("load forecast line values: %w", err)
		}
		defer vRows.Close()
		for vRows.Next() {
			var lineID int64
			var order int
			var amt int64
			if err := vRows.Scan(&lineID, &order, &amt); err != nil {
				return page, fmt.Errorf("scan forecast line value: %w", err)
			}
			li, okL := lineIdx[lineID]
			mi, okM := monthIndex[order]
			if okL && okM {
				page.Plan[li].Values[mi] = amt
			}
		}
		if err := vRows.Err(); err != nil {
			return page, err
		}
	}

	// 3. Treasury & custom scenario settings
	var opening, lastRev, lyRev, lyExp int64
	var openingLbl, customNote string
	var collected, liqTarget, revFactor, fixedFactor float64
	var runwayTarget, reserveMonths int
	err = h.pool.QueryRow(ctx, `
		SELECT opening_cash, opening_label, collected_in_month, last_revenue,
			runway_target, reserve_months, liquidity_target,
			last_year_revenue, last_year_expenses,
			custom_rev_factor, custom_fixed_factor, custom_note
		FROM maple_forecast_settings WHERE id = 1`).
		Scan(&opening, &openingLbl, &collected, &lastRev,
			&runwayTarget, &reserveMonths, &liqTarget,
			&lyRev, &lyExp,
			&revFactor, &fixedFactor, &customNote)
	if err != nil && err != pgx.ErrNoRows {
		return page, fmt.Errorf("load forecast settings: %w", err)
	}
	if err == nil {
		page.Treasury.Opening = opening
		page.Treasury.OpeningLabel = openingLbl
		page.Treasury.CollectedInMonth = collected
		page.Treasury.LastRevenue = lastRev
		page.Treasury.RunwayTarget = runwayTarget
		page.Treasury.ReserveMonths = reserveMonths
		page.Treasury.LiquidityTarget = liqTarget
		page.Treasury.LastYear = ForecastLastYearDTO{Revenue: lyRev, Expenses: lyExp}
		page.CustomScenario = ForecastCustomScenarioDTO{
			Name:    "Custom",
			Note:    customNote,
			Revenue: revFactor,
			Fixed:   fixedFactor,
		}
	}

	// 4. Persisted forecast runs
	rRows, err := h.pool.Query(ctx, `
		SELECT run_no, scenario_key, scenario_name, revenue_factor, fixed_factor,
			collected_in_month, revenue, expenses, surplus, closing_cash, runway_months,
			run_by, run_at
		FROM maple_forecast_runs
		ORDER BY run_at DESC, id DESC
		LIMIT 25`)
	if err != nil {
		return page, fmt.Errorf("load forecast runs: %w", err)
	}
	defer rRows.Close()
	for rRows.Next() {
		var run ForecastRunDTO
		var at time.Time
		if err := rRows.Scan(&run.ID, &run.ScenarioKey, &run.ScenarioName, &run.RevenueFactor, &run.FixedFactor,
			&run.CollectedInMonth, &run.Revenue, &run.Expenses, &run.Surplus, &run.ClosingCash, &run.RunwayMonths,
			&run.By, &at); err != nil {
			return page, fmt.Errorf("scan forecast run: %w", err)
		}
		run.At = at.In(eat).Format("Jan 2, 2006 15:04")
		page.Runs = append(page.Runs, run)
	}
	if err := rRows.Err(); err != nil {
		return page, err
	}
	if len(page.Runs) > 0 {
		first := page.Runs[0]
		page.LastRun = &first
	}
	if len(page.Months) >= 2 {
		page.Periods = []string{fmt.Sprintf("%s – %s", page.Months[0], page.Months[len(page.Months)-1])}
	}

	return page, nil
}

func computeForecastTotals(page ForecastPage, revFactor, fixedFactor float64) (revSum, expSum, surplusSum, closing int64, runwayMo float64) {
	n := len(page.Months)
	if n == 0 {
		return 0, 0, 0, page.Treasury.Opening, 0
	}
	mRev := make([]float64, n)
	mExp := make([]float64, n)
	for _, line := range page.Plan {
		f := revFactor
		if line.Kind == "fixed" {
			f = fixedFactor
		}
		for i := 0; i < n && i < len(line.Values); i++ {
			v := float64(line.Values[i])
			if f != 1 {
				v = math.Round(v*f*100) / 100
			}
			if line.Kind == "revenue" {
				mRev[i] += v
			} else {
				mExp[i] += v
			}
		}
	}
	collected := page.Treasury.CollectedInMonth
	late := 1.0 - collected
	curCash := float64(page.Treasury.Opening)
	var totalOut, totalRev, totalExp float64
	for i := 0; i < n; i++ {
		totalRev += mRev[i]
		totalExp += mExp[i]
		prevRev := float64(page.Treasury.LastRevenue)
		if i > 0 {
			prevRev = mRev[i-1]
		}
		inflow := math.Round(mRev[i]*collected + prevRev*late)
		var capex, fin float64
		if i < len(page.Treasury.Capex) {
			capex = float64(page.Treasury.Capex[i])
		}
		if i < len(page.Treasury.Financing) {
			fin = float64(page.Treasury.Financing[i])
		}
		outflow := mExp[i] + capex + fin
		totalOut += outflow
		curCash += inflow - outflow
	}
	revSum = int64(math.Round(totalRev))
	expSum = int64(math.Round(totalExp))
	surplusSum = revSum - expSum
	closing = int64(math.Round(curCash))
	burn := totalOut / float64(n)
	if burn > 0 {
		runwayMo = math.Round((float64(page.Treasury.Opening)/burn)*10) / 10
	}
	return revSum, expSum, surplusSum, closing, runwayMo
}

func (h *Handler) forecast(w http.ResponseWriter, r *http.Request) {
	page, err := h.loadForecast(r.Context())
	if err != nil {
		slog.Error("load forecast failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not load financial forecast.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *Handler) updateForecastCustomScenario(w http.ResponseWriter, r *http.Request) {
	var req struct {
		RevPct   float64 `json:"rev_pct"`
		FixedPct float64 `json:"fixed_pct"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid custom scenario payload.")
		return
	}
	if math.IsNaN(req.RevPct) || req.RevPct < -50 || req.RevPct > 100 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_rev_pct", "Use a revenue change between −50% and +100%.")
		return
	}
	if math.IsNaN(req.FixedPct) || req.FixedPct < -50 || req.FixedPct > 50 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_fixed_pct", "Use a fixed-cost change between −50% and +50%.")
		return
	}
	revFactor := math.Round((1+req.RevPct/100)*10000) / 10000
	fixedFactor := math.Round((1+req.FixedPct/100)*10000) / 10000
	fmtSigned := func(v float64) string {
		n := math.Round(v*10) / 10
		if n >= 0 {
			return "+" + strconv.FormatFloat(n, 'f', -1, 64)
		}
		return "−" + strconv.FormatFloat(math.Abs(n), 'f', -1, 64)
	}
	note := fmt.Sprintf("%s%% rev, %s%% fixed", fmtSigned(req.RevPct), fmtSigned(req.FixedPct))
	u := identity.UserFrom(r.Context())
	by := strings.TrimSpace(u.FullName)
	if by == "" {
		by = "Finance Admin"
	}

	tag, err := h.pool.Exec(r.Context(), `
		UPDATE maple_forecast_settings
		SET custom_rev_factor = $1, custom_fixed_factor = $2, custom_note = $3,
			updated_by = $4, updated_at = $5
		WHERE id = 1`, revFactor, fixedFactor, note, by, h.now().UTC())
	if err != nil {
		slog.Error("update forecast custom scenario failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not save custom scenario.")
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Forecast settings have not been initialised.")
		return
	}
	page, err := h.loadForecast(r.Context())
	if err != nil {
		slog.Error("reload forecast after custom scenario failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Scenario saved, but could not reload forecast.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *Handler) updateForecastAssumptions(w http.ResponseWriter, r *http.Request) {
	var req struct {
		CollectedPct float64 `json:"collected_pct"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid assumptions payload.")
		return
	}
	if math.IsNaN(req.CollectedPct) || req.CollectedPct < 10 || req.CollectedPct > 100 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_collected_pct", "Use a collection rate between 10% and 100%.")
		return
	}
	collected := math.Round((req.CollectedPct/100)*10000) / 10000
	u := identity.UserFrom(r.Context())
	by := strings.TrimSpace(u.FullName)
	if by == "" {
		by = "Finance Admin"
	}

	tag, err := h.pool.Exec(r.Context(), `
		UPDATE maple_forecast_settings
		SET collected_in_month = $1, updated_by = $2, updated_at = $3
		WHERE id = 1`, collected, by, h.now().UTC())
	if err != nil {
		slog.Error("update forecast assumptions failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not save cash assumptions.")
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Forecast settings have not been initialised.")
		return
	}
	page, err := h.loadForecast(r.Context())
	if err != nil {
		slog.Error("reload forecast after assumptions failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Assumptions saved, but could not reload forecast.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *Handler) runForecast(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ScenarioKey string `json:"scenario_key"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid forecast run request.")
		return
	}
	key := strings.TrimSpace(req.ScenarioKey)
	if key == "" {
		key = "base"
	}
	page, err := h.loadForecast(r.Context())
	if err != nil {
		slog.Error("load forecast before run failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not load forecast data.")
		return
	}
	var scName string
	var revFactor, fixedFactor float64
	switch key {
	case "base":
		scName, revFactor, fixedFactor = "Base Case", 1.0, 1.0
	case "high":
		scName, revFactor, fixedFactor = "High Growth", 1.2, 1.0
	case "low":
		scName, revFactor, fixedFactor = "Low Growth", 0.9, 1.0
	case "custom":
		scName, revFactor, fixedFactor = "Custom", page.CustomScenario.Revenue, page.CustomScenario.Fixed
	default:
		httpx.WriteError(w, http.StatusBadRequest, "invalid_scenario", "Scenario must be base, high, low or custom.")
		return
	}

	revSum, expSum, surplusSum, closing, runwayMo := computeForecastTotals(page, revFactor, fixedFactor)
	u := identity.UserFrom(r.Context())
	by := strings.TrimSpace(u.FullName)
	if by == "" {
		by = "Finance Admin"
	}
	now := h.now().UTC()
	year := now.In(eat).Year()

	var run ForecastRunDTO
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var seq int
		if err := tx.QueryRow(r.Context(), `
			SELECT COALESCE(MAX(CAST(SPLIT_PART(run_no, '-', 3) AS INT)), 0) + 1
			FROM maple_forecast_runs
			WHERE run_no LIKE $1`, fmt.Sprintf("FCT-%d-%%", year)).Scan(&seq); err != nil {
			return err
		}
		runNo := fmt.Sprintf("FCT-%d-%04d", year, seq)
		_, err := tx.Exec(r.Context(), `
			INSERT INTO maple_forecast_runs (
				run_no, scenario_key, scenario_name, revenue_factor, fixed_factor,
				collected_in_month, revenue, expenses, surplus, closing_cash, runway_months,
				run_by, by_user_id, run_at
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
			runNo, key, scName, revFactor, fixedFactor,
			page.Treasury.CollectedInMonth, revSum, expSum, surplusSum, closing, runwayMo,
			by, u.ID, now)
		if err != nil {
			return err
		}
		run = ForecastRunDTO{
			ID:               runNo,
			ScenarioKey:      key,
			ScenarioName:     scName,
			RevenueFactor:    revFactor,
			FixedFactor:      fixedFactor,
			CollectedInMonth: page.Treasury.CollectedInMonth,
			Revenue:          revSum,
			Expenses:         expSum,
			Surplus:          surplusSum,
			ClosingCash:      closing,
			RunwayMonths:     runwayMo,
			By:               by,
			At:               now.In(eat).Format("Jan 2, 2006 15:04"),
		}
		return nil
	})
	if err != nil {
		slog.Error("persist forecast run failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not save forecast run.")
		return
	}

	updated, err := h.loadForecast(r.Context())
	if err != nil {
		slog.Error("reload forecast after run failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Forecast run saved, but could not reload page.")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"run":  run,
		"page": updated,
	})
}
