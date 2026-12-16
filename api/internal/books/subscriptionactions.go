package books

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// What an admin does on the Subscription Management page: put a plan on sale, subscribe a school or learner,
// change a plan (the rest of the cycle is charged or credited), cancel, renew, collect a failed payment again
// through the payer's provider, and email renewal reminders.

const (
	trialDays        = 14
	maxRetries       = 3
	maxPlanName      = 80
	maxSummary       = 120
	maxCancelReason  = 300
	maxSubsAtOnce    = 200
	suspendedReason  = "Suspended after 3 failed retries"
	schoolReference  = "SCH-%05d"
	learnerReference = "LRN-%06d"
	accessCurrency   = "UGX"
	statusCancelled  = "Cancelled"
	statusPastDue    = "Past Due"
	statusTrial      = "Trial"
)

var planSlug = regexp.MustCompile(`[^a-z0-9]+`)

func subscriptionLoad(ctx context.Context, q *dbgen.Queries, id int64, today time.Time) (Subscription, error) {
	x, err := q.CommandSubscriptionByID(ctx, id)
	if err != nil {
		return Subscription{}, err
	}
	return subscriptionOf(dbgen.CommandSubscriptionListRow(x), today), nil
}

func subscriptionEvent(ctx context.Context, q *dbgen.Queries, id int64, kind string, amount int64, note string) error {
	return q.AddSubscriptionEvent(ctx, dbgen.AddSubscriptionEventParams{SubscriptionID: id, Kind: kind, AmountUgx: amount, Note: note})
}

// createPlan puts a plan priced per school or per learner on sale.
func (h *Handler) createPlan(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name       string `json:"name"`
		Payer      string `json:"payer"`
		MonthlyUGX int64  `json:"monthly_ugx"`
		Summary    string `json:"summary"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Fill in the plan.")
		return
	}
	name, summary := strings.TrimSpace(in.Name), strings.TrimSpace(in.Summary)
	switch {
	case name == "" || len(name) > maxPlanName:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the plan a name.")
		return
	case in.Payer != "school" && in.Payer != "learner":
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "A plan is for schools or for learners.")
		return
	case in.MonthlyUGX <= 0:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter a monthly price above zero.")
		return
	case len(summary) > maxSummary:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Keep what the plan includes to one short line.")
		return
	}
	id := strings.Trim(planSlug.ReplaceAllString(strings.ToLower(name), "-"), "-")
	if len(id) < 2 {
		id = "plan-" + id
	}
	id = id[:min(len(id), 40)]
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		taken, err := q.CommandPlanNamed(r.Context(), name)
		if err != nil {
			return err
		}
		if taken {
			return refused{http.StatusConflict, "exists", fmt.Sprintf("A plan called %s already exists.", name)}
		}
		return q.AddCommandPlan(r.Context(), dbgen.AddCommandPlanParams{ID: id, Payer: in.Payer, Name: name,
			MonthlyMinor: in.MonthlyUGX * accessMinorPerUGX, Summary: summary})
	})
	var pgErr interface{ SQLState() string }
	if errors.As(err, &pgErr) && pgErr.SQLState() == "23505" {
		err = refused{http.StatusConflict, "exists", fmt.Sprintf("A plan called %s already exists.", name)}
	}
	if err != nil {
		fail(w, "create plan", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"plan": SubscriptionPlan{ID: id, Payer: in.Payer, Name: name, MonthlyUGX: in.MonthlyUGX, Summary: summary}})
}

type newSubscription struct {
	Name    string `json:"name"`
	Plan    string `json:"plan"`
	Billing string `json:"billing"`
	Trial   bool   `json:"trial"`
}

// subscribe puts a school or learner on a plan: paid for its first cycle, or on a fourteen-day trial.
func (h *Handler) subscribe(ctx context.Context, q *dbgen.Queries, in newSubscription, today time.Time) (int64, error) {
	plan, err := q.CommandPlanPrice(ctx, in.Plan)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, refused{http.StatusBadRequest, "invalid", "Pick a plan."}
	}
	if err != nil {
		return 0, err
	}
	trialStart, paid, renews := today, pgtype.Date{}, today.AddDate(0, 0, trialDays)
	if in.Trial {
		// The free month ends fourteen days from today.
		trialStart = renews.AddDate(0, -1, 0)
	} else {
		renews = today.AddDate(0, access.CycleMonths(in.Billing), 0)
		paid = pgDate(renews)
	}
	var id int64
	var held pgtype.Text
	var cancelled pgtype.Date
	if plan.Payer == "school" {
		p, err := q.SchoolPayerNamed(ctx, in.Name)
		if errors.Is(err, pgx.ErrNoRows) {
			return 0, refused{http.StatusNotFound, "not_found", fmt.Sprintf("No school called %s is on Maple.", in.Name)}
		}
		if err != nil {
			return 0, err
		}
		held, cancelled = p.PlanID, p.CancelledOn
		if held.Valid && !cancelled.Valid {
			return 0, refused{http.StatusConflict, "subscribed", fmt.Sprintf("%s is already on a plan.", in.Name)}
		}
		id, err = q.SubscribeSchool(ctx, dbgen.SubscribeSchoolParams{SchoolID: pgtype.Int8{Int64: p.ID, Valid: true}, Today: pgDate(trialStart),
			PlanID: pgtype.Text{String: in.Plan, Valid: true}, PaidUntil: paid, Tier: plan.Tier, Billing: in.Billing, RenewsOn: pgDate(renews)})
		if err != nil {
			return 0, err
		}
		return id, q.SetSubscriptionReference(ctx, dbgen.SetSubscriptionReferenceParams{ID: id, Reference: fmt.Sprintf(schoolReference, id)})
	}
	p, err := q.LearnerPayerNamed(ctx, in.Name)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, refused{http.StatusNotFound, "not_found", fmt.Sprintf("No learner called %s is on Maple.", in.Name)}
	}
	if err != nil {
		return 0, err
	}
	if p.PlanID.Valid && !p.CancelledOn.Valid {
		return 0, refused{http.StatusConflict, "subscribed", fmt.Sprintf("%s is already on a plan.", in.Name)}
	}
	id, err = q.SubscribeLearner(ctx, dbgen.SubscribeLearnerParams{UserID: pgtype.Int8{Int64: p.ID, Valid: true}, Today: pgDate(trialStart),
		PlanID: pgtype.Text{String: in.Plan, Valid: true}, PaidUntil: paid, Tier: plan.Tier, Billing: in.Billing, RenewsOn: pgDate(renews)})
	if err != nil {
		return 0, err
	}
	return id, q.SetSubscriptionReference(ctx, dbgen.SetSubscriptionReferenceParams{ID: id, Reference: fmt.Sprintf(learnerReference, id)})
}

func (h *Handler) createSubscription(w http.ResponseWriter, r *http.Request) {
	var in newSubscription
	if err := httpx.DecodeJSON(r, &in); err != nil || access.CycleMonths(in.Billing) == 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose who subscribes, the plan and how they are billed.")
		return
	}
	if in.Name = strings.TrimSpace(in.Name); in.Name == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Who is subscribing?")
		return
	}
	today := h.today()
	var out Subscription
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		id, err := h.subscribe(r.Context(), q, in, today)
		if err != nil {
			return err
		}
		if out, err = subscriptionLoad(r.Context(), q, id, today); err != nil {
			return err
		}
		return subscriptionEvent(r.Context(), q, id, "created", 0, fmt.Sprintf("New %s subscription: %s", out.Payer, out.Name))
	})
	if err != nil {
		fail(w, "subscribe", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"subscription": out})
}

// changeSubscription locks the subscription in the path, applies the change and answers with it as it now stands.
func (h *Handler) changeSubscription(w http.ResponseWriter, r *http.Request, what string,
	apply func(q *dbgen.Queries, x dbgen.LockCommandSubscriptionRow, s Subscription, today time.Time) (map[string]any, error), status func() int) {
	h.changeSubscriptionTx(w, r, what, func(_ pgx.Tx, q *dbgen.Queries, x dbgen.LockCommandSubscriptionRow, s Subscription, today time.Time) (map[string]any, error) {
		return apply(q, x, s, today)
	}, status)
}

// changeSubscriptionTx is changeSubscription for a change that also posts to Maple's ledger in the same transaction.
func (h *Handler) changeSubscriptionTx(w http.ResponseWriter, r *http.Request, what string,
	apply func(tx pgx.Tx, q *dbgen.Queries, x dbgen.LockCommandSubscriptionRow, s Subscription, today time.Time) (map[string]any, error), status func() int) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such subscription.")
		return
	}
	today := h.today()
	var out map[string]any
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		x, err := q.LockCommandSubscription(r.Context(), id)
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && !x.PlanID.Valid) {
			return refused{http.StatusNotFound, "not_found", "No such subscription."}
		}
		if err != nil {
			return err
		}
		s, err := subscriptionLoad(r.Context(), q, id, today)
		if err != nil {
			return err
		}
		if out, err = apply(tx, q, x, s, today); err != nil {
			return err
		}
		out["subscription"], err = subscriptionLoad(r.Context(), q, id, today)
		return err
	})
	if err != nil {
		fail(w, what, err)
		return
	}
	httpx.WriteJSON(w, status(), out)
}

// answered is a fixed status for a change's answer.
func answered(status int) func() int { return func() int { return status } }

// proration is what moving plans now costs for the rest of the cycle: charged on an upgrade, credited on a downgrade.
func proration(s Subscription, fromUGX, toUGX int64, today time.Time) int64 {
	months := access.CycleMonths(s.Billing)
	renews, _ := time.Parse(time.DateOnly, s.RenewsOn)
	started, _ := time.Parse(time.DateOnly, s.StartedOn)
	start := renews.AddDate(0, -months, 0)
	if started.After(start) {
		start = started
	}
	cycle := max(1, daysBetween(start, renews))
	left := max(0, daysBetween(today, renews))
	diff := access.CycleCharge(s.Payer, toUGX, s.Billing) - access.CycleCharge(s.Payer, fromUGX, s.Billing)
	return int64(math.Round(float64(diff) * float64(left) / float64(cycle)))
}

func (h *Handler) changePlan(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Plan string `json:"plan"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Plan == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose the new plan.")
		return
	}
	h.changeSubscription(w, r, "change plan", func(q *dbgen.Queries, x dbgen.LockCommandSubscriptionRow, s Subscription, today time.Time) (map[string]any, error) {
		if s.Status == statusCancelled {
			return nil, refused{http.StatusConflict, "cancelled", fmt.Sprintf("%s is cancelled.", s.Name)}
		}
		if in.Plan == s.Plan {
			return nil, refused{http.StatusConflict, "same_plan", fmt.Sprintf("%s is already on this plan.", s.Name)}
		}
		to, err := q.CommandPlanPrice(r.Context(), in.Plan)
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && to.Payer != x.Payer) {
			return nil, refused{http.StatusBadRequest, "invalid", fmt.Sprintf("Choose one of the %s plans.", x.Payer)}
		}
		if err != nil {
			return nil, err
		}
		toUGX := to.MonthlyMinor / accessMinorPerUGX
		amount := proration(s, s.MonthlyUGX, toUGX, today)
		kind, verb := "upgrade", "upgraded"
		if toUGX < s.MonthlyUGX {
			kind, verb = "downgrade", "downgraded"
		}
		if err := q.ChangeSubscriptionPlan(r.Context(), dbgen.ChangeSubscriptionPlanParams{ID: x.ID, PlanID: pgtype.Text{String: in.Plan, Valid: true}, Tier: to.Tier}); err != nil {
			return nil, err
		}
		if err := subscriptionEvent(r.Context(), q, x.ID, kind, max(amount, -amount), fmt.Sprintf("%s %s to %s", s.Name, verb, to.Name)); err != nil {
			return nil, err
		}
		return map[string]any{"kind": strings.ToUpper(kind[:1]) + kind[1:], "proration_ugx": amount}, nil
	}, answered(http.StatusOK))
}

func (h *Handler) cancelSubscription(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Reason string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || strings.TrimSpace(in.Reason) == "" || len(strings.TrimSpace(in.Reason)) > maxCancelReason {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give a reason for the cancellation.")
		return
	}
	h.changeSubscription(w, r, "cancel subscription", func(q *dbgen.Queries, x dbgen.LockCommandSubscriptionRow, s Subscription, today time.Time) (map[string]any, error) {
		if s.Status == statusCancelled {
			return nil, refused{http.StatusConflict, "cancelled", fmt.Sprintf("%s is already cancelled.", s.Name)}
		}
		if err := q.CancelSubscription(r.Context(), dbgen.CancelSubscriptionParams{ID: x.ID, Today: pgDate(today), Reason: strings.TrimSpace(in.Reason)}); err != nil {
			return nil, err
		}
		lost := int64(0)
		if s.Status != statusTrial {
			lost = s.MonthlyUGX
		}
		return map[string]any{}, subscriptionEvent(r.Context(), q, x.ID, "cancelled", lost, "Subscription cancelled: "+s.Name)
	}, answered(http.StatusOK))
}

func (h *Handler) renewSubscription(w http.ResponseWriter, r *http.Request) {
	h.changeSubscription(w, r, "renew subscription", func(q *dbgen.Queries, x dbgen.LockCommandSubscriptionRow, s Subscription, _ time.Time) (map[string]any, error) {
		if s.Status == statusCancelled {
			return nil, refused{http.StatusConflict, "cancelled", "Reactivate the subscription before renewing it."}
		}
		renews, _ := time.Parse(time.DateOnly, s.RenewsOn)
		next := renews.AddDate(0, access.CycleMonths(s.Billing), 0)
		if err := q.RenewSubscription(r.Context(), dbgen.RenewSubscriptionParams{ID: x.ID, PaidUntil: pgDate(next)}); err != nil {
			return nil, err
		}
		return map[string]any{}, subscriptionEvent(r.Context(), q, x.ID, "renewed", 0, fmt.Sprintf("%s renewed (%s)", s.Name, s.Billing))
	}, answered(http.StatusOK))
}
