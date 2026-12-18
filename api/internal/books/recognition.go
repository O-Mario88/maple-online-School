// Maple Command › Finance › Revenue Recognition & Deferred Revenue (GET /api/v1/command/revenue-recognition/):
// recognition schedules, deferred vs earned revenue roll-forward, configurable recognition rules,
// and live actions (cancel & reverse unearned, mark service delivered, update rules) backed by Postgres.
package books

import (
	"context"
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

const recognitionPath = "/api/v1/command/revenue-recognition/"

type RecognitionItemDTO struct {
	ID        string `json:"id"`
	Customer  string `json:"customer"`
	Ref       string `json:"ref"`
	Type      string `json:"type"`
	Total     int64  `json:"total"`
	Cash      int64  `json:"cash"`
	Method    string `json:"method"`
	Start     string `json:"start"`
	Periods   int    `json:"periods"`
	Delivered bool   `json:"delivered,omitempty"`
	Cancelled string `json:"cancelled,omitempty"`
	PhotoURL  string `json:"photo_url,omitempty"`
}

type RecognitionRulesDTO struct {
	Subscriptions string `json:"subscriptions"`
	Courses       string `json:"courses"`
	Commissions   string `json:"commissions"`
}

type RecognitionTotalsDTO struct {
	Cash        int64 `json:"cash"`
	Earned      int64 `json:"earned"`
	Deferred    int64 `json:"deferred"`
	Month       int64 `json:"month"`
	Adjustments int64 `json:"adjustments"`
	Records     int64 `json:"records"`
}

type RecognitionPositionDTO struct {
	Opening       int64 `json:"opening"`
	Prepayments   int64 `json:"prepayments"`
	Recognized    int64 `json:"recognized"`
	Cancellations int64 `json:"cancellations"`
}

type RecognitionTrendDTO struct {
	Labels   []string  `json:"labels"`
	Cash     []float64 `json:"cash"`
	Earned   []float64 `json:"earned"`
	Deferred []float64 `json:"deferred"`
}

type RecognitionUpcomingDTO struct {
	Date   string `json:"date"`
	Amount int64  `json:"amount"`
}

// RecognitionLastYearDTO holds last year's cash and earned revenue to the same day, brought
// forward as "previous:<measure>"; the YTD tiles' changes come from it.
type RecognitionLastYearDTO struct {
	Cash   int64 `json:"cash"`
	Earned int64 `json:"earned"`
}

type RecognitionPage struct {
	Today    string                   `json:"today"`
	Items    []RecognitionItemDTO     `json:"items"`
	Rules    RecognitionRulesDTO      `json:"rules"`
	Totals   RecognitionTotalsDTO     `json:"totals"`
	Position RecognitionPositionDTO   `json:"position"`
	Trend    RecognitionTrendDTO      `json:"trend"`
	Upcoming []RecognitionUpcomingDTO `json:"upcoming"`
	LastYear RecognitionLastYearDTO   `json:"last_year"`
}

var allowedRecRules = map[string]bool{
	"Straight-line over contract": true,
	"Over access period":          true,
	"At service delivery":         true,
}

func recMonthsSince(start, asOf time.Time) int {
	lastDay := time.Date(asOf.Year(), asOf.Month()+1, 0, 0, 0, 0, 0, time.UTC).Day()
	n := (asOf.Year()-start.Year())*12 + int(asOf.Month()-start.Month())
	if asOf.Day() == lastDay {
		n++
	}
	if n < 0 {
		return 0
	}
	return n
}

func evalRecItem(method string, total int64, start time.Time, periods int, delivered bool, cancelled *time.Time, asOf time.Time) (earned, deferred, reversed int64) {
	evalAt := asOf
	if cancelled != nil {
		evalAt = *cancelled
	}
	switch method {
	case "delivery":
		if delivered {
			earned = total
		}
	case "straight":
		done := min(periods, recMonthsSince(start, evalAt))
		earned = int64(math.Round(float64(total*int64(done)) / float64(periods)))
	default:
		weeks := int(math.Floor(evalAt.Sub(start).Hours() / (24 * 7)))
		done := max(0, min(periods, weeks))
		earned = int64(math.Round(float64(total*int64(done)) / float64(periods)))
	}
	if cancelled != nil {
		return earned, 0, total - earned
	}
	return earned, total - earned, 0
}

func upcomingDateLabel(period string) string {
	t, err := time.Parse("2006-01", period)
	if err != nil {
		return period
	}
	return t.Format("Jan 2, 2006")
}

func (h *Handler) loadRecognition(ctx context.Context) (RecognitionPage, error) {
	now := h.now().In(eat)
	today := now.Format("2006-01-02")
	todayDate := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)

	page := RecognitionPage{
		Today: today,
		Items: []RecognitionItemDTO{},
		Rules: RecognitionRulesDTO{
			Subscriptions: "Straight-line over contract",
			Courses:       "Over access period",
			Commissions:   "At service delivery",
		},
		Trend: RecognitionTrendDTO{
			Labels:   []string{},
			Cash:     []float64{},
			Earned:   []float64{},
			Deferred: []float64{},
		},
		Upcoming: []RecognitionUpcomingDTO{},
	}

	rows, err := h.pool.Query(ctx, `
		SELECT code, customer, customer_ref, revenue_type, total_ugx, cash_ugx,
		       method, start_on, periods, delivered, cancelled_on, photo_key
		FROM maple_recognition_items
		ORDER BY position ASC, id ASC`)
	if err != nil {
		return page, fmt.Errorf("load recognition items: %w", err)
	}
	defer rows.Close()

	var liveEarned, liveDeferred, liveReversed int64
	for rows.Next() {
		var (
			it        RecognitionItemDTO
			startOn   time.Time
			cancelled *time.Time
			photoKey  string
		)
		if err := rows.Scan(
			&it.ID, &it.Customer, &it.Ref, &it.Type, &it.Total, &it.Cash,
			&it.Method, &startOn, &it.Periods, &it.Delivered, &cancelled, &photoKey,
		); err != nil {
			return page, fmt.Errorf("scan recognition item: %w", err)
		}
		it.Start = startOn.Format("2006-01-02")
		if cancelled != nil {
			it.Cancelled = cancelled.Format("2006-01-02")
		}
		if photoKey != "" {
			it.PhotoURL = "/api/v1/site/assets/" + photoKey
		}
		page.Items = append(page.Items, it)

		e, d, rev := evalRecItem(it.Method, it.Total, startOn, it.Periods, it.Delivered, cancelled, todayDate)
		liveEarned += e
		liveDeferred += d
		liveReversed += rev
	}
	if err := rows.Err(); err != nil {
		return page, err
	}

	var rSub, rCourse, rComm string
	err = h.pool.QueryRow(ctx, `SELECT subscriptions, courses, commissions FROM maple_recognition_rules WHERE id = 1`).
		Scan(&rSub, &rCourse, &rComm)
	if err == nil {
		page.Rules = RecognitionRulesDTO{Subscriptions: rSub, Courses: rCourse, Commissions: rComm}
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return page, fmt.Errorf("load recognition rules: %w", err)
	}

	bfRows, err := h.pool.Query(ctx, `
		SELECT measure, period, amount
		FROM maple_brought_forward
		WHERE page = 'recognition'`)
	if err != nil {
		return page, fmt.Errorf("load recognition brought forward: %w", err)
	}
	defer bfRows.Close()

	bfAll := map[string]int64{}
	trendCash := map[string]int64{}
	trendEarned := map[string]int64{}
	trendDeferred := map[string]int64{}
	trendPeriods := map[string]bool{}
	upcomingMap := map[string]int64{}
	for bfRows.Next() {
		var measure, period string
		var amt int64
		if err := bfRows.Scan(&measure, &period, &amt); err != nil {
			return page, fmt.Errorf("scan recognition brought forward: %w", err)
		}
		switch {
		case period == "all":
			bfAll[measure] = amt
		case measure == "trend_cash":
			trendCash[period] = amt
			trendPeriods[period] = true
		case measure == "trend_earned":
			trendEarned[period] = amt
			trendPeriods[period] = true
		case measure == "trend_deferred":
			trendDeferred[period] = amt
			trendPeriods[period] = true
		case measure == "upcoming":
			upcomingMap[period] = amt
		}
	}
	if err := bfRows.Err(); err != nil {
		return page, err
	}

	page.Totals = RecognitionTotalsDTO{
		Cash:        max(int64(0), bfAll["cash"]),
		Earned:      max(int64(0), liveEarned+bfAll["earned"]),
		Deferred:    max(int64(0), liveDeferred+bfAll["deferred"]),
		Month:       max(int64(0), bfAll["month"]),
		Adjustments: max(int64(0), liveReversed+bfAll["adjustments"]),
		Records:     max(int64(0), int64(len(page.Items))+bfAll["records"]),
	}
	page.LastYear = RecognitionLastYearDTO{Cash: bfAll["previous:cash"], Earned: bfAll["previous:earned"]}
	page.Position = RecognitionPositionDTO{
		Opening:       max(int64(0), bfAll["pos_opening"]),
		Prepayments:   max(int64(0), bfAll["pos_prepayments"]),
		Recognized:    max(int64(0), liveEarned+bfAll["pos_recognized"]),
		Cancellations: max(int64(0), liveReversed+bfAll["pos_cancellations"]),
	}

	periods := make([]string, 0, len(trendPeriods))
	for p := range trendPeriods {
		periods = append(periods, p)
	}
	sort.Strings(periods)
	for _, p := range periods {
		page.Trend.Labels = append(page.Trend.Labels, arPeriodLabel(p))
		page.Trend.Cash = append(page.Trend.Cash, float64(trendCash[p]))
		page.Trend.Earned = append(page.Trend.Earned, float64(trendEarned[p]))
		page.Trend.Deferred = append(page.Trend.Deferred, float64(trendDeferred[p]))
	}

	upPeriods := make([]string, 0, len(upcomingMap))
	for p := range upcomingMap {
		upPeriods = append(upPeriods, p)
	}
	sort.Strings(upPeriods)
	for _, p := range upPeriods {
		page.Upcoming = append(page.Upcoming, RecognitionUpcomingDTO{
			Date:   upcomingDateLabel(p),
			Amount: upcomingMap[p],
		})
	}

	return page, nil
}

func (h *Handler) recognition(w http.ResponseWriter, r *http.Request) {
	page, err := h.loadRecognition(r.Context())
	if err != nil {
		slog.Error("load recognition failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not load revenue recognition.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *Handler) cancelRecognitionItem(w http.ResponseWriter, r *http.Request) {
	u := identity.UserFrom(r.Context())
	code := chi.URLParam(r, "code")
	var req struct {
		Reason string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid request body.")
		return
	}
	reason := strings.TrimSpace(req.Reason)
	if reason == "" {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Give the reason for the cancellation; it goes on the audit trail.")
		return
	}
	if len(reason) > 300 {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Cancellation reason must be 300 characters or fewer.")
		return
	}

	now := h.now().In(eat)
	todayDate := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)

	var (
		updated  RecognitionItemDTO
		earned   int64
		reversed int64
	)
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var (
			itemID    int64
			startOn   time.Time
			cancelled *time.Time
			photoKey  string
		)
		err := tx.QueryRow(r.Context(), `
			SELECT id, code, customer, customer_ref, revenue_type, total_ugx, cash_ugx,
			       method, start_on, periods, delivered, cancelled_on, photo_key
			FROM maple_recognition_items
			WHERE code = $1
			FOR UPDATE`, code).
			Scan(&itemID, &updated.ID, &updated.Customer, &updated.Ref, &updated.Type, &updated.Total, &updated.Cash,
				&updated.Method, &startOn, &updated.Periods, &updated.Delivered, &cancelled, &photoKey)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return err
		}
		if cancelled != nil {
			return fmt.Errorf("conflict: %s is already cancelled.", code)
		}
		if updated.Method == "delivery" {
			return fmt.Errorf("bad_request: Delivery commissions cannot be cancelled as deferred schedules.")
		}
		earned, _, reversed = evalRecItem(updated.Method, updated.Total, startOn, updated.Periods, updated.Delivered, &todayDate, todayDate)
		if _, err := tx.Exec(r.Context(), `
			UPDATE maple_recognition_items
			SET cancelled_on = $2, cancel_reason = $3, updated_at = now()
			WHERE id = $1`, itemID, todayDate, reason); err != nil {
			return err
		}
		detail := fmt.Sprintf("%s cancelled: %s (%s earned, %s reversed)", code, reason, arFormatUGX(earned), arFormatUGX(reversed))
		if len(detail) > 300 {
			detail = detail[:300]
		}
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO maple_recognition_events (item_id, kind, detail, by_user_id, at)
			VALUES ($1, 'cancelled', $2, $3, $4)`, itemID, detail, u.ID, now); err != nil {
			return err
		}
		updated.Start = startOn.Format("2006-01-02")
		updated.Cancelled = todayDate.Format("2006-01-02")
		if photoKey != "" {
			updated.PhotoURL = "/api/v1/site/assets/" + photoKey
		}
		return nil
	})
	if errors.Is(err, errNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Recognition schedule not found.")
		return
	}
	if err != nil && strings.HasPrefix(err.Error(), "conflict: ") {
		httpx.WriteError(w, http.StatusConflict, "conflict", strings.TrimPrefix(err.Error(), "conflict: "))
		return
	}
	if err != nil && strings.HasPrefix(err.Error(), "bad_request: ") {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", strings.TrimPrefix(err.Error(), "bad_request: "))
		return
	}
	if err != nil {
		slog.Error("cancel recognition item failed", "code", code, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not cancel schedule.")
		return
	}
	page, err := h.loadRecognition(r.Context())
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload revenue recognition.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"item":     updated,
		"earned":   earned,
		"reversed": reversed,
		"page":     page,
	})
}

func (h *Handler) deliverRecognitionItem(w http.ResponseWriter, r *http.Request) {
	u := identity.UserFrom(r.Context())
	code := chi.URLParam(r, "code")
	now := h.now().In(eat)

	var updated RecognitionItemDTO
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var (
			itemID    int64
			startOn   time.Time
			cancelled *time.Time
			photoKey  string
		)
		err := tx.QueryRow(r.Context(), `
			SELECT id, code, customer, customer_ref, revenue_type, total_ugx, cash_ugx,
			       method, start_on, periods, delivered, cancelled_on, photo_key
			FROM maple_recognition_items
			WHERE code = $1
			FOR UPDATE`, code).
			Scan(&itemID, &updated.ID, &updated.Customer, &updated.Ref, &updated.Type, &updated.Total, &updated.Cash,
				&updated.Method, &startOn, &updated.Periods, &updated.Delivered, &cancelled, &photoKey)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return err
		}
		if updated.Method != "delivery" {
			return fmt.Errorf("bad_request: Only delivery-based items can be marked delivered.")
		}
		if updated.Delivered {
			return fmt.Errorf("conflict: %s is already marked delivered.", code)
		}
		if _, err := tx.Exec(r.Context(), `
			UPDATE maple_recognition_items SET delivered = true, updated_at = now() WHERE id = $1`, itemID); err != nil {
			return err
		}
		detail := fmt.Sprintf("%s marked delivered (%s recognised)", code, arFormatUGX(updated.Total))
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO maple_recognition_events (item_id, kind, detail, by_user_id, at)
			VALUES ($1, 'delivered', $2, $3, $4)`, itemID, detail, u.ID, now); err != nil {
			return err
		}
		updated.Delivered = true
		updated.Start = startOn.Format("2006-01-02")
		if cancelled != nil {
			updated.Cancelled = cancelled.Format("2006-01-02")
		}
		if photoKey != "" {
			updated.PhotoURL = "/api/v1/site/assets/" + photoKey
		}
		return nil
	})
	if errors.Is(err, errNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Recognition schedule not found.")
		return
	}
	if err != nil && strings.HasPrefix(err.Error(), "conflict: ") {
		httpx.WriteError(w, http.StatusConflict, "conflict", strings.TrimPrefix(err.Error(), "conflict: "))
		return
	}
	if err != nil && strings.HasPrefix(err.Error(), "bad_request: ") {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", strings.TrimPrefix(err.Error(), "bad_request: "))
		return
	}
	if err != nil {
		slog.Error("deliver recognition item failed", "code", code, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not mark item delivered.")
		return
	}
	page, err := h.loadRecognition(r.Context())
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload revenue recognition.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"item": updated, "page": page})
}

func (h *Handler) updateRecognitionRules(w http.ResponseWriter, r *http.Request) {
	u := identity.UserFrom(r.Context())
	var req RecognitionRulesDTO
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid request body.")
		return
	}
	if !allowedRecRules[req.Subscriptions] || !allowedRecRules[req.Courses] || !allowedRecRules[req.Commissions] {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Choose a valid recognition rule for each revenue type.")
		return
	}

	now := h.now().In(eat)
	changed := 0
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		cur := RecognitionRulesDTO{
			Subscriptions: "Straight-line over contract",
			Courses:       "Over access period",
			Commissions:   "At service delivery",
		}
		err := tx.QueryRow(r.Context(), `SELECT subscriptions, courses, commissions FROM maple_recognition_rules WHERE id = 1`).
			Scan(&cur.Subscriptions, &cur.Courses, &cur.Commissions)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if cur.Subscriptions != req.Subscriptions {
			changed++
		}
		if cur.Courses != req.Courses {
			changed++
		}
		if cur.Commissions != req.Commissions {
			changed++
		}
		_, err = tx.Exec(r.Context(), `
			INSERT INTO maple_recognition_rules (id, subscriptions, courses, commissions, updated_by, updated_at)
			VALUES (1, $1, $2, $3, $4, $5)
			ON CONFLICT (id) DO UPDATE SET
				subscriptions = EXCLUDED.subscriptions,
				courses = EXCLUDED.courses,
				commissions = EXCLUDED.commissions,
				updated_by = EXCLUDED.updated_by,
				updated_at = EXCLUDED.updated_at`,
			req.Subscriptions, req.Courses, req.Commissions, u.ID, now)
		if err != nil {
			return err
		}
		if changed > 0 {
			detail := fmt.Sprintf("Recognition rules updated (%d changed): sub=%s, access=%s, comm=%s", changed, req.Subscriptions, req.Courses, req.Commissions)
			if len(detail) > 300 {
				detail = detail[:300]
			}
			_, err = tx.Exec(r.Context(), `
				INSERT INTO maple_recognition_events (kind, detail, by_user_id, at)
				VALUES ('rules_updated', $1, $2, $3)`, detail, u.ID, now)
			return err
		}
		return nil
	})
	if err != nil {
		slog.Error("update recognition rules failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not update recognition rules.")
		return
	}
	page, err := h.loadRecognition(r.Context())
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload revenue recognition.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"changed": changed, "rules": req, "page": page})
}
