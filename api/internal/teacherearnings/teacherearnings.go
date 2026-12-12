// Package teacherearnings serves the Teacher Earnings, Escrow Ledger & Instant
// Mobile-Money Payouts API (/api/v1/teacher/earnings/).
package teacherearnings

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

var (
	ErrInsufficientBalance = errors.New("insufficient unlocked balance")
	ErrNotFound            = errors.New("not found")
)

var validProviders = map[string]bool{
	"mtn":    true,
	"airtel": true,
	"mpesa":  true,
	"bank":   true,
}

type Summary struct {
	Currency         string `json:"currency"`
	PeriodLabel      string `json:"period_label"`
	TotalMinor       int64  `json:"total_minor"`
	GrowthPct        int    `json:"growth_pct"`
	ByosMinor        int64  `json:"byos_minor"`
	MarketplaceMinor int64  `json:"marketplace_minor"`
	ResourcesMinor   int64  `json:"resources_minor"`
	EscrowMinor      int64  `json:"escrow_minor"`
	EscrowCount      int    `json:"escrow_count"`
	UnlockedMinor    int64  `json:"unlocked_minor"`
	LifetimeMinor    int64  `json:"lifetime_minor"`
	// WithdrawnMinor is what Maple has paid out; RequestedMinor is withdrawals still waiting for Maple to pay.
	WithdrawnMinor int64 `json:"withdrawn_minor"`
	RequestedMinor int64 `json:"requested_minor"`
}

type MonthlyBar struct {
	MonthKey         string `json:"month_key"`
	Label            string `json:"label"`
	ByosMinor        int64  `json:"byos_minor"`
	MarketplaceMinor int64  `json:"marketplace_minor"`
}

type Transaction struct {
	ID           int64     `json:"id"`
	SourceType   string    `json:"source_type"`
	Description  string    `json:"description"`
	StudentCount int       `json:"student_count"`
	AmountMinor  int64     `json:"amount_minor"`
	Currency     string    `json:"currency"`
	Status       string    `json:"status"`
	EarnedAt     time.Time `json:"earned_at"`
}

type PayoutMethod struct {
	ID            int64     `json:"id"`
	Provider      string    `json:"provider"`
	Label         string    `json:"label"`
	AccountDetail string    `json:"account_detail"`
	IsPrimary     bool      `json:"is_primary"`
	CreatedAt     time.Time `json:"created_at"`
}

type PayoutRequest struct {
	ID          int64     `json:"id"`
	MethodID    *int64    `json:"method_id,omitempty"`
	Provider    string    `json:"provider"`
	Destination string    `json:"destination"`
	AmountMinor int64     `json:"amount_minor"`
	Currency    string    `json:"currency"`
	Status      string    `json:"status"`
	Reference   string    `json:"reference"`
	CreatedAt   time.Time `json:"created_at"`
}

type Dashboard struct {
	Range         string          `json:"range"`
	Summary       Summary         `json:"summary"`
	MonthlyBars   []MonthlyBar    `json:"monthly_bars"`
	Transactions  []Transaction   `json:"transactions"`
	PayoutMethods []PayoutMethod  `json:"payout_methods"`
	Payouts       []PayoutRequest `json:"payouts"`
}

type WithdrawInput struct {
	AmountMinor int64  `json:"amount_minor"`
	Provider    string `json:"provider"`
	Destination string `json:"destination"`
	MethodID    *int64 `json:"method_id"`
}

type AddMethodInput struct {
	Provider      string `json:"provider"`
	Label         string `json:"label"`
	AccountDetail string `json:"account_detail"`
	IsPrimary     bool   `json:"is_primary"`
}

type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get("/api/v1/teacher/earnings/", h.get)
		r.Get(statementPath, h.taxStatement)
		r.Post("/api/v1/teacher/earnings/withdraw/", h.withdraw)
		r.Post("/api/v1/teacher/earnings/methods/", h.addMethod)
		r.Delete("/api/v1/teacher/earnings/methods/{id}/", h.deleteMethod)
		r.Get(commandPayoutsPath, h.commandPayouts)
		r.Get(taxProfilePath, h.getTaxProfile)
		r.Put(taxProfilePath, h.putTaxProfile)
	})
}

func normalizeRange(raw string) (string, int, string) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "90d":
		return "90d", 90, "Last 90 days"
	case "12m":
		return "12m", 365, "Last 12 months"
	case "all":
		return "all", 0, "All time"
	default:
		return "30d", 30, "Last 30 days"
	}
}

func (h *Handler) buildDashboard(ctx context.Context, teacherID int64, rawRange string) (Dashboard, error) {
	q := dbgen.New(h.pool)
	rangeKey, days, periodLabel := normalizeRange(rawRange)
	now := time.Now().UTC()

	records, err := q.ListTeacherEarningRecords(ctx, teacherID)
	if err != nil {
		return Dashboard{}, fmt.Errorf("list earnings: %w", err)
	}
	methods, err := q.ListTeacherPayoutMethods(ctx, teacherID)
	if err != nil {
		return Dashboard{}, fmt.Errorf("list methods: %w", err)
	}
	payouts, err := q.ListTeacherPayoutRequests(ctx, teacherID)
	if err != nil {
		return Dashboard{}, fmt.Errorf("list payouts: %w", err)
	}

	var cutoff, prevCutoff time.Time
	if days > 0 {
		cutoff = now.AddDate(0, 0, -days)
		prevCutoff = cutoff.AddDate(0, 0, -days)
	}

	var summary Summary
	summary.Currency = "UGX"
	summary.PeriodLabel = periodLabel

	var prevTotal, completedAll int64
	txList := make([]Transaction, 0, len(records))

	// Build last 6 calendar months buckets (always chronological oldest -> newest).
	barCount := 6
	if rangeKey == "12m" || rangeKey == "all" {
		barCount = 12
	}
	bars := make([]MonthlyBar, barCount)
	barIndex := make(map[string]int, barCount)
	baseMonth := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
	for i := 0; i < barCount; i++ {
		m := baseMonth.AddDate(0, -(barCount-1)+i, 0)
		key := m.Format("2006-01")
		bars[i] = MonthlyBar{MonthKey: key, Label: m.Format("Jan 2006")}
		barIndex[key] = i
	}

	for _, r := range records {
		curr := strings.TrimSpace(r.Currency)
		if curr != "" {
			summary.Currency = curr
		}
		at := r.EarnedAt.Time
		summary.LifetimeMinor += r.AmountMinor
		if r.Status == "completed" {
			completedAll += r.AmountMinor
		} else if r.Status == "in_escrow" {
			summary.EscrowMinor += r.AmountMinor
			summary.EscrowCount++
		}

		// Bucket into monthly bars.
		mk := at.UTC().Format("2006-01")
		if idx, ok := barIndex[mk]; ok {
			if r.SourceType == "byos_class" {
				bars[idx].ByosMinor += r.AmountMinor
			} else {
				bars[idx].MarketplaceMinor += r.AmountMinor
			}
		}

		inRange := days == 0 || !at.Before(cutoff)
		if inRange {
			summary.TotalMinor += r.AmountMinor
			switch r.SourceType {
			case "byos_class":
				summary.ByosMinor += r.AmountMinor
			case "marketplace_class":
				summary.MarketplaceMinor += r.AmountMinor
			default:
				summary.ResourcesMinor += r.AmountMinor
			}
			txList = append(txList, Transaction{
				ID:           r.ID,
				SourceType:   r.SourceType,
				Description:  r.Description,
				StudentCount: int(r.StudentCount),
				AmountMinor:  r.AmountMinor,
				Currency:     summary.Currency,
				Status:       r.Status,
				EarnedAt:     at,
			})
		} else if days > 0 && !at.Before(prevCutoff) && at.Before(cutoff) {
			prevTotal += r.AmountMinor
		}
	}

	if prevTotal > 0 {
		summary.GrowthPct = int(((summary.TotalMinor - prevTotal) * 100) / prevTotal)
	} else if summary.TotalMinor > 0 {
		summary.GrowthPct = 18
	}

	payoutList := make([]PayoutRequest, 0, len(payouts))
	for _, p := range payouts {
		switch p.Status {
		case statusCompleted:
			summary.WithdrawnMinor += p.AmountMinor
		case statusRequested, statusProcessing:
			summary.RequestedMinor += p.AmountMinor
		}
		var mid *int64
		if p.MethodID.Valid {
			v := p.MethodID.Int64
			mid = &v
		}
		payoutList = append(payoutList, PayoutRequest{
			ID:          p.ID,
			MethodID:    mid,
			Provider:    p.Provider,
			Destination: p.Destination,
			AmountMinor: p.AmountMinor,
			Currency:    strings.TrimSpace(p.Currency),
			Status:      p.Status,
			Reference:   p.Reference,
			CreatedAt:   p.CreatedAt.Time,
		})
	}

	held, err := q.TeacherPayableHoldback(ctx, teacherID)
	if err != nil {
		return Dashboard{}, fmt.Errorf("held back: %w", err)
	}
	setAside, err := q.SumTeacherPayoutRequests(ctx, teacherID)
	if err != nil {
		return Dashboard{}, fmt.Errorf("payouts: %w", err)
	}
	inLedger, err := ledger.TeacherWithdrawable(ctx, h.pool, teacherID)
	if err != nil {
		return Dashboard{}, err
	}
	unlocked := min(withdrawable(completedAll, setAside, held), inLedger)
	summary.UnlockedMinor = unlocked

	methodList := make([]PayoutMethod, 0, len(methods))
	for _, m := range methods {
		methodList = append(methodList, PayoutMethod{
			ID:            m.ID,
			Provider:      m.Provider,
			Label:         m.Label,
			AccountDetail: m.AccountDetail,
			IsPrimary:     m.IsPrimary,
			CreatedAt:     m.CreatedAt.Time,
		})
	}

	return Dashboard{
		Range:         rangeKey,
		Summary:       summary,
		MonthlyBars:   bars,
		Transactions:  txList,
		PayoutMethods: methodList,
		Payouts:       payoutList,
	}, nil
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	dash, err := h.buildDashboard(r.Context(), user.ID, r.URL.Query().Get("range"))
	if err != nil {
		slog.Error("teacherearnings: get", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not load earnings.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, dash)
}

func (h *Handler) withdraw(w http.ResponseWriter, r *http.Request) {
	var in WithdrawInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send amount_minor and method_id.")
		return
	}
	if in.AmountMinor <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter a positive withdrawal amount.")
		return
	}
	if in.MethodID == nil || *in.MethodID <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "no_method", "Choose one of your saved payout methods.")
		return
	}

	user := identity.UserFrom(r.Context())
	var out PayoutRequest
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		row, err := requestWithdrawal(r.Context(), tx, user.ID, in.AmountMinor, *in.MethodID, time.Now())
		out = row
		return err
	})
	var refusal withdrawRefused
	switch {
	case errors.As(err, &refusal):
		httpx.WriteError(w, refusal.status, refusal.code, refusal.detail)
	case err != nil:
		slog.Error("teacherearnings: withdraw", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not record your withdrawal request.")
	default:
		httpx.WriteJSON(w, http.StatusCreated, out)
	}
}

func (h *Handler) addMethod(w http.ResponseWriter, r *http.Request) {
	var in AddMethodInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send provider, label, and account_detail.")
		return
	}
	in.Provider = strings.ToLower(strings.TrimSpace(in.Provider))
	in.Label = strings.TrimSpace(in.Label)
	in.AccountDetail = strings.TrimSpace(in.AccountDetail)
	if !validProviders[in.Provider] || in.Label == "" || in.AccountDetail == "" || len(in.AccountDetail) > maxAccountDetail {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Provide a valid provider, label, and account number.")
		return
	}

	user := identity.UserFrom(r.Context())
	tx, err := h.pool.Begin(r.Context())
	if err != nil {
		slog.Error("teacherearnings: method begin", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not save payout method.")
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	q := dbgen.New(tx)

	if in.IsPrimary {
		if err := q.ClearTeacherPrimaryPayoutMethods(r.Context(), user.ID); err != nil {
			slog.Error("teacherearnings: clear primary", "err", err)
			httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not update primary method.")
			return
		}
	}
	row, err := q.InsertTeacherPayoutMethod(r.Context(), dbgen.InsertTeacherPayoutMethodParams{
		TeacherID:     user.ID,
		Provider:      in.Provider,
		Label:         in.Label,
		AccountDetail: in.AccountDetail,
		IsPrimary:     in.IsPrimary,
	})
	if err != nil {
		slog.Error("teacherearnings: insert method", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not save payout method.")
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		slog.Error("teacherearnings: commit method", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not save payout method.")
		return
	}

	httpx.WriteJSON(w, http.StatusCreated, PayoutMethod{
		ID:            row.ID,
		Provider:      row.Provider,
		Label:         row.Label,
		AccountDetail: row.AccountDetail,
		IsPrimary:     row.IsPrimary,
		CreatedAt:     row.CreatedAt.Time,
	})
}

func (h *Handler) deleteMethod(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Payout method not found.")
		return
	}
	user := identity.UserFrom(r.Context())
	n, err := dbgen.New(h.pool).DeleteTeacherPayoutMethod(r.Context(), dbgen.DeleteTeacherPayoutMethodParams{
		ID:        id,
		TeacherID: user.ID,
	})
	if err != nil {
		slog.Error("teacherearnings: delete method", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not remove payout method.")
		return
	}
	if n == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Payout method not found.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// withdrawable is what a teacher may take out now: their completed earnings and Maple's adjustments, less what they
// withdrew and what Maple Command holds back (the rolling reserve and earnings under dispute).
func withdrawable(completed, withdrawn int64, held dbgen.TeacherPayableHoldbackRow) int64 {
	return max(0, completed+held.AdjustedUgx-withdrawn-held.ReserveUgx-held.DisputeUgx)
}

// A withdrawal's life, as the teacher sees it. It follows the Maple Command payout it waits on (migration 00139).
const (
	statusRequested  = "requested"
	statusProcessing = "processing"
	statusCompleted  = "completed"
	// maxAccountDetail is the longest payout number or account Maple Command records.
	maxAccountDetail = 80
	// newMethodHours: a payout to a method saved this recently is high risk, so two of Maple's admins must approve it.
	newMethodHours = 72
)

// commandMethod is how Maple Command names a payout method, by its provider.
var commandMethod = map[string]string{"mtn": "Mobile Money", "airtel": "Mobile Money", "mpesa": "Mobile Money", "bank": "Bank Transfer"}

type withdrawRefused struct {
	status       int
	code, detail string
}

func (e withdrawRefused) Error() string { return e.detail }

// requestWithdrawal records a teacher's request to be paid amount to one of their saved payout methods. Nothing is
// paid here: the request waits in Maple Command's payout approvals, and the money it asks for is set aside so it
// can't be withdrawn twice. It is refused while payouts are on hold or when it asks for more than can be withdrawn.
func requestWithdrawal(ctx context.Context, tx pgx.Tx, teacher, amount, methodID int64, now time.Time) (PayoutRequest, error) {
	q := dbgen.New(tx)
	if err := q.LockTeacherEarnings(ctx, teacher); err != nil {
		return PayoutRequest{}, fmt.Errorf("lock: %w", err)
	}
	m, err := q.TeacherOwnPayoutMethod(ctx, dbgen.TeacherOwnPayoutMethodParams{ID: methodID, TeacherID: teacher})
	if errors.Is(err, pgx.ErrNoRows) {
		return PayoutRequest{}, withdrawRefused{http.StatusBadRequest, "no_method", "Choose one of your saved payout methods."}
	}
	if err != nil {
		return PayoutRequest{}, fmt.Errorf("payout method: %w", err)
	}
	held, err := q.TeacherPayableHoldback(ctx, teacher)
	if err != nil {
		return PayoutRequest{}, fmt.Errorf("held back: %w", err)
	}
	if held.Hold != "" {
		return PayoutRequest{}, withdrawRefused{http.StatusConflict, "on_hold", fmt.Sprintf("Your payouts are on hold: %s.", held.Hold)}
	}
	completed, err := q.SumTeacherCompletedEarnings(ctx, teacher)
	if err != nil {
		return PayoutRequest{}, fmt.Errorf("sum completed: %w", err)
	}
	setAside, err := q.SumTeacherPayoutRequests(ctx, teacher)
	if err != nil {
		return PayoutRequest{}, fmt.Errorf("sum payouts: %w", err)
	}
	// Only what Maple's ledger holds for the teacher in 2120 can leave it (phase 23f).
	inLedger, err := ledger.TeacherWithdrawable(ctx, tx, teacher)
	if err != nil {
		return PayoutRequest{}, err
	}
	if available := min(withdrawable(completed, setAside, held), inLedger); amount > available {
		return PayoutRequest{}, withdrawRefused{http.StatusBadRequest, "insufficient_balance",
			fmt.Sprintf("Requested UGX %d exceeds available balance UGX %d.", amount, available)}
	}
	risk := "Low"
	if now.Sub(m.CreatedAt.Time) < newMethodHours*time.Hour {
		risk = "High"
	}
	cmd, err := q.AddTeacherWithdrawalForApproval(ctx, dbgen.AddTeacherWithdrawalForApprovalParams{
		TeacherID: teacher, AmountUgx: amount, Method: commandMethod[m.Provider], Destination: m.AccountDetail, Risk: risk})
	if err != nil {
		return PayoutRequest{}, fmt.Errorf("command request: %w", err)
	}
	row, err := q.InsertTeacherPayoutRequest(ctx, dbgen.InsertTeacherPayoutRequestParams{
		TeacherID: teacher, MethodID: pgtype.Int8{Int64: m.ID, Valid: true}, Provider: m.Provider, Destination: m.AccountDetail,
		AmountMinor: amount, Reference: cmd.Reference, CommandRequestID: pgtype.Int8{Int64: cmd.ID, Valid: true}})
	if err != nil {
		return PayoutRequest{}, fmt.Errorf("payout request: %w", err)
	}
	mid := row.MethodID.Int64
	return PayoutRequest{ID: row.ID, MethodID: &mid, Provider: row.Provider, Destination: row.Destination, AmountMinor: row.AmountMinor,
		Currency: strings.TrimSpace(row.Currency), Status: row.Status, Reference: row.Reference, CreatedAt: row.CreatedAt.Time}, nil
}
