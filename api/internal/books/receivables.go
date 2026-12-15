// Maple Command › Finance › Enterprise Accounts Receivable (GET /api/v1/command/receivables/):
// institutional contract receivables, aging buckets, payment promises (commitments), collection
// activity, and live actions (record collection payment, send reminder, log promise to pay,
// log follow-up) backed by PostgreSQL and maple_brought_forward.
package books

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const receivablesPath = "/api/v1/command/receivables/"

type ReceivableDTO struct {
	ID            string `json:"id"`
	Institution   string `json:"institution"`
	Plan          string `json:"plan"`
	ContractValue int64  `json:"contract_value"`
	Invoiced      int64  `json:"invoiced"`
	Paid          int64  `json:"paid"`
	OldestDue     string `json:"oldest_due"`
}

type CommitmentDTO struct {
	ID           string `json:"id"`
	Receivable   string `json:"receivable"`
	Amount       int64  `json:"amount"`
	Due          string `json:"due"`
	Kept         bool   `json:"kept,omitempty"`
	BrokenBefore bool   `json:"broken_before,omitempty"`
}

type ArActivityDTO struct {
	Text string `json:"text"`
	When string `json:"when"`
}

type ArTotalsDTO struct {
	Total          int64 `json:"total"`
	Current        int64 `json:"current"`
	Days3160       int64 `json:"days_31_60"`
	Days6190       int64 `json:"days_61_90"`
	Over90         int64 `json:"over_90"`
	Contracts      int64 `json:"contracts"`
	ActiveValueUGX int64 `json:"active_value_ugx"`
}

type ArTrendDTO struct {
	Labels      []string  `json:"labels"`
	Balance     []float64 `json:"balance"`
	Collections []float64 `json:"collections"`
}

type ReceivablesPage struct {
	Today       string          `json:"today"`
	Receivables []ReceivableDTO `json:"receivables"`
	Commitments []CommitmentDTO `json:"commitments"`
	Totals      ArTotalsDTO     `json:"totals"`
	Trend       ArTrendDTO      `json:"trend"`
	Activity    []ArActivityDTO `json:"activity"`
}

var arAllowedMethods = map[string]struct {
	provider string
	method   string
}{
	"Bank Transfer": {provider: "Bank Transfer", method: ""},
	"MTN MoMo":      {provider: "Mobile Money", method: "mtn_momo"},
	"Airtel Money":  {provider: "Mobile Money", method: "airtel_money"},
	"Cheque":        {provider: "Bank Transfer", method: ""},
}

var arAllowedChannels = map[string]bool{
	"Email + SMS": true,
	"Email":       true,
	"SMS":         true,
}

func arFormatUGX(n int64) string {
	s := fmt.Sprintf("%d", n)
	if len(s) <= 3 {
		return "UGX " + s
	}
	var out []byte
	rem := len(s) % 3
	if rem > 0 {
		out = append(out, s[:rem]...)
	}
	for i := rem; i < len(s); i += 3 {
		if len(out) > 0 {
			out = append(out, ',')
		}
		out = append(out, s[i:i+3]...)
	}
	return "UGX " + string(out)
}

func arBucketFor(invoiced, paid int64, oldestDue, today string) string {
	if invoiced <= paid {
		return "current"
	}
	t1, err1 := time.Parse("2006-01-02", today)
	t2, err2 := time.Parse("2006-01-02", oldestDue)
	if err1 != nil || err2 != nil {
		return "current"
	}
	days := int(math.Round(t1.Sub(t2).Hours() / 24))
	switch {
	case days <= 30:
		return "current"
	case days <= 60:
		return "days_31_60"
	case days <= 90:
		return "days_61_90"
	default:
		return "days_over_90"
	}
}

func arPeriodLabel(period string) string {
	t, err := time.Parse("2006-01", period)
	if err != nil {
		return period
	}
	return t.Format("Jan")
}

func arActivityWhen(whenLabel string, at, now time.Time) string {
	if whenLabel != "" {
		return whenLabel
	}
	local := at.In(eat)
	nowLocal := now.In(eat)
	if nowLocal.Sub(local) < 2*time.Minute {
		return "Just now"
	}
	if local.Year() == nowLocal.Year() && local.YearDay() == nowLocal.YearDay() {
		return "Today, " + local.Format("3:04 PM")
	}
	return local.Format("Jan 2, 3:04 PM")
}

func arPaymentRef() string {
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	return "AR-" + strings.ToUpper(hex.EncodeToString(b))
}

func (h *Handler) loadReceivables(ctx context.Context) (ReceivablesPage, error) {
	now := h.now().In(eat)
	today := now.Format("2006-01-02")

	page := ReceivablesPage{
		Today:       today,
		Receivables: []ReceivableDTO{},
		Commitments: []CommitmentDTO{},
		Activity:    []ArActivityDTO{},
		Trend: ArTrendDTO{
			Labels:      []string{},
			Balance:     []float64{},
			Collections: []float64{},
		},
	}

	rows, err := h.pool.Query(ctx, `
		SELECT contract_number, institution, plan, contract_value_ugx, invoiced_ugx, paid_ugx, oldest_due
		FROM maple_receivables
		ORDER BY position ASC, id ASC`)
	if err != nil {
		return page, fmt.Errorf("load receivables: %w", err)
	}
	defer rows.Close()

	liveBuckets := map[string]int64{"current": 0, "days_31_60": 0, "days_61_90": 0, "days_over_90": 0}
	var liveTotal int64
	var liveContractValue int64
	for rows.Next() {
		var r ReceivableDTO
		var due time.Time
		if err := rows.Scan(&r.ID, &r.Institution, &r.Plan, &r.ContractValue, &r.Invoiced, &r.Paid, &due); err != nil {
			return page, fmt.Errorf("scan receivable: %w", err)
		}
		r.OldestDue = due.Format("2006-01-02")
		page.Receivables = append(page.Receivables, r)
		bal := max(int64(0), r.Invoiced-r.Paid)
		liveTotal += bal
		liveContractValue += r.ContractValue
		liveBuckets[arBucketFor(r.Invoiced, r.Paid, r.OldestDue, today)] += bal
	}
	if err := rows.Err(); err != nil {
		return page, err
	}

	cRows, err := h.pool.Query(ctx, `
		SELECT c.code, r.contract_number, c.amount_ugx, c.due_on, c.kept, c.broken_before
		FROM maple_ar_commitments c
		JOIN maple_receivables r ON r.id = c.receivable_id
		ORDER BY c.id ASC`)
	if err != nil {
		return page, fmt.Errorf("load commitments: %w", err)
	}
	defer cRows.Close()
	for cRows.Next() {
		var c CommitmentDTO
		var due time.Time
		if err := cRows.Scan(&c.ID, &c.Receivable, &c.Amount, &due, &c.Kept, &c.BrokenBefore); err != nil {
			return page, fmt.Errorf("scan commitment: %w", err)
		}
		c.Due = due.Format("2006-01-02")
		page.Commitments = append(page.Commitments, c)
	}
	if err := cRows.Err(); err != nil {
		return page, err
	}

	aRows, err := h.pool.Query(ctx, `
		SELECT text, when_label, at
		FROM maple_ar_activity
		ORDER BY at DESC, id DESC
		LIMIT 25`)
	if err != nil {
		return page, fmt.Errorf("load ar activity: %w", err)
	}
	defer aRows.Close()
	for aRows.Next() {
		var text, label string
		var at time.Time
		if err := aRows.Scan(&text, &label, &at); err != nil {
			return page, fmt.Errorf("scan ar activity: %w", err)
		}
		page.Activity = append(page.Activity, ArActivityDTO{
			Text: text,
			When: arActivityWhen(label, at, now),
		})
	}
	if err := aRows.Err(); err != nil {
		return page, err
	}

	bfRows, err := h.pool.Query(ctx, `
		SELECT measure, period, amount
		FROM maple_brought_forward
		WHERE page = 'receivables'`)
	if err != nil {
		return page, fmt.Errorf("load receivables brought forward: %w", err)
	}
	defer bfRows.Close()

	bfAll := map[string]int64{}
	trendBal := map[string]int64{}
	trendCol := map[string]int64{}
	periodSet := map[string]bool{}
	for bfRows.Next() {
		var measure, period string
		var amt int64
		if err := bfRows.Scan(&measure, &period, &amt); err != nil {
			return page, fmt.Errorf("scan brought forward: %w", err)
		}
		switch {
		case period == "all":
			bfAll[measure] = amt
		case measure == "trend_balance":
			trendBal[period] = amt
			periodSet[period] = true
		case measure == "trend_collections":
			trendCol[period] = amt
			periodSet[period] = true
		}
	}
	if err := bfRows.Err(); err != nil {
		return page, err
	}

	page.Totals = ArTotalsDTO{
		Total:          max(int64(0), liveTotal+bfAll["total"]),
		Current:        max(int64(0), liveBuckets["current"]+bfAll["current"]),
		Days3160:       max(int64(0), liveBuckets["days_31_60"]+bfAll["days_31_60"]),
		Days6190:       max(int64(0), liveBuckets["days_61_90"]+bfAll["days_61_90"]),
		Over90:         max(int64(0), liveBuckets["days_over_90"]+bfAll["days_over_90"]),
		Contracts:      max(int64(0), int64(len(page.Receivables))+bfAll["contracts"]),
		ActiveValueUGX: bfAll["active_value_ugx"],
	}
	if page.Totals.ActiveValueUGX == 0 {
		page.Totals.ActiveValueUGX = liveContractValue
	}

	periods := make([]string, 0, len(periodSet))
	for p := range periodSet {
		periods = append(periods, p)
	}
	sort.Strings(periods)
	for _, p := range periods {
		page.Trend.Labels = append(page.Trend.Labels, arPeriodLabel(p))
		page.Trend.Balance = append(page.Trend.Balance, float64(trendBal[p])/1000.0)
		page.Trend.Collections = append(page.Trend.Collections, float64(trendCol[p])/1000.0)
	}

	return page, nil
}

func (h *Handler) receivables(w http.ResponseWriter, r *http.Request) {
	page, err := h.loadReceivables(r.Context())
	if err != nil {
		slog.Error("load receivables failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not load receivables.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *Handler) recordReceivablePayment(w http.ResponseWriter, r *http.Request) {
	u := identity.UserFrom(r.Context())
	number := chi.URLParam(r, "number")
	var req struct {
		AmountUGX int64  `json:"amount_ugx"`
		Method    string `json:"method"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid request body.")
		return
	}
	if req.AmountUGX <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Enter an amount above zero.")
		return
	}
	meta, ok := arAllowedMethods[req.Method]
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Choose a valid payment method.")
		return
	}

	var updated ReceivableDTO
	now := h.now().In(eat)
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var (
			recID         int64
			institution   string
			plan          string
			contractValue int64
			invoiced      int64
			paid          int64
			oldestDue     time.Time
			contactEmail  string
		)
		err := tx.QueryRow(r.Context(), `
			SELECT id, institution, plan, contract_value_ugx, invoiced_ugx, paid_ugx, oldest_due, contact_email
			FROM maple_receivables
			WHERE contract_number = $1
			FOR UPDATE`, number).
			Scan(&recID, &institution, &plan, &contractValue, &invoiced, &paid, &oldestDue, &contactEmail)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return err
		}
		bal := max(int64(0), invoiced-paid)
		if req.AmountUGX > bal {
			return fmt.Errorf("bad_request: That is more than the balance of %s.", arFormatUGX(bal))
		}
		newPaid := paid + req.AmountUGX
		if _, err := tx.Exec(r.Context(), `
			UPDATE maple_receivables SET paid_ugx = $2, updated_at = now() WHERE id = $1`, recID, newPaid); err != nil {
			return err
		}
		// Any open commitment satisfied by this collection is marked kept.
		if _, err := tx.Exec(r.Context(), `
			UPDATE maple_ar_commitments SET kept = true
			WHERE receivable_id = $1 AND NOT kept AND amount_ugx <= $2`, recID, req.AmountUGX); err != nil {
			return err
		}
		text := fmt.Sprintf("Payment received: %s – %s", arFormatUGX(req.AmountUGX), institution)
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO maple_ar_activity (receivable_id, kind, text, by_user_id, at)
			VALUES ($1, 'payment', $2, $3, $4)`, recID, text, u.ID, now); err != nil {
			return err
		}
		ref := arPaymentRef()
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO maple_payments (
				reference, at, customer, customer_kind, customer_ref, email, type,
				provider, gateway, gateway_ref, method, amount_ugx, status, recorded_by
			) VALUES (
				$1, $2, $3, 'Institution', $4, $5, 'Manual Payment',
				$6, 'ar_collection', $7, $8, $9, 'Successful', $10
			)`, ref, now, institution, number, contactEmail,
			meta.provider, ref, meta.method, req.AmountUGX, u.ID); err != nil {
			return err
		}

		updated = ReceivableDTO{
			ID: number, Institution: institution, Plan: plan,
			ContractValue: contractValue, Invoiced: invoiced, Paid: newPaid,
			OldestDue: oldestDue.Format("2006-01-02"),
		}
		return nil
	})
	if errors.Is(err, errNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Receivable not found.")
		return
	}
	if err != nil && strings.HasPrefix(err.Error(), "bad_request: ") {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", strings.TrimPrefix(err.Error(), "bad_request: "))
		return
	}
	if err != nil {
		slog.Error("record receivable payment failed", "number", number, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not record payment.")
		return
	}
	page, err := h.loadReceivables(r.Context())
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload receivables.")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"receivable": updated, "page": page})
}

func (h *Handler) promiseReceivable(w http.ResponseWriter, r *http.Request) {
	u := identity.UserFrom(r.Context())
	number := chi.URLParam(r, "number")
	var req struct {
		AmountUGX int64  `json:"amount_ugx"`
		Due       string `json:"due"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid request body.")
		return
	}
	if req.AmountUGX <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Enter the amount promised.")
		return
	}
	dueDate, err := time.Parse("2006-01-02", strings.TrimSpace(req.Due))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Enter a valid promised date (YYYY-MM-DD).")
		return
	}
	now := h.now().In(eat)
	todayDate := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	if !dueDate.After(todayDate) {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "The promised date must be in the future.")
		return
	}

	var created CommitmentDTO
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var (
			recID       int64
			institution string
			invoiced    int64
			paid        int64
		)
		err := tx.QueryRow(r.Context(), `
			SELECT id, institution, invoiced_ugx, paid_ugx
			FROM maple_receivables
			WHERE contract_number = $1
			FOR UPDATE`, number).Scan(&recID, &institution, &invoiced, &paid)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return err
		}
		bal := max(int64(0), invoiced-paid)
		if req.AmountUGX > bal {
			return fmt.Errorf("bad_request: The promise is more than the balance of %s.", arFormatUGX(bal))
		}
		if _, err := tx.Exec(r.Context(), `
			DELETE FROM maple_ar_commitments WHERE receivable_id = $1 AND NOT kept`, recID); err != nil {
			return err
		}
		code := fmt.Sprintf("%s-%s", number, dueDate.Format("2006-01-02"))
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO maple_ar_commitments (code, receivable_id, amount_ugx, due_on, kept, broken_before, created_by)
			VALUES ($1, $2, $3, $4, false, false, $5)
			ON CONFLICT (code) DO UPDATE SET amount_ugx = EXCLUDED.amount_ugx, kept = false`,
			code, recID, req.AmountUGX, dueDate, u.ID); err != nil {
			return err
		}
		text := fmt.Sprintf("Payment promise: %s – %s", arFormatUGX(req.AmountUGX), institution)
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO maple_ar_activity (receivable_id, kind, text, by_user_id, at)
			VALUES ($1, 'promise', $2, $3, $4)`, recID, text, u.ID, now); err != nil {
			return err
		}
		created = CommitmentDTO{
			ID: code, Receivable: number, Amount: req.AmountUGX, Due: dueDate.Format("2006-01-02"),
		}
		return nil
	})
	if errors.Is(err, errNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Receivable not found.")
		return
	}
	if err != nil && strings.HasPrefix(err.Error(), "bad_request: ") {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", strings.TrimPrefix(err.Error(), "bad_request: "))
		return
	}
	if err != nil {
		slog.Error("save commitment failed", "number", number, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not save promise to pay.")
		return
	}
	page, err := h.loadReceivables(r.Context())
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload receivables.")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"commitment": created, "page": page})
}

func (h *Handler) remindReceivable(w http.ResponseWriter, r *http.Request) {
	u := identity.UserFrom(r.Context())
	number := chi.URLParam(r, "number")
	var req struct {
		Channel string `json:"channel"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid request body.")
		return
	}
	if !arAllowedChannels[req.Channel] {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Choose Email + SMS, Email, or SMS.")
		return
	}
	now := h.now().In(eat)
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var recID int64
		var institution string
		var invoiced, paid int64
		err := tx.QueryRow(r.Context(), `
			SELECT id, institution, invoiced_ugx, paid_ugx FROM maple_receivables WHERE contract_number = $1`, number).
			Scan(&recID, &institution, &invoiced, &paid)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return err
		}
		bal := max(int64(0), invoiced-paid)
		if bal <= 0 {
			return fmt.Errorf("bad_request: %s has no balance owing.", institution)
		}
		text := fmt.Sprintf("Reminder sent: %s – %s", arFormatUGX(bal), institution)
		_, err = tx.Exec(r.Context(), `
			INSERT INTO maple_ar_activity (receivable_id, kind, text, by_user_id, at)
			VALUES ($1, 'reminder', $2, $3, $4)`, recID, text, u.ID, now)
		return err
	})
	if errors.Is(err, errNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Receivable not found.")
		return
	}
	if err != nil && strings.HasPrefix(err.Error(), "bad_request: ") {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", strings.TrimPrefix(err.Error(), "bad_request: "))
		return
	}
	if err != nil {
		slog.Error("remind receivable failed", "number", number, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not send reminder.")
		return
	}
	page, err := h.loadReceivables(r.Context())
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload receivables.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"page": page})
}

func (h *Handler) followupReceivable(w http.ResponseWriter, r *http.Request) {
	u := identity.UserFrom(r.Context())
	number := chi.URLParam(r, "number")
	now := h.now().In(eat)
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var recID int64
		var institution string
		err := tx.QueryRow(r.Context(), `
			SELECT id, institution FROM maple_receivables WHERE contract_number = $1`, number).
			Scan(&recID, &institution)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return err
		}
		text := fmt.Sprintf("Follow-up call logged: %s", institution)
		_, err = tx.Exec(r.Context(), `
			INSERT INTO maple_ar_activity (receivable_id, kind, text, by_user_id, at)
			VALUES ($1, 'followup', $2, $3, $4)`, recID, text, u.ID, now)
		return err
	})
	if errors.Is(err, errNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Receivable not found.")
		return
	}
	if err != nil {
		slog.Error("followup receivable failed", "number", number, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not log follow-up.")
		return
	}
	page, err := h.loadReceivables(r.Context())
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload receivables.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"page": page})
}

var errNotFound = errors.New("not found")
