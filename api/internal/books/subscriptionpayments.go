package books

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/signup"
)

// A failed subscription payment is collected again the way the payer pays (mobile money or card), through the
// provider set up for that method; the payment counts only when the provider's signed confirmation arrives. After
// three failed retries the subscription is suspended (the design's recovery workflow: retry on day 1, 3 and 7).

// retryOutcome is what asking to collect a failed payment again did.
type retryOutcome struct {
	outcome string // pending or suspended
	amount  int64  // UGX asked for
}

// schoolAsks is why Maple doesn't charge a parent again itself: their child's school does.
const schoolAsks = "school_asks"

// paidAbroad is whether a learner's plan was last paid for in money other than Uganda shillings.
func paidAbroad(ctx context.Context, tx pgx.Tx, subscription int64) (bool, error) {
	var abroad bool
	err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT o.currency <> $2 FROM access_pass_orders o JOIN access_subscriptions s ON s.user_id = o.learner_id AND s.payer = 'learner'
		WHERE s.id = $1 AND o.status = 'paid' ORDER BY o.id DESC LIMIT 1), false)`, subscription, ugx).Scan(&abroad)
	if err != nil {
		return false, fmt.Errorf("the money a plan was paid in: %w", err)
	}
	return abroad, nil
}

// retryPayment suspends the subscription after three failed retries, or asks its provider to collect the cycle again.
func (h *Handler) retryPayment(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, x dbgen.LockCommandSubscriptionRow, s Subscription, today time.Time) (retryOutcome, error) {
	if s.Status != statusPastDue {
		return retryOutcome{}, refused{http.StatusConflict, "not_failed", fmt.Sprintf("%s has no failed payment.", s.Name)}
	}
	if x.FailedAttempts >= maxRetries {
		err := q.SuspendSubscription(ctx, dbgen.SuspendSubscriptionParams{ID: x.ID, Today: pgDate(today), Reason: suspendedReason, Ends: pgDate(today.AddDate(0, 0, -1))})
		if err != nil {
			return retryOutcome{}, err
		}
		return retryOutcome{outcome: "suspended"}, subscriptionEvent(ctx, q, x.ID, "suspended", 0, "Subscription suspended after three failed retries: "+s.Name)
	}
	waiting, err := q.OpenPaymentRetry(ctx, x.ID)
	if err != nil {
		return retryOutcome{}, err
	}
	if waiting {
		return retryOutcome{}, refused{http.StatusConflict, "retry_pending", fmt.Sprintf("A retry for %s is already waiting for the provider.", s.Name)}
	}
	// A parent who paid in their own country's money is asked again by their child's school, at that country's price.
	abroad, err := paidAbroad(ctx, tx, x.ID)
	if err != nil {
		return retryOutcome{}, err
	}
	if abroad {
		return retryOutcome{}, refused{http.StatusConflict, schoolAsks, fmt.Sprintf("%s's school asks the parent to pay again, from Rosters.", s.Name)}
	}
	if s, err = takeScheduledChange(ctx, tx, q, x, s, today); err != nil {
		return retryOutcome{}, err
	}
	if paid, amount, err := payWithCredits(ctx, tx, q, x, s, h.now()); err != nil || paid {
		return retryOutcome{outcome: "paid_with_credits", amount: amount}, err
	}
	provider := h.providers[x.PayMethod]
	if provider == nil {
		return retryOutcome{}, refused{http.StatusServiceUnavailable, "no_provider", "No payment provider is set up for this payment method."}
	}
	amount := access.CycleCharge(s.Payer, s.MonthlyUGX, s.Billing)
	minor := amount * accessMinorPerUGX
	ref, err := provider.Charge(ctx, finance.Charge{PaymentID: x.ID, AmountMinor: minor, Currency: accessCurrency, Phone: x.PayPhone, Method: x.PayMethod})
	if err != nil {
		return retryOutcome{}, refused{http.StatusBadGateway, "provider_failed", "The payment provider didn't take the request. Try again shortly."}
	}
	if err := q.AddPaymentRetry(ctx, dbgen.AddPaymentRetryParams{SubscriptionID: x.ID, AmountMinor: minor, Currency: accessCurrency, Provider: provider.Name(), ProviderRef: ref}); err != nil {
		return retryOutcome{}, err
	}
	err = subscriptionEvent(ctx, q, x.ID, "retry", 0, fmt.Sprintf("Payment retry started: %s (%s)", s.Name, money(amount, ugx)))
	return retryOutcome{outcome: "pending", amount: amount}, err
}

func (h *Handler) retrySubscription(w http.ResponseWriter, r *http.Request) {
	status := http.StatusAccepted
	h.changeSubscriptionTx(w, r, "retry payment", func(tx pgx.Tx, q *dbgen.Queries, x dbgen.LockCommandSubscriptionRow, s Subscription, today time.Time) (map[string]any, error) {
		out, err := h.retryPayment(r.Context(), tx, q, x, s, today)
		if out.outcome == "suspended" || out.outcome == "paid_with_credits" {
			status = http.StatusOK
		}
		return map[string]any{"outcome": out.outcome, "amount_ugx": out.amount}, err
	}, func() int { return status })
}

// confirmRetry settles a retry when its provider's signed confirmation arrives: the cycle is paid and the
// failures cleared, or the failure counts. It answers finance.ErrNotFound for a reference that isn't a retry.
func (h *Handler) confirmRetry(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, provider, ref string, ok bool, amount int64, currency, reason string) error {
	p, err := q.PaymentRetryByReference(ctx, dbgen.PaymentRetryByReferenceParams{Provider: provider, ProviderRef: ref})
	if errors.Is(err, pgx.ErrNoRows) {
		// Not a subscription's retry: perhaps a learner's own pass, or one of Maple's payments asked again from the
		// transactions page.
		if found, err := h.confirmPass(ctx, tx, q, provider, ref, ok, amount, currency, reason); found {
			return err
		}
		return h.confirmPayment(ctx, q, provider, ref, ok, amount, currency, reason)
	}
	if err != nil {
		return err
	}
	if p.Status != "pending" {
		return nil
	}
	x, err := q.LockCommandSubscription(ctx, p.SubscriptionID)
	if err != nil {
		return err
	}
	if !ok {
		if err := q.SettlePaymentRetry(ctx, dbgen.SettlePaymentRetryParams{ID: p.ID, Status: "failed", Reason: nonEmpty(reason, "The payment didn't go through.")}); err != nil {
			return err
		}
		if err := q.FailSubscriptionPayment(ctx, x.ID); err != nil {
			return err
		}
		return subscriptionEvent(ctx, q, x.ID, "retry", 0, "Payment retry failed: "+x.Name)
	}
	if amount != p.AmountMinor || !strings.EqualFold(currency, p.Currency) {
		return finance.ErrMismatch
	}
	s, err := subscriptionLoad(ctx, q, x.ID, h.today())
	if err != nil {
		return err
	}
	renews, _ := time.Parse(time.DateOnly, s.RenewsOn)
	if err := q.RenewSubscription(ctx, dbgen.RenewSubscriptionParams{ID: x.ID, PaidUntil: pgDate(renews.AddDate(0, access.CycleMonths(s.Billing), 0))}); err != nil {
		return err
	}
	if err := q.SettlePaymentRetry(ctx, dbgen.SettlePaymentRetryParams{ID: p.ID, Status: "paid"}); err != nil {
		return err
	}
	email, err := billingEmail(ctx, q, x)
	if err != nil {
		return err
	}
	if err := recordRecovered(ctx, q, x, s, p, provider, ref, email, h.now()); err != nil {
		return err
	}
	if err := postSubscriptionPayment(ctx, tx, x, s, provider, ref, p.AmountMinor/accessMinorPerUGX, h.now()); err != nil {
		return err
	}
	return subscriptionEvent(ctx, q, x.ID, "recovered", 0, "Payment recovered: "+x.Name)
}

// postSubscriptionPayment posts a confirmed subscription payment to Maple's ledger in the same transaction: a
// learner's is B2C marketplace revenue, a school's B2B, earned over the months the cycle pays for.
func postSubscriptionPayment(ctx context.Context, tx pgx.Tx, x dbgen.LockCommandSubscriptionRow, s Subscription, provider, ref string, gross int64, at time.Time) error {
	stream := ledger.B2CMarketplace
	if x.SchoolID.Valid {
		stream = ledger.B2BInstitutional
	}
	return ledger.RecordSubscription(ctx, tx, ledger.SubscriptionPayment{
		Key: "subscription:" + provider + ":" + ref, Stream: stream, Date: at, Gross: gross, Method: x.PayMethod,
		Months: access.CycleMonths(s.Billing), SourceType: "access_subscription", SourceID: strconv.FormatInt(x.ID, 10),
		Customer: x.Name, What: "Subscription",
	})
}

// readSubscriptionIDs reads the chosen subscriptions for a bulk action.
func readSubscriptionIDs(w http.ResponseWriter, r *http.Request) ([]int64, bool) {
	var in struct {
		IDs []int64 `json:"ids"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || len(in.IDs) == 0 || len(in.IDs) > maxSubsAtOnce {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Tick subscriptions in the table first.")
		return nil, false
	}
	slices.Sort(in.IDs)
	return slices.Compact(in.IDs), true
}

// retrySubscriptions collects again every chosen subscription's failed payment.
func (h *Handler) retrySubscriptions(w http.ResponseWriter, r *http.Request) {
	ids, ok := readSubscriptionIDs(w, r)
	if !ok {
		return
	}
	today := h.today()
	out := map[string][]string{"pending": {}, "suspended": {}, "paid_with_credits": {}}
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		for _, id := range ids {
			x, err := q.LockCommandSubscription(r.Context(), id)
			if errors.Is(err, pgx.ErrNoRows) || (err == nil && !x.PlanID.Valid) {
				continue
			}
			if err != nil {
				return err
			}
			s, err := subscriptionLoad(r.Context(), q, id, today)
			if err != nil {
				return err
			}
			if s.Status != statusPastDue {
				continue
			}
			done, err := h.retryPayment(r.Context(), tx, q, x, s, today)
			if no := (refused{}); errors.As(err, &no) && no.code == schoolAsks {
				continue
			}
			if err != nil {
				return err
			}
			out[done.outcome] = append(out[done.outcome], s.Name)
		}
		if len(out["pending"])+len(out["suspended"])+len(out["paid_with_credits"]) == 0 {
			return refused{http.StatusConflict, "not_failed", "None of the selected subscriptions has a failed payment."}
		}
		return nil
	})
	if err != nil {
		fail(w, "retry payments", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func renewalReminder(s Subscription, to string, today time.Time) signup.Message {
	renews, _ := time.Parse(time.DateOnly, s.RenewsOn)
	return signup.Message{
		To:      to,
		Subject: fmt.Sprintf("Your %s subscription renews on %s", maple, longDate(s.RenewsOn)),
		Body: fmt.Sprintf("Dear %s,\n\nYour %s subscription (%s, %s billing) renews on %s, in %s. The next charge is %s.\n\n"+
			"To change or cancel your plan before then, reply to this email.\n\n%s\n",
			s.Name, maple, s.Reference, strings.ToLower(s.Billing), longDate(s.RenewsOn), plural(max(0, daysBetween(today, renews)), "day"),
			money(access.CycleCharge(s.Payer, s.MonthlyUGX, s.Billing), ugx), maple),
	}
}

// billingEmail is where a payer's billing emails go: a learner's own address, a school's headteacher (or deputy or registrar).
func billingEmail(ctx context.Context, q *dbgen.Queries, x dbgen.LockCommandSubscriptionRow) (string, error) {
	if !x.SchoolID.Valid {
		return x.Email, nil
	}
	email, err := q.SchoolBillingEmail(ctx, dbgen.SchoolBillingEmailParams{InstitutionID: x.SchoolID.Int64, Roles: roles.Finance})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return email, err
}

// subscriptionReminders emails a renewal reminder for each chosen subscription that isn't cancelled.
func (h *Handler) subscriptionReminders(w http.ResponseWriter, r *http.Request) {
	ids, ok := readSubscriptionIDs(w, r)
	if !ok {
		return
	}
	today := h.today()
	out := map[string][]string{"sent": {}, "no_email": {}}
	err := h.inTx(r.Context(), func(q *dbgen.Queries) error {
		for _, id := range ids {
			x, err := q.LockCommandSubscription(r.Context(), id)
			if errors.Is(err, pgx.ErrNoRows) || (err == nil && !x.PlanID.Valid) {
				continue
			}
			if err != nil {
				return err
			}
			s, err := subscriptionLoad(r.Context(), q, id, today)
			if err != nil {
				return err
			}
			if s.Status == statusCancelled {
				continue
			}
			to, err := billingEmail(r.Context(), q, x)
			if err != nil {
				return err
			}
			if to == "" || h.mail == nil {
				out["no_email"] = append(out["no_email"], s.Name)
				continue
			}
			if err := h.mail.Send(r.Context(), renewalReminder(s, to, today)); err != nil {
				return refused{http.StatusBadGateway, "mail_failed", "The reminder email couldn't be sent. Try again shortly."}
			}
			if err := subscriptionEvent(r.Context(), q, id, "reminder", 0, "Renewal reminder sent: "+s.Name); err != nil {
				return err
			}
			out["sent"] = append(out["sent"], s.Name)
		}
		return nil
	})
	if err != nil {
		fail(w, "renewal reminders", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}
