// Package learnerbilling serves the learner's Billing & Subscriptions hub (/learn/billing):
// study pass plans from access_plans, active subscription & scheduled downgrade, tutoring credit
// wallet & auto top-up rules, saved payment methods, and idempotent sandbox payments with receipts.
package learnerbilling

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"strings"
	"time"
	"unicode"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	prefix      = "/api/v1/learner/billing/"
	learnerRole = "student"
	dateLayout  = "2 Jan 2006"
	currency    = "UGX"
)

var kampala = time.FixedZone("EAT", 3*60*60)

var cycleSpec = map[string]struct {
	months int
	saving float64
	label  string
}{
	"monthly": {months: 1, saving: 0, label: "Monthly"},
	"term":    {months: 3, saving: 10, label: "Term (3 Months)"},
	"annual":  {months: 12, saving: 20, label: "Annual"},
}

var planRank = map[string]int{
	"basic":   0,
	"pro":     1,
	"premium": 2,
}

var defaultPacks = []CreditPack{
	{Credits: 5, Price: 25000},
	{Credits: 10, Price: 45000},
	{Credits: 20, Price: 80000},
}

// Hub is the JSON shape returned by GET /api/v1/learner/billing/.
type Hub struct {
	Learner   string       `json:"learner"`
	Today     string       `json:"today"`
	Sandbox   bool         `json:"sandbox"`
	Current   CurrentPlan  `json:"current"`
	Pending   *PendingPlan `json:"pending"`
	Plans     []Plan       `json:"plans"`
	Included  []string     `json:"included"`
	Credits   CreditsState `json:"credits"`
	Methods   []Method     `json:"methods"`
	Purchases []Purchase   `json:"purchases"`
	SpendBars []SpendBar   `json:"spend_bars"`
	Referral  Referral     `json:"referral"`
}

type CurrentPlan struct {
	Plan      string `json:"plan"`
	Cycle     string `json:"cycle"`
	Renews    string `json:"renews"`
	AutoRenew bool   `json:"auto_renew"`
}

type PendingPlan struct {
	Plan  string `json:"plan"`
	Cycle string `json:"cycle"`
}

type PlanFeature struct {
	Label string `json:"label"`
	On    bool   `json:"on"`
}

type Plan struct {
	ID       string        `json:"id"`
	Name     string        `json:"name"`
	Title    string        `json:"title"`
	Monthly  int64         `json:"monthly"`
	Blurb    string        `json:"blurb"`
	Long     string        `json:"long"`
	Popular  bool          `json:"popular"`
	Features []PlanFeature `json:"features"`
}

type CreditPack struct {
	Credits int   `json:"credits"`
	Price   int64 `json:"price"`
}

type AutoTopUp struct {
	On    bool `json:"on"`
	Below int  `json:"below"`
	Add   int  `json:"add"`
}

type CreditsState struct {
	Balance       int          `json:"balance"`
	UsedThisMonth int          `json:"used_this_month"`
	Packs         []CreditPack `json:"packs"`
	Auto          AutoTopUp    `json:"auto"`
}

type Method struct {
	ID      string `json:"id"`
	Kind    string `json:"kind"`
	Label   string `json:"label"`
	Sub     string `json:"sub"`
	Primary bool   `json:"primary"`
}

type Purchase struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	Category string `json:"category"`
	Amount   int64  `json:"amount"`
	Date     string `json:"date"`
	Method   string `json:"method"`
	IconKey  string `json:"icon_key"`
}

type SpendBar struct {
	Label   string `json:"label"`
	Pass    int64  `json:"pass"`
	Credits int64  `json:"credits"`
}

type Referral struct {
	Reward int64  `json:"reward"`
	Code   string `json:"code"`
}

// Handler serves /api/v1/learner/billing/ endpoints.
type Handler struct {
	pool    *pgxpool.Pool
	require func(http.Handler) http.Handler
	sandbox bool
}

func NewHandler(pool *pgxpool.Pool, require func(http.Handler) http.Handler, sandbox bool) *Handler {
	return &Handler{pool: pool, require: require, sandbox: sandbox}
}

func (h *Handler) Mount(r chi.Router) {
	r.Route(prefix, func(r chi.Router) {
		r.Use(h.require)
		r.Get("/", h.getHub)
		r.Post("/payments/", h.createPayment)
		r.Post("/plan-switch/", h.scheduleSwitch)
		r.Patch("/preferences/", h.patchPreferences)
		r.Post("/methods/", h.addMethod)
		r.Post("/methods/{id}/primary/", h.setPrimaryMethod)
		r.Delete("/methods/{id}/", h.deleteMethod)
	})
}

func learnerOnly(w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	u := identity.UserFrom(r.Context())
	if u.ID == 0 {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Authentication required.")
		return identity.User{}, false
	}
	if u.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only learners can access learner billing.")
		return identity.User{}, false
	}
	return u, true
}

func firstNameOf(full string) string {
	fields := strings.Fields(strings.TrimSpace(full))
	if len(fields) == 0 {
		return "Learner"
	}
	return fields[0]
}

func defaultReferralCode(full string) string {
	var b strings.Builder
	for _, r := range strings.ToUpper(firstNameOf(full)) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		}
	}
	base := b.String()
	if base == "" {
		base = "MAPLE"
	}
	if len(base) > 12 {
		base = base[:12]
	}
	return base + "-10K"
}

func planMeta(id, name, blurb string) (title, long string, features []PlanFeature) {
	switch id {
	case "basic":
		return "Maple Basic",
			"Recorded lessons, past papers, the digital library and flashcards, with no ads.",
			[]PlanFeature{
				{Label: "Recorded lessons", On: true},
				{Label: "Past papers", On: true},
				{Label: "Digital library", On: true},
				{Label: "No ads", On: true},
				{Label: "Live classes", On: false},
				{Label: "Step-by-step solutions", On: false},
				{Label: "Private tutor", On: false},
			}
	case "pro":
		return "Maple Pro Study Pass",
			"Everything in Basic, plus live classes, assignments and step-by-step past paper solutions (without the video explainer).",
			[]PlanFeature{
				{Label: "All Basic features", On: true},
				{Label: "Live classes", On: true},
				{Label: "Step-by-step solutions", On: true},
				{Label: "Assignments & feedback", On: true},
				{Label: "Video explainers", On: false},
				{Label: "Private tutor", On: false},
				{Label: "Projects & study squads", On: false},
			}
	case "premium":
		return "Maple Premium + Tutoring",
			"Everything in Pro, plus your own private tutor, question interpretation video explainers, projects and study squads.",
			[]PlanFeature{
				{Label: "All Pro features", On: true},
				{Label: "Private tutor", On: true},
				{Label: "Step-by-step solutions", On: true},
				{Label: "Question video explainers", On: true},
				{Label: "Projects & study squads", On: true},
				{Label: "Personalized study plan", On: true},
			}
	default:
		return "Maple " + name, blurb, []PlanFeature{}
	}
}

func includedFor(planID string) []string {
	switch planID {
	case "basic":
		return []string{"All core subjects", "Recorded lessons", "Past papers", "Digital library", "Flashcards", "No ads"}
	case "premium":
		return []string{"All core subjects", "Live classes", "Past papers", "Step-by-step solutions", "Question video explainers", "Private tutor", "Projects & study squads", "Personalized study plan"}
	default:
		return []string{"All core subjects", "Live classes", "Past papers", "Step-by-step solutions", "Digital library", "Assignments & feedback", "No ads", "Progress analytics"}
	}
}

func computePlanPrice(monthly int64, cycle string) (int64, int, string, bool) {
	spec, ok := cycleSpec[cycle]
	if !ok {
		return 0, 0, "", false
	}
	raw := float64(monthly) * float64(spec.months) * (1 - spec.saving/100.0)
	return int64(math.Round(raw)), spec.months, spec.label, true
}

func validateMobileMoney(raw, kind string) (string, bool) {
	var digits strings.Builder
	for _, r := range raw {
		if r >= '0' && r <= '9' {
			digits.WriteRune(r)
		}
	}
	d := digits.String()
	var national string
	switch {
	case strings.HasPrefix(d, "256") && len(d) == 12:
		national = d[3:]
	case strings.HasPrefix(d, "0") && len(d) == 10:
		national = d[1:]
	default:
		return "", false
	}
	p2 := national[:2]
	valid := false
	switch kind {
	case "mtn":
		valid = p2 == "76" || p2 == "77" || p2 == "78" || p2 == "79"
	case "airtel":
		valid = p2 == "70" || p2 == "74" || p2 == "75"
	}
	if !valid {
		return "", false
	}
	return fmt.Sprintf("+256 %s %s %s", national[0:3], national[3:6], national[6:9]), true
}

func newReceiptID() string {
	b := make([]byte, 3)
	_, _ = rand.Read(b)
	return "r-" + strings.ToUpper(hex.EncodeToString(b))
}

func newPaymentRef() string {
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	return "LB-" + strings.ToUpper(hex.EncodeToString(b))
}

func (h *Handler) loadHub(ctx context.Context, u identity.User) (Hub, error) {
	now := time.Now().In(kampala)
	hub := Hub{
		Learner:   firstNameOf(u.FullName),
		Today:     now.Format(dateLayout),
		Sandbox:   h.sandbox,
		Plans:     []Plan{},
		Methods:   []Method{},
		Purchases: []Purchase{},
		SpendBars: []SpendBar{},
		Credits: CreditsState{
			Packs: defaultPacks,
			Auto:  AutoTopUp{On: false, Below: 3, Add: 10},
		},
		Referral: Referral{
			Reward: 10000,
			Code:   defaultReferralCode(u.FullName),
		},
	}

	// 1. Load learner plans from access_plans
	rows, err := h.pool.Query(ctx, `
		SELECT id, name, monthly_minor, blurb, popular
		FROM access_plans
		WHERE payer = 'learner' AND active = true
		ORDER BY position ASC, id ASC`)
	if err != nil {
		return hub, fmt.Errorf("load access plans: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id, name, blurb string
		var monthly int64
		var popular bool
		if err := rows.Scan(&id, &name, &monthly, &blurb, &popular); err != nil {
			return hub, fmt.Errorf("scan access plan: %w", err)
		}
		title, long, feats := planMeta(id, name, blurb)
		hub.Plans = append(hub.Plans, Plan{
			ID: id, Name: name, Title: title, Monthly: monthly, Blurb: blurb, Long: long, Popular: popular, Features: feats,
		})
	}
	if err := rows.Err(); err != nil {
		return hub, err
	}

	// 2. Load active subscription
	var (
		planID, cycle, pendingPlan, pendingCycle *string
		paidUntil, trialStart                    *time.Time
		autoRenew                                bool
	)
	err = h.pool.QueryRow(ctx, `
		SELECT plan_id, billing_cycle, paid_until, trial_start, auto_renew, pending_plan_id, pending_cycle
		FROM access_subscriptions
		WHERE payer = 'learner' AND user_id = $1`, u.ID).
		Scan(&planID, &cycle, &paidUntil, &trialStart, &autoRenew, &pendingPlan, &pendingCycle)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return hub, fmt.Errorf("load subscription: %w", err)
	}
	curPlan := "basic"
	if planID != nil && *planID != "" {
		curPlan = *planID
	}
	curCycle := "monthly"
	if cycle != nil && *cycle != "" {
		curCycle = *cycle
	}
	renewsAt := now.AddDate(0, 1, 0)
	if paidUntil != nil {
		renewsAt = *paidUntil
	} else if trialStart != nil {
		renewsAt = trialStart.AddDate(0, 1, 0)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		autoRenew = true
	}
	hub.Current = CurrentPlan{
		Plan:      curPlan,
		Cycle:     curCycle,
		Renews:    renewsAt.In(kampala).Format(dateLayout),
		AutoRenew: autoRenew,
	}
	if pendingPlan != nil && *pendingPlan != "" {
		pc := "monthly"
		if pendingCycle != nil && *pendingCycle != "" {
			pc = *pendingCycle
		}
		hub.Pending = &PendingPlan{Plan: *pendingPlan, Cycle: pc}
	}
	hub.Included = includedFor(curPlan)

	// 3. Load learner billing profile
	var (
		bal, used, below, add int
		autoOn                bool
		refCode               string
		refReward             int64
	)
	err = h.pool.QueryRow(ctx, `
		SELECT credit_balance, credits_used_this_month, auto_topup_on, auto_topup_below, auto_topup_add, referral_code, referral_reward_ugx
		FROM learner_billing_profiles
		WHERE user_id = $1`, u.ID).
		Scan(&bal, &used, &autoOn, &below, &add, &refCode, &refReward)
	if err == nil {
		hub.Credits.Balance = bal
		hub.Credits.UsedThisMonth = used
		hub.Credits.Auto = AutoTopUp{On: autoOn, Below: below, Add: add}
		if refCode != "" {
			hub.Referral.Code = refCode
		}
		hub.Referral.Reward = refReward
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return hub, fmt.Errorf("load billing profile: %w", err)
	}

	// 4. Load payment methods
	mRows, err := h.pool.Query(ctx, `
		SELECT public_id, kind, label, sub, is_primary
		FROM learner_payment_methods
		WHERE user_id = $1
		ORDER BY is_primary DESC, id ASC`, u.ID)
	if err != nil {
		return hub, fmt.Errorf("load methods: %w", err)
	}
	defer mRows.Close()
	for mRows.Next() {
		var m Method
		if err := mRows.Scan(&m.ID, &m.Kind, &m.Label, &m.Sub, &m.Primary); err != nil {
			return hub, fmt.Errorf("scan method: %w", err)
		}
		hub.Methods = append(hub.Methods, m)
	}
	if err := mRows.Err(); err != nil {
		return hub, err
	}

	// 5. Load purchases and aggregate 4-month spend bars
	pRows, err := h.pool.Query(ctx, `
		SELECT receipt_id, title, category, amount_ugx, method_label, icon_key, purchased_at
		FROM learner_billing_purchases
		WHERE user_id = $1
		ORDER BY purchased_at DESC, id DESC`, u.ID)
	if err != nil {
		return hub, fmt.Errorf("load purchases: %w", err)
	}
	defer pRows.Close()
	type monthKey struct {
		y int
		m time.Month
	}
	byMonth := map[monthKey]*SpendBar{}
	var latest time.Time
	for pRows.Next() {
		var p Purchase
		var at time.Time
		if err := pRows.Scan(&p.ID, &p.Title, &p.Category, &p.Amount, &p.Method, &p.IconKey, &at); err != nil {
			return hub, fmt.Errorf("scan purchase: %w", err)
		}
		local := at.In(kampala)
		p.Date = local.Format(dateLayout)
		hub.Purchases = append(hub.Purchases, p)
		if local.After(latest) {
			latest = local
		}
		k := monthKey{y: local.Year(), m: local.Month()}
		bar, ok := byMonth[k]
		if !ok {
			bar = &SpendBar{Label: local.Month().String()[:3]}
			byMonth[k] = bar
		}
		if p.Category == "credits" {
			bar.Credits += p.Amount
		} else {
			bar.Pass += p.Amount
		}
	}
	if err := pRows.Err(); err != nil {
		return hub, err
	}

	anchor := now
	if !latest.IsZero() && latest.Before(now.AddDate(0, -1, 0)) {
		anchor = latest
	}
	anchorMonth := time.Date(anchor.Year(), anchor.Month(), 1, 0, 0, 0, 0, kampala)
	for i := 3; i >= 0; i-- {
		mTime := anchorMonth.AddDate(0, -i, 0)
		k := monthKey{y: mTime.Year(), m: mTime.Month()}
		if bar, ok := byMonth[k]; ok {
			hub.SpendBars = append(hub.SpendBars, *bar)
		} else {
			hub.SpendBars = append(hub.SpendBars, SpendBar{Label: mTime.Month().String()[:3]})
		}
	}

	return hub, nil
}

func (h *Handler) getHub(w http.ResponseWriter, r *http.Request) {
	u, ok := learnerOnly(w, r)
	if !ok {
		return
	}
	hub, err := h.loadHub(r.Context(), u)
	if err != nil {
		slog.Error("learner billing load failed", "user_id", u.ID, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not load billing information.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, hub)
}

func (h *Handler) addMethod(w http.ResponseWriter, r *http.Request) {
	u, ok := learnerOnly(w, r)
	if !ok {
		return
	}
	var req struct {
		Kind  string `json:"kind"`
		Phone string `json:"phone"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid request body.")
		return
	}
	if req.Kind != "mtn" && req.Kind != "airtel" {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Only MTN Mobile Money and Airtel Money numbers can be added here.")
		return
	}
	formatted, valid := validateMobileMoney(req.Phone, req.Kind)
	if !valid {
		if req.Kind == "mtn" {
			httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Enter an MTN number, e.g. 0772 123 456.")
		} else {
			httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Enter an Airtel number, e.g. 0701 987 654.")
		}
		return
	}
	digits := strings.ReplaceAll(strings.ReplaceAll(formatted, "+", ""), " ", "")
	publicID := req.Kind + "-" + digits
	label := "MTN Mobile Money"
	if req.Kind == "airtel" {
		label = "Airtel Money"
	}

	var created Method
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var existing int
		if err := tx.QueryRow(r.Context(), `SELECT count(*) FROM learner_payment_methods WHERE user_id = $1`, u.ID).Scan(&existing); err != nil {
			return err
		}
		isPrimary := existing == 0
		_, err := tx.Exec(r.Context(), `
			INSERT INTO learner_payment_methods (user_id, public_id, kind, label, sub, is_primary)
			VALUES ($1, $2, $3, $4, $5, $6)`,
			u.ID, publicID, req.Kind, label, formatted, isPrimary)
		if err != nil {
			return err
		}
		created = Method{ID: publicID, Kind: req.Kind, Label: label, Sub: formatted, Primary: isPrimary}
		return nil
	})
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			httpx.WriteError(w, http.StatusConflict, "duplicate_method", "That number is already saved.")
			return
		}
		slog.Error("add payment method failed", "user_id", u.ID, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not save payment method.")
		return
	}
	hub, err := h.loadHub(r.Context(), u)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload billing.")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"method": created, "hub": hub})
}

func (h *Handler) setPrimaryMethod(w http.ResponseWriter, r *http.Request) {
	u, ok := learnerOnly(w, r)
	if !ok {
		return
	}
	publicID := chi.URLParam(r, "id")
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(r.Context(), `
			UPDATE learner_payment_methods SET is_primary = (public_id = $2)
			WHERE user_id = $1 AND EXISTS (
				SELECT 1 FROM learner_payment_methods WHERE user_id = $1 AND public_id = $2
			)`, u.ID, publicID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		return nil
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Payment method not found.")
		return
	}
	if err != nil {
		slog.Error("set primary payment method failed", "user_id", u.ID, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not update primary method.")
		return
	}
	hub, err := h.loadHub(r.Context(), u)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload billing.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, hub)
}

func (h *Handler) deleteMethod(w http.ResponseWriter, r *http.Request) {
	u, ok := learnerOnly(w, r)
	if !ok {
		return
	}
	publicID := chi.URLParam(r, "id")
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var wasPrimary bool
		err := tx.QueryRow(r.Context(), `
			DELETE FROM learner_payment_methods
			WHERE user_id = $1 AND public_id = $2
			RETURNING is_primary`, u.ID, publicID).Scan(&wasPrimary)
		if err != nil {
			return err
		}
		if wasPrimary {
			_, err = tx.Exec(r.Context(), `
				UPDATE learner_payment_methods
				SET is_primary = true
				WHERE id = (
					SELECT id FROM learner_payment_methods
					WHERE user_id = $1
					ORDER BY id ASC
					LIMIT 1
				)`, u.ID)
			return err
		}
		return nil
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Payment method not found.")
		return
	}
	if err != nil {
		slog.Error("delete payment method failed", "user_id", u.ID, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not remove payment method.")
		return
	}
	hub, err := h.loadHub(r.Context(), u)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload billing.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, hub)
}

func (h *Handler) patchPreferences(w http.ResponseWriter, r *http.Request) {
	u, ok := learnerOnly(w, r)
	if !ok {
		return
	}
	var req struct {
		AutoRenew   *bool `json:"auto_renew"`
		AutoTopUpOn *bool `json:"auto_topup_on"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid request body.")
		return
	}
	if req.AutoRenew == nil && req.AutoTopUpOn == nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Provide auto_renew or auto_topup_on.")
		return
	}
	now := time.Now().In(kampala)
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if req.AutoRenew != nil {
			today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
			_, err := tx.Exec(r.Context(), `
				INSERT INTO access_subscriptions (payer, user_id, trial_start, plan_id, tier, billing_cycle, auto_renew)
				VALUES ('learner', $1, $2, 'basic', 'basic', 'monthly', $3)
				ON CONFLICT (payer, user_id) WHERE user_id IS NOT NULL DO UPDATE
				SET auto_renew = EXCLUDED.auto_renew, updated_at = now()`,
				u.ID, today, *req.AutoRenew)
			if err != nil {
				return err
			}
		}
		if req.AutoTopUpOn != nil {
			_, err := tx.Exec(r.Context(), `
				INSERT INTO learner_billing_profiles (user_id, auto_topup_on, referral_code)
				VALUES ($1, $2, $3)
				ON CONFLICT (user_id) DO UPDATE
				SET auto_topup_on = EXCLUDED.auto_topup_on, updated_at = now()`,
				u.ID, *req.AutoTopUpOn, defaultReferralCode(u.FullName))
			if err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		slog.Error("patch billing preferences failed", "user_id", u.ID, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not update billing preferences.")
		return
	}
	hub, err := h.loadHub(r.Context(), u)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload billing.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, hub)
}

func (h *Handler) scheduleSwitch(w http.ResponseWriter, r *http.Request) {
	u, ok := learnerOnly(w, r)
	if !ok {
		return
	}
	var req struct {
		Plan  string `json:"plan"`
		Cycle string `json:"cycle"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid request body.")
		return
	}
	targetRank, okPlan := planRank[req.Plan]
	if !okPlan {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Unknown plan.")
		return
	}
	if _, okCycle := cycleSpec[req.Cycle]; !okCycle {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Unknown billing cycle.")
		return
	}
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var curPlan *string
		err := tx.QueryRow(r.Context(), `
			SELECT plan_id FROM access_subscriptions WHERE payer = 'learner' AND user_id = $1`, u.ID).Scan(&curPlan)
		if errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("no active paid subscription to downgrade")
		}
		if err != nil {
			return err
		}
		currentID := "basic"
		if curPlan != nil && *curPlan != "" {
			currentID = *curPlan
		}
		if targetRank >= planRank[currentID] {
			return fmt.Errorf("use payment checkout to upgrade or extend your plan")
		}
		_, err = tx.Exec(r.Context(), `
			UPDATE access_subscriptions
			SET pending_plan_id = $2, pending_cycle = $3, updated_at = now()
			WHERE payer = 'learner' AND user_id = $1`, u.ID, req.Plan, req.Cycle)
		return err
	})
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", err.Error())
		return
	}
	hub, err := h.loadHub(r.Context(), u)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload billing.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, hub)
}

func (h *Handler) createPayment(w http.ResponseWriter, r *http.Request) {
	u, ok := learnerOnly(w, r)
	if !ok {
		return
	}
	var req struct {
		Type      string `json:"type"`
		Plan      string `json:"plan"`
		Cycle     string `json:"cycle"`
		PackIndex int    `json:"pack_index"`
		MethodID  string `json:"method_id"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid request body.")
		return
	}
	if req.Type != "plan" && req.Type != "credits" {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Payment type must be plan or credits.")
		return
	}
	idemKey := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if len(idemKey) > 100 {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Idempotency-Key is too long.")
		return
	}

	var (
		receipt  Purchase
		replayed bool
		now      = time.Now().In(kampala)
	)
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if idemKey != "" {
			var at time.Time
			err := tx.QueryRow(r.Context(), `
				SELECT receipt_id, title, category, amount_ugx, method_label, icon_key, purchased_at
				FROM learner_billing_purchases
				WHERE user_id = $1 AND idempotency_key = $2`, u.ID, idemKey).
				Scan(&receipt.ID, &receipt.Title, &receipt.Category, &receipt.Amount, &receipt.Method, &receipt.IconKey, &at)
			if err == nil {
				receipt.Date = at.In(kampala).Format(dateLayout)
				replayed = true
				return nil
			}
			if !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
		}

		// Verify payment method belongs to learner
		var mKind, mLabel, mSub string
		err := tx.QueryRow(r.Context(), `
			SELECT kind, label, sub FROM learner_payment_methods
			WHERE user_id = $1 AND public_id = $2`, u.ID, req.MethodID).
			Scan(&mKind, &mLabel, &mSub)
		if errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("bad_request: choose a saved payment method")
		}
		if err != nil {
			return err
		}

		var (
			title, category, iconKey, mpType string
			amountUGX                        int64
			subID                            *int64
		)

		if req.Type == "credits" {
			if req.PackIndex < 0 || req.PackIndex >= len(defaultPacks) {
				return fmt.Errorf("bad_request: unknown credit pack")
			}
			pack := defaultPacks[req.PackIndex]
			title = fmt.Sprintf("%d Tutoring Credits", pack.Credits)
			category = "credits"
			iconKey = "buy-credits"
			mpType = "Subject Purchase"
			amountUGX = pack.Price

			_, err = tx.Exec(r.Context(), `
				INSERT INTO learner_billing_profiles (user_id, credit_balance, referral_code)
				VALUES ($1, $2, $3)
				ON CONFLICT (user_id) DO UPDATE
				SET credit_balance = learner_billing_profiles.credit_balance + $2, updated_at = now()`,
				u.ID, pack.Credits, defaultReferralCode(u.FullName))
			if err != nil {
				return err
			}
			_, err = tx.Exec(r.Context(), `
				INSERT INTO wallet_entries (user_id, amount_minor, currency, kind, reference)
				VALUES ($1, $2, $3, 'topup', $4)`,
				u.ID, amountUGX, currency, title)
			if err != nil {
				return err
			}
		} else {
			if _, ok := planRank[req.Plan]; !ok {
				return fmt.Errorf("bad_request: unknown plan")
			}
			var planName string
			var monthly int64
			err := tx.QueryRow(r.Context(), `
				SELECT name, monthly_minor FROM access_plans
				WHERE id = $1 AND payer = 'learner' AND active = true`, req.Plan).
				Scan(&planName, &monthly)
			if errors.Is(err, pgx.ErrNoRows) {
				return fmt.Errorf("bad_request: plan is not available")
			}
			if err != nil {
				return err
			}
			price, months, cycleLabel, okCycle := computePlanPrice(monthly, req.Cycle)
			if !okCycle {
				return fmt.Errorf("bad_request: unknown billing cycle")
			}
			title = fmt.Sprintf("%s (%s)", planName, cycleLabel)
			category = "pass"
			iconKey = "buy-pass"
			mpType = "Learner Plan"
			amountUGX = price

			today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
			paidUntil := today.AddDate(0, months, 0)
			var sid int64
			err = tx.QueryRow(r.Context(), `
				INSERT INTO access_subscriptions (payer, user_id, trial_start, plan_id, paid_until, tier, billing_cycle, auto_renew, pending_plan_id, pending_cycle)
				VALUES ('learner', $1, $2, $3, $4, $3, $5, true, NULL, NULL)
				ON CONFLICT (payer, user_id) WHERE user_id IS NOT NULL DO UPDATE
				SET plan_id = EXCLUDED.plan_id,
				    paid_until = EXCLUDED.paid_until,
				    tier = EXCLUDED.tier,
				    billing_cycle = EXCLUDED.billing_cycle,
				    auto_renew = true,
				    pending_plan_id = NULL,
				    pending_cycle = NULL,
				    updated_at = now()
				RETURNING id`, u.ID, today, req.Plan, paidUntil, req.Cycle).Scan(&sid)
			if err != nil {
				return err
			}
			subID = &sid
		}

		recID := newReceiptID()
		var idemPtr *string
		if idemKey != "" {
			idemPtr = &idemKey
		}
		_, err = tx.Exec(r.Context(), `
			INSERT INTO learner_billing_purchases (receipt_id, user_id, title, category, amount_ugx, method_label, icon_key, purchased_at, idempotency_key)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
			recID, u.ID, title, category, amountUGX, mLabel, iconKey, now, idemPtr)
		if err != nil {
			return err
		}

		// Record in maple_payments so Maple Command Transactions Centre stays in sync.
		mpMethod := "card"
		mpProvider := "Card"
		if mKind == "mtn" {
			mpMethod = "mtn_momo"
			mpProvider = "Mobile Money"
		} else if mKind == "airtel" {
			mpMethod = "airtel_money"
			mpProvider = "Mobile Money"
		}
		gateway := "sandbox"
		if !h.sandbox {
			gateway = mpMethod
		}
		payRef := newPaymentRef()
		_, err = tx.Exec(r.Context(), `
			INSERT INTO maple_payments (
				reference, at, customer, customer_kind, email, type,
				provider, gateway, gateway_ref, method, phone,
				amount_ugx, status, subscription_id, recorded_by
			) VALUES (
				$1, $2, $3, 'Learner', $4, $5,
				$6, $7, $8, $9, $10,
				$11, 'Successful', $12, $13
			)`,
			payRef, now, u.FullName, u.Email, mpType,
			mpProvider, gateway, payRef, mpMethod, mSub,
			amountUGX, subID, u.ID)
		if err != nil {
			return err
		}

		receipt = Purchase{
			ID: recID, Title: title, Category: category, Amount: amountUGX,
			Date: now.Format(dateLayout), Method: mLabel, IconKey: iconKey,
		}
		return nil
	})
	if err != nil {
		if strings.HasPrefix(err.Error(), "bad_request: ") {
			httpx.WriteError(w, http.StatusBadRequest, "bad_request", strings.TrimPrefix(err.Error(), "bad_request: "))
			return
		}
		slog.Error("learner billing payment failed", "user_id", u.ID, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not complete sandbox payment.")
		return
	}

	hub, err := h.loadHub(r.Context(), u)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Payment saved but could not reload billing.")
		return
	}
	status := http.StatusCreated
	if replayed {
		status = http.StatusOK
	}
	httpx.WriteJSON(w, status, map[string]any{"receipt": receipt, "hub": hub})
}
