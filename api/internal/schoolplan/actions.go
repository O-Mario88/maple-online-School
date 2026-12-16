package schoolplan

// What the school changes on the page: its billing details, its plan and a request for more learner seats.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

var (
	emailPattern = regexp.MustCompile(`^[^@\s]+@[^@\s]+\.[^@\s]+$`)
	tinPattern   = regexp.MustCompile(`^[0-9][0-9-]{5,18}$`)
	methods      = map[string]string{"Bank transfer": "bank_transfer", "Card": "card"}
	cycles       = []string{"Termly", "Annual"}
)

const maxContact = 120

type billingIn struct {
	Contact string `json:"contact"`
	Email   string `json:"email"`
	TIN     string `json:"tin"`
	Cycle   string `json:"cycle"`
	Method  string `json:"method"`
}

func (b *billingIn) check() error {
	b.Contact, b.Email, b.TIN = strings.TrimSpace(b.Contact), strings.TrimSpace(b.Email), strings.TrimSpace(b.TIN)
	switch {
	case b.Contact == "" || len(b.Contact) > maxContact:
		return invalid("Give the name of the person Maple's invoices go to.")
	case !emailPattern.MatchString(b.Email):
		return invalid("Give the email address invoices go to, such as accounts@school.ug.")
	case b.TIN != "" && !tinPattern.MatchString(b.TIN):
		return invalid("A TIN is the school's tax number from URA: digits, with dashes if you like.")
	case b.Cycle != cycles[0] && b.Cycle != cycles[1]:
		return invalid("Choose termly or annual billing.")
	case b.Method != "Mobile Money" && methods[b.Method] == "":
		return invalid("Choose bank transfer, Mobile Money or card.")
	}
	return nil
}

// ensureSub gives the school a subscription row to keep its billing details on, and returns it locked.
func ensureSub(ctx context.Context, tx pgx.Tx, school int64, today time.Time) (sub, error) {
	if _, err := tx.Exec(ctx, `INSERT INTO access_subscriptions (payer, school_id, trial_start, billing, pay_method)
		VALUES ('school', $1, $2, 'Termly', 'bank_transfer') ON CONFLICT (school_id) WHERE school_id IS NOT NULL DO NOTHING`, school, today); err != nil {
		return sub{}, fmt.Errorf("subscription: %w", err)
	}
	return readSub(ctx, tx, school, true)
}

func event(ctx context.Context, tx pgx.Tx, subscription int64, kind string, amount int64, note string) error {
	if _, err := tx.Exec(ctx, `INSERT INTO access_subscription_events (subscription_id, kind, amount_ugx, note) VALUES ($1, $2, $3, $4)`,
		subscription, kind, amount, note); err != nil {
		return fmt.Errorf("subscription event: %w", err)
	}
	return nil
}

func personName(ctx context.Context, tx pgx.Tx, user int64) (string, error) {
	var name string
	err := tx.QueryRow(ctx, `SELECT COALESCE(NULLIF(full_name, ''), email) FROM accounts_user WHERE id = $1`, user).Scan(&name)
	return name, err
}

// billing saves who Maple's invoices go to, the school's tax number and how it pays.
func (h *Handler) billing(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	var in billingIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the billing contact, email, TIN, cycle and payment method.")
		return
	}
	var p Page
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if !v.canBill() {
			return forbidden("Only the headteacher, deputy or bursar changes the school's billing details.")
		}
		if err := in.check(); err != nil {
			return err
		}
		s, err := ensureSub(r.Context(), tx, v.school, h.today())
		if err != nil {
			return err
		}
		method := methods[in.Method]
		if method == "" { // Mobile Money: keep the network the school already pays with.
			method = s.payMethod
			if method != "mtn_momo" && method != "airtel_money" {
				method = "mtn_momo"
			}
		}
		if _, err := tx.Exec(r.Context(), `UPDATE access_subscriptions SET billing_contact = $2, billing_email = $3, tin = $4, billing = $5,
				pay_method = $6, updated_at = now() WHERE id = $1`, s.id, in.Contact, in.Email, in.TIN, in.Cycle, method); err != nil {
			return fmt.Errorf("save billing: %w", err)
		}
		who, err := personName(r.Context(), tx, v.id)
		if err != nil {
			return err
		}
		if err := event(r.Context(), tx, s.id, "billing", 0, clip("Billing details changed by "+who)); err != nil {
			return err
		}
		p, err = h.build(r.Context(), tx, v)
		return err
	})
	if err != nil {
		answer(w, "billing", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, p)
}

const maxNote = 200

func clip(s string) string {
	if len(s) > maxNote {
		return s[:maxNote]
	}
	return s
}

// version is the newest published version of a school plan, with its price.
type version struct {
	planID, version, name string
	price                 int64
}

func latestVersion(ctx context.Context, tx pgx.Tx, plan string, today time.Time) (version, error) {
	var x version
	err := tx.QueryRow(ctx, `SELECT v.plan_id, v.version, p.name, v.price_term_minor FROM school_plan_versions v
		JOIN access_plans p ON p.id = v.plan_id
		WHERE v.plan_id = $1 AND p.payer = 'school' AND p.per_school AND p.active AND v.effective <= $2
		ORDER BY v.version DESC LIMIT 1`, plan, today).Scan(&x.planID, &x.version, &x.name, &x.price)
	if errors.Is(err, pgx.ErrNoRows) {
		return version{}, invalid("Choose one of Maple's school plans.")
	}
	if err != nil {
		return version{}, fmt.Errorf("plan: %w", err)
	}
	return x, nil
}

func priceOf(ctx context.Context, tx pgx.Tx, plan, ver string) (int64, error) {
	var n int64
	if err := tx.QueryRow(ctx, `SELECT price_term_minor FROM school_plan_versions WHERE plan_id = $1 AND version = $2`, plan, ver).Scan(&n); err != nil {
		return 0, fmt.Errorf("contract price: %w", err)
	}
	return n, nil
}

// prorate is the price difference for the days left in the term, to the nearest shilling.
func prorate(diff int64, term Term, today time.Time) (int64, error) {
	start, err1 := time.Parse(time.DateOnly, term.Start)
	end, err2 := time.Parse(time.DateOnly, term.End)
	if err1 != nil || err2 != nil {
		return 0, refusal{status: http.StatusConflict, code: "no_term", detail: "Set the school's current term first, so Maple can work out the rest of the term."}
	}
	total := int64(end.Sub(start).Hours() / 24)
	if total < 1 {
		total = 1
	}
	left := min(total, max(0, int64(end.Sub(today).Hours()/24)))
	return (diff*left + total/2) / total, nil
}

type changeOut struct {
	Kind         string `json:"kind"`
	ChargeNowUGX int64  `json:"charge_now_ugx"`
	Page         Page   `json:"page"`
}

// change moves the school to another plan: a dearer plan now, with the rest of the term's difference on the next
// invoice; a cheaper plan at the renewal; the current plan again cancels a waiting change.
func (h *Handler) change(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	var in struct {
		PlanID string `json:"plan_id"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose the plan to move to.")
		return
	}
	var out changeOut
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if !v.canChange() {
			return forbidden("Only the headteacher or deputy changes the school's Maple plan.")
		}
		var err error
		out.Kind, out.ChargeNowUGX, err = h.applyChange(r.Context(), tx, v, in.PlanID)
		if err != nil {
			return err
		}
		out.Page, err = h.build(r.Context(), tx, v)
		return err
	})
	if err != nil {
		answer(w, "change plan", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) applyChange(ctx context.Context, tx pgx.Tx, v viewer, planID string) (string, int64, error) {
	today := h.today()
	to, err := latestVersion(ctx, tx, planID, today)
	if err != nil {
		return "", 0, err
	}
	s, err := ensureSub(ctx, tx, v.school, today)
	if err != nil {
		return "", 0, err
	}
	who, err := personName(ctx, tx, v.id)
	if err != nil {
		return "", 0, err
	}
	setPlan := func() error {
		_, err := tx.Exec(ctx, `UPDATE access_subscriptions SET plan_id = $2, plan_version = $3, next_plan_id = NULL, next_plan_version = NULL,
			next_billing = NULL, started_on = coalesce(started_on, $4), updated_at = now() WHERE id = $1`, s.id, to.planID, to.version, today)
		return err
	}
	if s.planID == "" {
		if err := setPlan(); err != nil {
			return "", 0, fmt.Errorf("start plan: %w", err)
		}
		return "start", 0, event(ctx, tx, s.id, "created", to.price, clip(to.name+" chosen by "+who))
	}
	if s.planID == to.planID {
		if s.nextID == "" {
			return "", 0, invalid("The school is already on " + to.name + ".")
		}
		if _, err := tx.Exec(ctx, `UPDATE access_subscriptions SET next_plan_id = NULL, next_plan_version = NULL, next_billing = NULL,
			updated_at = now() WHERE id = $1`, s.id); err != nil {
			return "", 0, fmt.Errorf("keep plan: %w", err)
		}
		return "kept", 0, event(ctx, tx, s.id, "change_cancelled", 0, clip("Waiting change cancelled by "+who+"; the school stays on "+to.name))
	}
	from, err := priceOf(ctx, tx, s.planID, s.planVersion)
	if err != nil {
		return "", 0, err
	}
	if to.price <= from {
		if _, err := tx.Exec(ctx, `UPDATE access_subscriptions SET next_plan_id = $2, next_plan_version = $3, next_billing = billing,
			updated_at = now() WHERE id = $1`, s.id, to.planID, to.version); err != nil {
			return "", 0, fmt.Errorf("downgrade: %w", err)
		}
		return "downgrade", 0, event(ctx, tx, s.id, "downgrade", 0, clip(to.name+" from the renewal, chosen by "+who))
	}
	term, _, err := currentTerm(ctx, tx, v.school, today)
	if err != nil {
		return "", 0, err
	}
	charge, err := prorate(to.price-from, term, today)
	if err != nil {
		return "", 0, err
	}
	if err := setPlan(); err != nil {
		return "", 0, fmt.Errorf("upgrade: %w", err)
	}
	if charge > 0 {
		if _, err := tx.Exec(ctx, `INSERT INTO school_plan_charges (subscription_id, amount_minor, note, created_by) VALUES ($1, $2, $3, $4)`,
			s.id, charge, clip("Upgrade to "+to.name+" for the rest of "+term.Label), v.id); err != nil {
			return "", 0, fmt.Errorf("upgrade charge: %w", err)
		}
	}
	return "upgrade", charge, event(ctx, tx, s.id, "upgrade", charge, clip("Upgraded to "+to.name+" by "+who))
}

const seatsDetail = "Extra seats are priced in your contract with Maple. A quote request has been sent to your account manager."

// seats asks Maple's account manager for a quote for more learner seats, at most once a day.
func (h *Handler) seats(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		return requestSeats(r.Context(), tx, v, h.today())
	})
	if err != nil {
		answer(w, "seat request", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"detail": seatsDetail})
}

func requestSeats(ctx context.Context, tx pgx.Tx, v viewer, today time.Time) error {
	s, err := readSub(ctx, tx, v.school, true)
	if err != nil {
		return err
	}
	if s.planID == "" {
		return refusal{status: http.StatusConflict, code: "no_plan", detail: "Choose a plan first; extra seats are added to a plan."}
	}
	var asked bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM access_subscription_events WHERE subscription_id = $1 AND kind = 'seat_request'
		AND (at AT TIME ZONE 'Africa/Kampala')::date = $2)`, s.id, today).Scan(&asked); err != nil {
		return fmt.Errorf("seat requests: %w", err)
	}
	if asked {
		return nil
	}
	who, err := personName(ctx, tx, v.id)
	if err != nil {
		return err
	}
	return event(ctx, tx, s.id, "seat_request", 0, clip("Quote for extra learner seats asked for by "+who))
}
