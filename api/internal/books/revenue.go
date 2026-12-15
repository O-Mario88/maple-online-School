// Maple Command › Platform Revenue, Escrow & Commission Ledger (Section 11B):
// GET /api/v1/command/revenue/, POST .../batches/{id}/reconcile/, POST .../reconcile-latest/.
// Serves payment settlement batches, monthly revenue/escrow/BYOS breakdown, payment methods,
// October summary figures and reconciliation persistence backed by PostgreSQL.
package books

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const revenuePath = "/api/v1/command/revenue/"

type RevenueBatchDTO struct {
	N        int    `json:"n"`
	ID       string `json:"id"`
	Provider string `json:"provider"`
	Date     string `json:"date"`
	Txns     int    `json:"txns"`
	Gross    int64  `json:"gross"`
	Fees     int64  `json:"fees"`
	Escrow   int64  `json:"escrow"`
	Maple    int64  `json:"maple"`
	Status   string `json:"status"`
}

type RevenueOctoberDTO struct {
	Gross           int64   `json:"gross"`
	Fees            int64   `json:"fees"`
	Escrow          int64   `json:"escrow"`
	CommissionRate  float64 `json:"commission_rate"`
	MarketplaceTxns int64   `json:"marketplace_txns"`
	ByosTxns        int64   `json:"byos_txns"`
}

type RevenueBreakdownDTO struct {
	Months []string  `json:"months"`
	Escrow []float64 `json:"escrow"`
	Maple  []float64 `json:"maple"`
	Fees   []float64 `json:"fees"`
	Byos   []float64 `json:"byos"`
}

type RevenueMarketVsByosDTO struct {
	Months     []string  `json:"months"`
	Market     []float64 `json:"market"`
	Byos       []float64 `json:"byos"`
	Commission []float64 `json:"commission"`
}

type RevenueMethodDTO struct {
	Label    string `json:"label"`
	Pct      int    `json:"pct"`
	ColorKey string `json:"color_key"`
}

type RevenueDeltasDTO struct {
	GmvPct    int64 `json:"gmv_pct"`
	NetPct    int64 `json:"net_pct"`
	EscrowPct int64 `json:"escrow_pct"`
	TxnsPct   int64 `json:"txns_pct"`
}

type RevenuePage struct {
	Batches      []RevenueBatchDTO      `json:"batches"`
	October      RevenueOctoberDTO      `json:"october"`
	Deltas       RevenueDeltasDTO       `json:"deltas"`
	Breakdown    RevenueBreakdownDTO    `json:"breakdown"`
	MarketVsByos RevenueMarketVsByosDTO `json:"market_vs_byos"`
	Methods      []RevenueMethodDTO     `json:"methods"`
	RevenueTabs  []string               `json:"revenue_tabs"`
	Ranges       []string               `json:"ranges"`
}

func (h *Handler) loadRevenue(ctx context.Context) (RevenuePage, error) {
	page := RevenuePage{
		Batches: []RevenueBatchDTO{},
		Deltas:  RevenueDeltasDTO{GmvPct: 28, NetPct: 32, EscrowPct: 24, TxnsPct: 27},
		Breakdown: RevenueBreakdownDTO{
			Months: []string{},
			Escrow: []float64{},
			Maple:  []float64{},
			Fees:   []float64{},
			Byos:   []float64{},
		},
		MarketVsByos: RevenueMarketVsByosDTO{
			Months:     []string{},
			Market:     []float64{},
			Byos:       []float64{},
			Commission: []float64{},
		},
		Methods: []RevenueMethodDTO{},
		RevenueTabs: []string{
			"Settlement Batches",
			"Escrow & Teacher Liabilities",
			"Maple Revenue Ledger",
			"Teacher Payouts",
			"Platform Fees",
			"Transactions",
		},
		Ranges: []string{
			"Oct 1 – Oct 31, 2026",
			"Sep 1 – Sep 30, 2026",
			"Last 90 Days",
			"Year to Date (2026)",
		},
	}

	bRows, err := h.pool.Query(ctx, `
		SELECT batch_no, batch_id, provider, settlement_date, txns, gross, fees, escrow, maple, status
		FROM maple_revenue_batches
		ORDER BY batch_no ASC`)
	if err != nil {
		return page, fmt.Errorf("load revenue batches: %w", err)
	}
	defer bRows.Close()
	for bRows.Next() {
		var b RevenueBatchDTO
		if err := bRows.Scan(&b.N, &b.ID, &b.Provider, &b.Date, &b.Txns, &b.Gross, &b.Fees, &b.Escrow, &b.Maple, &b.Status); err != nil {
			return page, fmt.Errorf("scan revenue batch: %w", err)
		}
		page.Batches = append(page.Batches, b)
	}
	if err := bRows.Err(); err != nil {
		return page, err
	}

	mRows, err := h.pool.Query(ctx, `
		SELECT label, escrow_bn, maple_bn, fees_bn, byos_bn, market_bn, market_byos_bn, commission_pct
		FROM maple_revenue_monthly
		ORDER BY month_order ASC`)
	if err != nil {
		return page, fmt.Errorf("load revenue monthly: %w", err)
	}
	defer mRows.Close()
	for mRows.Next() {
		var lbl string
		var esc, mpl, fee, byos, mkt, mByos, comm float64
		if err := mRows.Scan(&lbl, &esc, &mpl, &fee, &byos, &mkt, &mByos, &comm); err != nil {
			return page, fmt.Errorf("scan revenue monthly: %w", err)
		}
		page.Breakdown.Months = append(page.Breakdown.Months, lbl)
		page.Breakdown.Escrow = append(page.Breakdown.Escrow, esc)
		page.Breakdown.Maple = append(page.Breakdown.Maple, mpl)
		page.Breakdown.Fees = append(page.Breakdown.Fees, fee)
		page.Breakdown.Byos = append(page.Breakdown.Byos, byos)
		page.MarketVsByos.Months = append(page.MarketVsByos.Months, lbl)
		page.MarketVsByos.Market = append(page.MarketVsByos.Market, mkt)
		page.MarketVsByos.Byos = append(page.MarketVsByos.Byos, mByos)
		page.MarketVsByos.Commission = append(page.MarketVsByos.Commission, comm)
	}
	if err := mRows.Err(); err != nil {
		return page, err
	}

	pmRows, err := h.pool.Query(ctx, `
		SELECT label, pct, color_key
		FROM maple_revenue_methods
		ORDER BY sort_order ASC, id ASC`)
	if err != nil {
		return page, fmt.Errorf("load revenue methods: %w", err)
	}
	defer pmRows.Close()
	for pmRows.Next() {
		var m RevenueMethodDTO
		if err := pmRows.Scan(&m.Label, &m.Pct, &m.ColorKey); err != nil {
			return page, fmt.Errorf("scan revenue method: %w", err)
		}
		page.Methods = append(page.Methods, m)
	}
	if err := pmRows.Err(); err != nil {
		return page, err
	}

	bfRows, err := h.pool.Query(ctx, `
		SELECT measure, amount FROM maple_brought_forward
		WHERE page = 'revenue' AND period = 'all'`)
	if err != nil {
		return page, fmt.Errorf("load revenue brought forward: %w", err)
	}
	defer bfRows.Close()
	for bfRows.Next() {
		var measure string
		var amt int64
		if err := bfRows.Scan(&measure, &amt); err != nil {
			return page, fmt.Errorf("scan revenue brought forward: %w", err)
		}
		switch measure {
		case "oct_gross":
			page.October.Gross = amt
		case "oct_fees":
			page.October.Fees = amt
		case "oct_escrow":
			page.October.Escrow = amt
		case "oct_commission_tenth_pct":
			page.October.CommissionRate = float64(amt) / 10.0
		case "oct_marketplace_txns":
			page.October.MarketplaceTxns = amt
		case "oct_byos_txns":
			page.October.ByosTxns = amt
		case "gmv_delta_pct":
			page.Deltas.GmvPct = amt
		case "net_delta_pct":
			page.Deltas.NetPct = amt
		case "escrow_delta_pct":
			page.Deltas.EscrowPct = amt
		case "txns_delta_pct":
			page.Deltas.TxnsPct = amt
		}
	}
	if err := bfRows.Err(); err != nil {
		return page, err
	}

	return page, nil
}

func (h *Handler) reconcileBatchByID(ctx context.Context, batchID, by string) (RevenueBatchDTO, bool, int64, bool, error) {
	var b RevenueBatchDTO
	err := h.pool.QueryRow(ctx, `
		SELECT batch_no, batch_id, provider, settlement_date, txns, gross, fees, escrow, maple, status
		FROM maple_revenue_batches
		WHERE batch_id = $1`, batchID).
		Scan(&b.N, &b.ID, &b.Provider, &b.Date, &b.Txns, &b.Gross, &b.Fees, &b.Escrow, &b.Maple, &b.Status)
	if err == pgx.ErrNoRows {
		return b, false, 0, false, nil
	}
	if err != nil {
		return b, false, 0, false, err
	}
	diff := b.Gross - b.Fees - (b.Escrow + b.Maple)
	absDiff := diff
	if absDiff < 0 {
		absDiff = -absDiff
	}
	balanced := absDiff <= 1
	nextStatus := "Mismatch"
	if balanced {
		nextStatus = "Settled"
	}
	_, err = h.pool.Exec(ctx, `
		UPDATE maple_revenue_batches
		SET status = $1, reconciled_by = $2, reconciled_at = $3
		WHERE batch_id = $4`, nextStatus, by, h.now().UTC(), b.ID)
	if err != nil {
		return b, false, 0, true, err
	}
	b.Status = nextStatus
	return b, balanced, diff, true, nil
}

func (h *Handler) revenue(w http.ResponseWriter, r *http.Request) {
	page, err := h.loadRevenue(r.Context())
	if err != nil {
		slog.Error("load revenue page failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not load platform revenue ledger.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *Handler) reconcileRevenueBatch(w http.ResponseWriter, r *http.Request) {
	batchID := strings.TrimSpace(chi.URLParam(r, "id"))
	if batchID == "" {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Batch ID is required.")
		return
	}
	u := identity.UserFrom(r.Context())
	by := strings.TrimSpace(u.FullName)
	if by == "" {
		by = "Finance Admin"
	}
	batch, balanced, diff, found, err := h.reconcileBatchByID(r.Context(), batchID, by)
	if err != nil {
		slog.Error("reconcile revenue batch failed", "batch_id", batchID, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reconcile settlement batch.")
		return
	}
	if !found {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Settlement batch not found.")
		return
	}
	page, err := h.loadRevenue(r.Context())
	if err != nil {
		slog.Error("reload revenue after reconcile failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Batch reconciled, but could not reload ledger.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"batch":    batch,
		"balanced": balanced,
		"diff":     diff,
		"page":     page,
	})
}

func (h *Handler) reconcileLatestRevenueBatch(w http.ResponseWriter, r *http.Request) {
	var batchID string
	err := h.pool.QueryRow(r.Context(), `
		SELECT batch_id FROM maple_revenue_batches
		WHERE status = 'Settling'
		ORDER BY batch_no ASC
		LIMIT 1`).Scan(&batchID)
	if err == pgx.ErrNoRows {
		page, loadErr := h.loadRevenue(r.Context())
		if loadErr != nil {
			httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not load revenue ledger.")
			return
		}
		httpx.WriteJSON(w, http.StatusOK, map[string]any{
			"reconciled": false,
			"page":       page,
		})
		return
	}
	if err != nil {
		slog.Error("find latest settling revenue batch failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not locate settling batch.")
		return
	}
	u := identity.UserFrom(r.Context())
	by := strings.TrimSpace(u.FullName)
	if by == "" {
		by = "Finance Admin"
	}
	batch, balanced, diff, _, err := h.reconcileBatchByID(r.Context(), batchID, by)
	if err != nil {
		slog.Error("reconcile latest revenue batch failed", "batch_id", batchID, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reconcile latest batch.")
		return
	}
	page, err := h.loadRevenue(r.Context())
	if err != nil {
		slog.Error("reload revenue after reconcile-latest failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Batch reconciled, but could not reload ledger.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"reconciled": true,
		"batch":      batch,
		"balanced":   balanced,
		"diff":       diff,
		"page":       page,
	})
}
