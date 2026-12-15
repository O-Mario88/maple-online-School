// Maple Command › Finance › Settlement Reconciliation:
// GET /api/v1/command/settlements/, POST .../batches/{id}/match/, POST .../batches/{id}/resolve/,
// POST .../batches/{id}/escalate/, POST .../sync/.
package books

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const settlementsPath = "/api/v1/command/settlements/"

type SettlementBatchDTO struct {
	ID             string `json:"id"`
	Provider       string `json:"provider"`
	Period         string `json:"period"`
	Transactions   int    `json:"transactions"`
	Gross          int64  `json:"gross"`
	Fees           int64  `json:"fees"`
	Refunds        int64  `json:"refunds"`
	Deposit        *int64 `json:"deposit"`
	Resolved       bool   `json:"resolved"`
	ResolutionNote string `json:"resolution_note,omitempty"`
	Escalated      bool   `json:"escalated"`
}

type SettlementTotalsDTO struct {
	Expected     int64   `json:"expected"`
	Deposits     int64   `json:"deposits"`
	Reconciled   int64   `json:"reconciled"`
	Unreconciled int64   `json:"unreconciled"`
	ProviderFees int64   `json:"provider_fees"`
	Refunds      int64   `json:"refunds"`
	Batches      int     `json:"batches"`
	Exceptions   int     `json:"exceptions"`
	AutoMatched  int     `json:"auto_matched"`
	MatchedPct   float64 `json:"matched_pct"`
}

type SettlementFlowDTO struct {
	Labels     []string  `json:"labels"`
	Expected   []float64 `json:"expected"`
	Deposit    []float64 `json:"deposit"`
	Reconciled []float64 `json:"reconciled"`
}

type ReconPartDTO struct {
	Label string `json:"label"`
	Value int64  `json:"value"`
	Color string `json:"color"`
}

type TopDifferenceDTO struct {
	Label  string `json:"label"`
	Amount int64  `json:"amount"`
	Icon   string `json:"icon"`
}

type SettlementBreakdownDTO struct {
	Label string  `json:"label"`
	Pct   float64 `json:"pct"`
	Color string  `json:"color"`
}

type ProviderCountDTO struct {
	Label string `json:"label"`
	Count int    `json:"count"`
}

type SettlementsPage struct {
	Batches        []SettlementBatchDTO     `json:"batches"`
	Totals         SettlementTotalsDTO      `json:"totals"`
	Flow           SettlementFlowDTO        `json:"flow"`
	ReconParts     []ReconPartDTO           `json:"recon_parts"`
	TopDifferences []TopDifferenceDTO       `json:"top_differences"`
	Breakdown      []SettlementBreakdownDTO `json:"breakdown"`
	ProviderCounts []ProviderCountDTO       `json:"provider_counts"`
	ProviderColors map[string]string        `json:"provider_colors"`
	BankAccounts   []string                 `json:"bank_accounts"`
	ActivityLog    []string                 `json:"activity_log"`
	Synced         bool                     `json:"synced"`
	Ranges         []string                 `json:"ranges"`
}

func batchExpected(b SettlementBatchDTO) int64 {
	return b.Gross - b.Fees - b.Refunds
}

func batchVariance(b SettlementBatchDTO) int64 {
	if b.Resolved || b.Deposit == nil {
		return 0
	}
	return *b.Deposit - batchExpected(b)
}

func batchReconStatus(b SettlementBatchDTO) string {
	if b.Resolved {
		return "Reconciled"
	}
	if b.Deposit == nil {
		return "Pending Match"
	}
	v := batchVariance(b)
	if v == 0 {
		return "Reconciled"
	}
	if v <= -3_000_000 || v >= 3_000_000 {
		return "Investigate"
	}
	return "Difference"
}

func abs64(n int64) int64 {
	if n < 0 {
		return -n
	}
	return n
}

func (h *Handler) loadSettlements(ctx context.Context) (SettlementsPage, error) {
	page := SettlementsPage{
		Batches: []SettlementBatchDTO{},
		Flow: SettlementFlowDTO{
			Labels:     []string{},
			Expected:   []float64{},
			Deposit:    []float64{},
			Reconciled: []float64{},
		},
		ReconParts:     []ReconPartDTO{},
		TopDifferences: []TopDifferenceDTO{},
		Breakdown:      []SettlementBreakdownDTO{},
		ProviderCounts: []ProviderCountDTO{},
		ProviderColors: map[string]string{
			"Stripe":        "#1E6BFF",
			"Paystack":      "#0BA4DB",
			"Flutterwave":   "#F59E0B",
			"Pesapal":       "#1E6BFF",
			"Mobile Money":  "#F59E0B",
			"MTN MoMo":      "#F59E0B",
			"Airtel Money":  "#DC2626",
			"Bank Transfer": "#475569",
			"Others":        "#94A3B8",
		},
		BankAccounts: []string{},
		ActivityLog:  []string{},
		Ranges:       []string{"Oct 1 – Oct 31, 2026", "Sep 1 – Sep 30, 2026"},
	}

	var reconPartsRaw, bankAccountsRaw []byte
	var lastSynced *time.Time
	err := h.pool.QueryRow(ctx, `
		SELECT expected_total, deposits_total, reconciled_total, unreconciled_total,
		       provider_fees_total, refunds_total, batches_total, exceptions_total,
		       auto_matched, matched_pct, recon_parts, bank_accounts, last_synced_at
		FROM maple_settlement_config
		WHERE id = 1`).Scan(
		&page.Totals.Expected,
		&page.Totals.Deposits,
		&page.Totals.Reconciled,
		&page.Totals.Unreconciled,
		&page.Totals.ProviderFees,
		&page.Totals.Refunds,
		&page.Totals.Batches,
		&page.Totals.Exceptions,
		&page.Totals.AutoMatched,
		&page.Totals.MatchedPct,
		&reconPartsRaw,
		&bankAccountsRaw,
		&lastSynced,
	)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return SettlementsPage{}, err
	}
	if len(reconPartsRaw) > 0 {
		_ = json.Unmarshal(reconPartsRaw, &page.ReconParts)
	}
	if len(bankAccountsRaw) > 0 {
		_ = json.Unmarshal(bankAccountsRaw, &page.BankAccounts)
	}
	page.Synced = lastSynced != nil

	bRows, err := h.pool.Query(ctx, `
		SELECT batch_id, provider, period, transactions, gross, fees, refunds, deposit, resolved, resolution_note, escalated
		FROM maple_settlement_batches
		ORDER BY sort_order ASC, batch_id ASC`)
	if err != nil {
		return SettlementsPage{}, err
	}
	defer bRows.Close()
	for bRows.Next() {
		var b SettlementBatchDTO
		if err := bRows.Scan(&b.ID, &b.Provider, &b.Period, &b.Transactions, &b.Gross, &b.Fees, &b.Refunds, &b.Deposit, &b.Resolved, &b.ResolutionNote, &b.Escalated); err != nil {
			return SettlementsPage{}, err
		}
		page.Batches = append(page.Batches, b)
	}
	if err := bRows.Err(); err != nil {
		return SettlementsPage{}, err
	}

	fRows, err := h.pool.Query(ctx, `
		SELECT label, expected_m, deposit_m, reconciled_m
		FROM maple_settlement_flow
		ORDER BY sort_order ASC`)
	if err != nil {
		return SettlementsPage{}, err
	}
	defer fRows.Close()
	for fRows.Next() {
		var lbl string
		var e, d, r float64
		if err := fRows.Scan(&lbl, &e, &d, &r); err != nil {
			return SettlementsPage{}, err
		}
		page.Flow.Labels = append(page.Flow.Labels, lbl)
		page.Flow.Expected = append(page.Flow.Expected, e)
		page.Flow.Deposit = append(page.Flow.Deposit, d)
		page.Flow.Reconciled = append(page.Flow.Reconciled, r)
	}
	if err := fRows.Err(); err != nil {
		return SettlementsPage{}, err
	}

	dRows, err := h.pool.Query(ctx, `
		SELECT label, amount, icon
		FROM maple_settlement_differences
		ORDER BY sort_order ASC, id ASC`)
	if err != nil {
		return SettlementsPage{}, err
	}
	defer dRows.Close()
	for dRows.Next() {
		var d TopDifferenceDTO
		if err := dRows.Scan(&d.Label, &d.Amount, &d.Icon); err != nil {
			return SettlementsPage{}, err
		}
		page.TopDifferences = append(page.TopDifferences, d)
	}
	if err := dRows.Err(); err != nil {
		return SettlementsPage{}, err
	}

	brRows, err := h.pool.Query(ctx, `
		SELECT label, pct, color
		FROM maple_settlement_breakdown
		ORDER BY sort_order ASC`)
	if err != nil {
		return SettlementsPage{}, err
	}
	defer brRows.Close()
	for brRows.Next() {
		var br SettlementBreakdownDTO
		if err := brRows.Scan(&br.Label, &br.Pct, &br.Color); err != nil {
			return SettlementsPage{}, err
		}
		page.Breakdown = append(page.Breakdown, br)
	}
	if err := brRows.Err(); err != nil {
		return SettlementsPage{}, err
	}

	pcRows, err := h.pool.Query(ctx, `
		SELECT label, batch_count, color
		FROM maple_settlement_provider_counts
		ORDER BY sort_order ASC`)
	if err != nil {
		return SettlementsPage{}, err
	}
	defer pcRows.Close()
	for pcRows.Next() {
		var pc ProviderCountDTO
		var color string
		if err := pcRows.Scan(&pc.Label, &pc.Count, &color); err != nil {
			return SettlementsPage{}, err
		}
		page.ProviderCounts = append(page.ProviderCounts, pc)
		if color != "" {
			page.ProviderColors[pc.Label] = color
		}
	}
	if err := pcRows.Err(); err != nil {
		return SettlementsPage{}, err
	}

	aRows, err := h.pool.Query(ctx, `
		SELECT entry
		FROM maple_settlement_activity
		ORDER BY id DESC
		LIMIT 20`)
	if err != nil {
		return SettlementsPage{}, err
	}
	defer aRows.Close()
	for aRows.Next() {
		var entry string
		if err := aRows.Scan(&entry); err != nil {
			return SettlementsPage{}, err
		}
		page.ActivityLog = append(page.ActivityLog, entry)
	}
	if err := aRows.Err(); err != nil {
		return SettlementsPage{}, err
	}

	return page, nil
}

func (h *Handler) settlements(w http.ResponseWriter, r *http.Request) {
	page, err := h.loadSettlements(r.Context())
	if err != nil {
		fail(w, "load settlements", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *Handler) matchSettlementBatch(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	var in struct {
		Deposit     int64  `json:"deposit"`
		BankAccount string `json:"bank_account"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_json", "Send a valid JSON payload.")
		return
	}
	if in.Deposit <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_deposit", "Enter the amount that reached the bank.")
		return
	}
	actor := identity.UserFrom(r.Context()).FullName
	nowLabel := h.now().In(eat).Format("Jan 2, 2006")

	var updated SettlementBatchDTO
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var b SettlementBatchDTO
		err := tx.QueryRow(r.Context(), `
			SELECT batch_id, provider, period, transactions, gross, fees, refunds, deposit, resolved, resolution_note, escalated
			FROM maple_settlement_batches
			WHERE batch_id = $1
			FOR UPDATE`, id).Scan(
			&b.ID, &b.Provider, &b.Period, &b.Transactions, &b.Gross, &b.Fees, &b.Refunds,
			&b.Deposit, &b.Resolved, &b.ResolutionNote, &b.Escalated,
		)
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{status: http.StatusNotFound, code: "not_found", detail: "Settlement batch not found."}
		}
		if err != nil {
			return err
		}

		oldDeposit := int64(0)
		if b.Deposit != nil {
			oldDeposit = *b.Deposit
		}
		oldRecon := int64(0)
		if batchReconStatus(b) == "Reconciled" {
			oldRecon = batchExpected(b)
		}
		oldUnrec := batchExpected(b) - oldRecon
		oldEx := 0
		if batchReconStatus(b) != "Reconciled" {
			oldEx = 1
		}

		dep := in.Deposit
		b.Deposit = &dep
		b.Resolved = false
		newRecon := int64(0)
		if batchReconStatus(b) == "Reconciled" {
			newRecon = batchExpected(b)
		}
		newUnrec := batchExpected(b) - newRecon
		newEx := 0
		if batchReconStatus(b) != "Reconciled" {
			newEx = 1
		}

		if _, err := tx.Exec(r.Context(), `
			UPDATE maple_settlement_batches
			SET deposit = $2, resolved = false, updated_at = now()
			WHERE batch_id = $1`, id, in.Deposit); err != nil {
			return err
		}

		if _, err := tx.Exec(r.Context(), `
			UPDATE maple_settlement_config
			SET deposits_total = GREATEST(0, deposits_total + $1),
			    reconciled_total = GREATEST(0, reconciled_total + $2),
			    unreconciled_total = GREATEST(0, unreconciled_total + $3),
			    exceptions_total = GREATEST(0, exceptions_total + $4),
			    updated_at = now()
			WHERE id = 1`,
			in.Deposit-oldDeposit,
			newRecon-oldRecon,
			newUnrec-oldUnrec,
			newEx-oldEx,
		); err != nil {
			return err
		}

		entry := fmt.Sprintf("%s • %s matched to a deposit of UGX %d", nowLabel, b.ID, in.Deposit)
		if acct := strings.TrimSpace(in.BankAccount); acct != "" {
			entry = fmt.Sprintf("%s • Statement from %s matched to %s", nowLabel, acct, b.ID)
		}
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO maple_settlement_activity (entry, actor_name) VALUES ($1, $2)`, entry, actor); err != nil {
			return err
		}
		updated = b
		return nil
	})
	if err != nil {
		fail(w, "match settlement batch", err)
		return
	}
	page, err := h.loadSettlements(r.Context())
	if err != nil {
		fail(w, "reload settlements", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"batch":    updated,
		"status":   batchReconStatus(updated),
		"variance": batchVariance(updated),
		"page":     page,
	})
}

func (h *Handler) resolveSettlementBatch(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	var in struct {
		Note string `json:"note"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_json", "Send a valid JSON payload.")
		return
	}
	note := strings.TrimSpace(in.Note)
	if note == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_note", "Explain the difference before resolving it.")
		return
	}
	actor := identity.UserFrom(r.Context()).FullName
	nowLabel := h.now().In(eat).Format("Jan 2, 2006")

	var updated SettlementBatchDTO
	var journalNote string
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var b SettlementBatchDTO
		err := tx.QueryRow(r.Context(), `
			SELECT batch_id, provider, period, transactions, gross, fees, refunds, deposit, resolved, resolution_note, escalated
			FROM maple_settlement_batches
			WHERE batch_id = $1
			FOR UPDATE`, id).Scan(
			&b.ID, &b.Provider, &b.Period, &b.Transactions, &b.Gross, &b.Fees, &b.Refunds,
			&b.Deposit, &b.Resolved, &b.ResolutionNote, &b.Escalated,
		)
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{status: http.StatusNotFound, code: "not_found", detail: "Settlement batch not found."}
		}
		if err != nil {
			return err
		}
		if batchReconStatus(b) == "Reconciled" {
			return refused{status: http.StatusBadRequest, code: "already_reconciled", detail: "This batch is already reconciled."}
		}
		if b.Deposit == nil {
			return refused{status: http.StatusBadRequest, code: "unmatched", detail: "Match the bank deposit before resolving a difference."}
		}
		diff := batchVariance(b)
		exp := batchExpected(b)
		dr, cr := "5200 Payment Processing Fees", "1150 Provider Clearing"
		if diff > 0 {
			dr, cr = "1150 Provider Clearing", "4900 Settlement Variance Recovery"
		}
		journalNote = fmt.Sprintf("Dr %s, Cr %s (UGX %d)", dr, cr, abs64(diff))

		b.Resolved = true
		b.ResolutionNote = note
		if _, err := tx.Exec(r.Context(), `
			UPDATE maple_settlement_batches
			SET resolved = true, resolution_note = $2, updated_at = now()
			WHERE batch_id = $1`, id, note); err != nil {
			return err
		}
		if _, err := tx.Exec(r.Context(), `
			UPDATE maple_settlement_config
			SET reconciled_total = reconciled_total + $1,
			    unreconciled_total = GREATEST(0, unreconciled_total - $2),
			    exceptions_total = GREATEST(0, exceptions_total - 1),
			    updated_at = now()
			WHERE id = 1`, exp, abs64(diff)); err != nil {
			return err
		}
		entry := fmt.Sprintf("%s • %s resolved: %s", nowLabel, b.ID, note)
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO maple_settlement_activity (entry, actor_name) VALUES ($1, $2)`, entry, actor); err != nil {
			return err
		}
		updated = b
		return nil
	})
	if err != nil {
		fail(w, "resolve settlement batch", err)
		return
	}
	page, err := h.loadSettlements(r.Context())
	if err != nil {
		fail(w, "reload settlements", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"batch":        updated,
		"journal_note": journalNote,
		"page":         page,
	})
}

func (h *Handler) escalateSettlementBatch(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	actor := identity.UserFrom(r.Context()).FullName
	nowLabel := h.now().In(eat).Format("Jan 2, 2006")

	var updated SettlementBatchDTO
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var b SettlementBatchDTO
		err := tx.QueryRow(r.Context(), `
			SELECT batch_id, provider, period, transactions, gross, fees, refunds, deposit, resolved, resolution_note, escalated
			FROM maple_settlement_batches
			WHERE batch_id = $1
			FOR UPDATE`, id).Scan(
			&b.ID, &b.Provider, &b.Period, &b.Transactions, &b.Gross, &b.Fees, &b.Refunds,
			&b.Deposit, &b.Resolved, &b.ResolutionNote, &b.Escalated,
		)
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{status: http.StatusNotFound, code: "not_found", detail: "Settlement batch not found."}
		}
		if err != nil {
			return err
		}
		if batchVariance(b) == 0 && b.Deposit != nil {
			return refused{status: http.StatusBadRequest, code: "nothing_to_escalate", detail: fmt.Sprintf("%s has nothing to escalate.", b.ID)}
		}
		b.Escalated = true
		if _, err := tx.Exec(r.Context(), `
			UPDATE maple_settlement_batches SET escalated = true, updated_at = now() WHERE batch_id = $1`, id); err != nil {
			return err
		}
		entry := fmt.Sprintf("%s • %s escalated to %s", nowLabel, b.ID, b.Provider)
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO maple_settlement_activity (entry, actor_name) VALUES ($1, $2)`, entry, actor); err != nil {
			return err
		}
		updated = b
		return nil
	})
	if err != nil {
		fail(w, "escalate settlement batch", err)
		return
	}
	page, err := h.loadSettlements(r.Context())
	if err != nil {
		fail(w, "reload settlements", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"batch": updated,
		"page":  page,
	})
}

func (h *Handler) syncSettlements(w http.ResponseWriter, r *http.Request) {
	actor := identity.UserFrom(r.Context()).FullName
	nowLabel := h.now().In(eat).Format("Jan 2, 2006")
	var batchCount int
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `
			UPDATE maple_settlement_config SET last_synced_at = now(), updated_at = now() WHERE id = 1`); err != nil {
			return err
		}
		_ = tx.QueryRow(r.Context(), `SELECT batches_total FROM maple_settlement_config WHERE id = 1`).Scan(&batchCount)
		if batchCount == 0 {
			_ = tx.QueryRow(r.Context(), `SELECT count(*) FROM maple_settlement_batches`).Scan(&batchCount)
		}
		entry := fmt.Sprintf("%s • Provider data synced: 6 providers, %d batches", nowLabel, batchCount)
		_, err := tx.Exec(r.Context(), `
			INSERT INTO maple_settlement_activity (entry, actor_name) VALUES ($1, $2)`, entry, actor)
		return err
	})
	if err != nil {
		fail(w, "sync settlements", err)
		return
	}
	page, err := h.loadSettlements(r.Context())
	if err != nil {
		fail(w, "reload settlements", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"providers": 6,
		"batches":   batchCount,
		"page":      page,
	})
}
