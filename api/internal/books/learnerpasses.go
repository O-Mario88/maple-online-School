package books

// A learner buys or changes their own study pass on the Billing page (mobile/src/features/learner/billing), priced
// as Edwin decided on 10 Dec 2026: Monthly, a Termly Pass of 4 months at 10% off and an Annual one at 20% off
// (access.CycleCharge). The pass is collected from the phone number typed when paying, which can be anybody's, or
// through one of the learner's saved payment methods, and counts only once the provider's signed confirmation arrives. A dearer pass, or another cycle, starts once the days already
// paid for end; a cheaper one waits for the renewal date and charges nothing today. Auto-renew off keeps the pass
// until its paid days end.

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/momo"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	passPath      = "/api/v1/access/pass/"
	autoRenewPath = "/api/v1/access/auto-renew/"
	learnerRole   = "student"
)

// methodKinds are the saved payment methods' kinds as the providers name their methods.
var methodKinds = map[string]string{"mtn": "mtn_momo", "airtel": "airtel_money", "card": "card"}

func (h *Handler) mountLearnerPasses(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore, learnersOnly)
		r.Post(passPath, h.buyPass)
		r.Post(autoRenewPath, h.autoRenew)
	})
}

func learnersOnly(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if identity.UserFrom(r.Context()).Role != learnerRole {
			httpx.WriteError(w, http.StatusForbidden, "forbidden", "Learners choose their own study pass.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// passIn is the pass chosen and what pays for it: a number typed now, which can be anybody's, or a saved method.
type passIn struct {
	Plan     string `json:"plan"`
	Billing  string `json:"billing"`
	MethodID int64  `json:"method_id"`
	Phone    string `json:"phone"`
}

// learnerPhoneCountry is where a learner's pass is collected by phone: passes are priced and paid in Uganda shillings.
const learnerPhoneCountry = "UG"

// passOrder is a pass waiting for the provider, or nothing to collect when a cheaper pass waits for renewal.
type passOrder struct {
	id, amount     int64
	method, phone  string
	scheduledStart string
}

func (h *Handler) buyPass(w http.ResponseWriter, r *http.Request) {
	var in passIn
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Plan == "" || access.CycleMonths(in.Billing) == 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose a pass and how often to pay for it.")
		return
	}
	learner := identity.UserFrom(r.Context()).ID
	var order passOrder
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		order, err = h.orderPass(r.Context(), tx, learner, in)
		return err
	})
	if err != nil {
		fail(w, "buy a pass", err)
		return
	}
	if order.scheduledStart != "" {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"status": "scheduled", "starts_on": order.scheduledStart, "amount_ugx": 0})
		return
	}
	provider := h.providers[order.method]
	if provider == nil {
		h.failOrder(r.Context(), order.id, "No payment provider is set up for this method.")
		httpx.WriteError(w, http.StatusServiceUnavailable, "no_provider", "This payment method isn't connected yet.")
		return
	}
	ref, err := provider.Charge(r.Context(), finance.Charge{PaymentID: order.id, AmountMinor: order.amount * accessMinorPerUGX,
		Currency: accessCurrency, Phone: order.phone, Method: order.method})
	if err != nil {
		slog.Warn("books: charge a pass", "order", order.id, "err", err)
		h.failOrder(r.Context(), order.id, "The provider couldn't start the payment.")
		httpx.WriteError(w, http.StatusBadGateway, "charge_failed", "The provider couldn't start the payment. Please try again.")
		return
	}
	if _, err := h.pool.Exec(r.Context(), `UPDATE access_pass_orders SET provider = $2, provider_reference = $3 WHERE id = $1`,
		order.id, provider.Name(), ref); err != nil {
		fail(w, "keep the provider's reference", err)
		return
	}
	httpx.WriteJSON(w, http.StatusAccepted, map[string]any{"id": order.id, "status": "pending", "amount_ugx": order.amount, "method": order.method})
}

// currentPass is a learner's subscription as a pass change needs it.
type currentPass struct {
	id         int64
	monthly    int64
	paidUntil  pgtype.Date
	hasPass    bool
	planPaying bool
}

func readCurrentPass(ctx context.Context, tx pgx.Tx, learner int64) (currentPass, error) {
	var c currentPass
	err := tx.QueryRow(ctx, `SELECT s.id, COALESCE(p.monthly_minor, 0), s.paid_until FROM access_subscriptions s
		LEFT JOIN access_plans p ON p.id = s.plan_id
		WHERE s.payer = 'learner' AND s.user_id = $1 FOR UPDATE OF s`, learner).Scan(&c.id, &c.monthly, &c.paidUntil)
	if errors.Is(err, pgx.ErrNoRows) {
		return c, nil
	}
	if err != nil {
		return c, fmt.Errorf("read the learner's pass: %w", err)
	}
	c.hasPass = true
	return c, nil
}

// stillPaid is whether the pass is paid for today: its last paid day counts, as it does everywhere the plan is read.
func (c currentPass) stillPaid(today time.Time) bool {
	return c.hasPass && c.paidUntil.Valid && !c.paidUntil.Time.Before(today)
}

// passPayer is how the pass is paid and the phone that is asked: the number typed, or the learner's saved method.
func passPayer(ctx context.Context, tx pgx.Tx, learner int64, in passIn) (method, phone string, err error) {
	if strings.TrimSpace(in.Phone) != "" {
		phone, method, ok := momo.Number(learnerPhoneCountry, in.Phone)
		if !ok {
			return "", "", refused{http.StatusBadRequest, "invalid", "Enter an MTN or Airtel number, for example 0772 123 456."}
		}
		return method, phone, nil
	}
	if in.MethodID == 0 {
		return "", "", refused{http.StatusBadRequest, "invalid", "Enter the phone number that pays."}
	}
	var kind string
	err = tx.QueryRow(ctx, `SELECT kind, phone FROM payment_methods WHERE id = $1 AND holder_id = $2`, in.MethodID, learner).Scan(&kind, &phone)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", refused{http.StatusNotFound, "not_found", "Choose one of your saved payment methods."}
	}
	if err != nil {
		return "", "", fmt.Errorf("read the payment method: %w", err)
	}
	return methodKinds[kind], phone, nil
}

// orderPass records a pass to collect, or schedules a cheaper one for the renewal date.
func (h *Handler) orderPass(ctx context.Context, tx pgx.Tx, learner int64, in passIn) (passOrder, error) {
	q := dbgen.New(tx)
	plan, err := q.CommandPlanPrice(ctx, in.Plan)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && plan.Payer != "learner") {
		return passOrder{}, refused{http.StatusBadRequest, "invalid", "Choose one of the passes on sale to learners."}
	}
	if err != nil {
		return passOrder{}, err
	}
	current, err := readCurrentPass(ctx, tx, learner)
	if err != nil {
		return passOrder{}, err
	}
	if current.stillPaid(h.today()) && plan.MonthlyMinor < current.monthly {
		if _, err := tx.Exec(ctx, `UPDATE access_subscriptions SET next_plan_id = $2, next_billing = $3, updated_at = now() WHERE id = $1`,
			current.id, in.Plan, in.Billing); err != nil {
			return passOrder{}, fmt.Errorf("schedule the cheaper pass: %w", err)
		}
		return passOrder{scheduledStart: current.paidUntil.Time.Format(time.DateOnly)}, nil
	}
	method, phone, err := passPayer(ctx, tx, learner, in)
	if err != nil {
		return passOrder{}, err
	}
	o := passOrder{amount: access.CycleCharge("learner", plan.MonthlyMinor/accessMinorPerUGX, in.Billing), method: method, phone: phone}
	err = tx.QueryRow(ctx, `INSERT INTO access_pass_orders (learner_id, plan_id, billing, amount_ugx, method, phone)
		VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`, learner, in.Plan, in.Billing, o.amount, o.method, phone).Scan(&o.id)
	if err != nil {
		return passOrder{}, fmt.Errorf("record the pass order: %w", err)
	}
	return o, nil
}

func (h *Handler) failOrder(ctx context.Context, id int64, reason string) {
	if _, err := h.pool.Exec(ctx, `UPDATE access_pass_orders SET status = 'failed', reason = $2, settled_at = now() WHERE id = $1`, id, reason); err != nil {
		slog.Error("books: fail a pass order", "order", id, "err", err)
	}
}

// storedOrder is a pass order as its provider's confirmation settles it.
type storedOrder struct {
	id, learner, amount          int64
	plan, billing, method, phone string
	status, currency             string
	minor                        int64
	school                       pgtype.Int8
}

// confirmPass settles a provider's signed confirmation of a learner's pass. It answers false for a reference that
// isn't a pass order, and changes nothing for one already settled.
func (h *Handler) confirmPass(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, provider, ref string, ok bool, amount int64, currency, reason string) (bool, error) {
	var o storedOrder
	err := tx.QueryRow(ctx, `SELECT id, learner_id, amount_ugx, plan_id, billing, method, phone, status,
		currency, COALESCE(amount_minor, amount_ugx * $3), school_id FROM access_pass_orders
		WHERE provider = $1 AND provider_reference = $2 FOR UPDATE`, provider, ref, accessMinorPerUGX).
		Scan(&o.id, &o.learner, &o.amount, &o.plan, &o.billing, &o.method, &o.phone, &o.status, &o.currency, &o.minor, &o.school)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return true, fmt.Errorf("read the pass order: %w", err)
	}
	if o.status != "pending" {
		return true, nil
	}
	if !ok {
		_, err := tx.Exec(ctx, `UPDATE access_pass_orders SET status = 'failed', reason = $2, settled_at = now() WHERE id = $1`,
			o.id, nonEmpty(reason, "The payment didn't go through."))
		if err != nil {
			return true, fmt.Errorf("fail the pass order: %w", err)
		}
		return true, tellPlanNotPaid(ctx, tx, q, o)
	}
	if amount != o.minor || !strings.EqualFold(currency, o.currency) {
		return true, finance.ErrMismatch
	}
	return true, h.grantPass(ctx, tx, q, o, provider, ref)
}

// trialStart is the day a learner's free month started: the day they joined, unless their subscription says otherwise.
func trialStart(ctx context.Context, tx pgx.Tx, learner int64) (time.Time, error) {
	var day time.Time
	err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT trial_start FROM access_subscriptions WHERE payer = 'learner' AND user_id = u.id),
		(u.date_joined AT TIME ZONE 'Africa/Kampala')::date) FROM accounts_user u WHERE u.id = $1`, learner).Scan(&day)
	if err != nil {
		return day, fmt.Errorf("the learner's free month: %w", err)
	}
	return day, nil
}

// grantPass makes a paid order the learner's pass, from the end of the free month, from the end of the days already
// paid for, or from today, and records the payment in Maple's payments and books.
func (h *Handler) grantPass(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, o storedOrder, provider, ref string) error {
	plan, err := q.CommandPlanPrice(ctx, o.plan)
	if err != nil {
		return fmt.Errorf("the order's plan: %w", err)
	}
	current, err := readCurrentPass(ctx, tx, o.learner)
	if err != nil {
		return err
	}
	today := h.today()
	trial, err := trialStart(ctx, tx, o.learner)
	if err != nil {
		return err
	}
	start := today
	if ends := access.TrialEnd(trial); ends.After(start) {
		start = ends
	}
	if current.stillPaid(today) {
		start = current.paidUntil.Time
	}
	paid := start.AddDate(0, access.CycleMonths(o.billing), 0)
	id, err := q.SubscribeLearner(ctx, dbgen.SubscribeLearnerParams{UserID: pgtype.Int8{Int64: o.learner, Valid: true}, Today: pgDate(today),
		PlanID: pgtype.Text{String: o.plan, Valid: true}, PaidUntil: pgDate(paid), Tier: plan.Tier, Billing: o.billing, RenewsOn: pgDate(paid)})
	if err != nil {
		return fmt.Errorf("give the learner the pass: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE access_subscriptions SET reference = COALESCE(NULLIF(reference, ''), $2), pay_method = $3,
		pay_phone = $4, trial_start = $5, next_plan_id = NULL, next_billing = NULL WHERE id = $1`, id, fmt.Sprintf(learnerReference, id), o.method, o.phone, pgDate(trial)); err != nil {
		return fmt.Errorf("keep how the pass is paid: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE access_pass_orders SET status = 'paid', settled_at = now() WHERE id = $1`, o.id); err != nil {
		return fmt.Errorf("settle the pass order: %w", err)
	}
	x, err := q.LockCommandSubscription(ctx, id)
	if err != nil {
		return err
	}
	s, err := subscriptionLoad(ctx, q, id, today)
	if err != nil {
		return err
	}
	if err := h.recordPassPayment(ctx, q, x, s, provider, ref, o); err != nil {
		return err
	}
	if err := postSubscriptionPayment(ctx, tx, x, s, provider, ref, o.amount, h.now()); err != nil {
		return err
	}
	kind := "renewed"
	if !current.hasPass || current.monthly != plan.MonthlyMinor {
		kind = "upgrade"
	}
	if err := tellPlanPaid(ctx, tx, q, o.learner, plan.Name, paid); err != nil {
		return err
	}
	return subscriptionEvent(ctx, q, id, kind, o.amount, fmt.Sprintf("%s paid for a %s %s pass", s.Name, strings.ToLower(o.billing), plan.Name))
}

// recordPassPayment adds a learner's pass to Maple's payments.
func (h *Handler) recordPassPayment(ctx context.Context, q *dbgen.Queries, x dbgen.LockCommandSubscriptionRow, s Subscription, gateway, gatewayRef string, o storedOrder) error {
	email, err := billingEmail(ctx, q, x)
	if err != nil {
		return err
	}
	ref, err := newTxnReference()
	if err != nil {
		return err
	}
	_, err = q.AddMaplePayment(ctx, dbgen.AddMaplePaymentParams{
		Reference: ref, At: pgtype.Timestamptz{Time: h.now(), Valid: true}, Customer: x.Name, CustomerKind: "Learner", CustomerRef: s.Reference,
		Email: email, Type: "Subscription", Provider: nonEmpty(methodProvider[x.PayMethod], "Card"), Gateway: gateway,
		GatewayRef: pgtype.Text{String: gatewayRef, Valid: true}, Method: x.PayMethod, Phone: x.PayPhone,
		AmountUgx: o.amount, Status: txnSuccessful, SubscriptionID: pgtype.Int8{Int64: x.ID, Valid: true},
		ChargedCurrency: pgtype.Text{String: o.currency, Valid: true}, ChargedMinor: pgtype.Int8{Int64: o.minor, Valid: true},
	})
	if err != nil {
		return fmt.Errorf("add the pass to Maple's payments: %w", err)
	}
	return nil
}

// takeScheduledChange moves a subscription onto the cheaper pass its learner chose, when its renewal comes round.
func takeScheduledChange(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, x dbgen.LockCommandSubscriptionRow, s Subscription, today time.Time) (Subscription, error) {
	tag, err := tx.Exec(ctx, `UPDATE access_subscriptions s SET plan_id = s.next_plan_id, billing = s.next_billing, tier = p.tier,
		next_plan_id = NULL, next_billing = NULL, updated_at = now()
		FROM access_plans p WHERE s.id = $1 AND p.id = s.next_plan_id`, x.ID)
	if err != nil {
		return s, fmt.Errorf("take the scheduled pass: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return s, nil
	}
	next, err := subscriptionLoad(ctx, q, x.ID, today)
	if err != nil {
		return s, err
	}
	return next, subscriptionEvent(ctx, q, x.ID, "downgrade", 0, fmt.Sprintf("%s moved to the pass they chose at renewal", s.Name))
}

func (h *Handler) autoRenew(w http.ResponseWriter, r *http.Request) {
	var in struct {
		On *bool `json:"on"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.On == nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say whether your pass should renew.")
		return
	}
	learner := identity.UserFrom(r.Context()).ID
	tag, err := h.pool.Exec(r.Context(), `UPDATE access_subscriptions SET
		cancelled_on = CASE WHEN $2 THEN NULL ELSE $3::date END,
		cancel_reason = CASE WHEN $2 THEN '' ELSE 'Auto-renew turned off by the learner' END, updated_at = now()
		WHERE payer = 'learner' AND user_id = $1 AND plan_id IS NOT NULL AND paid_until IS NOT NULL`, learner, *in.On, pgDate(h.today()))
	if err != nil {
		fail(w, "auto-renew", err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "You have no paid pass to renew.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"auto_renew": *in.On})
}
