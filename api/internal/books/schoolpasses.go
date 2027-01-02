package books

// A school's learners each have their own Maple plan, paid from any phone the school is given (Edwin, 31 December 2026:
// the parent's; 2 January 2027: any number, a relative's or a sponsor's too). While the school is set up, or when a
// learner joins later, its staff ask for the payment: the network shows the request on that phone, whoever pays enters
// their own PIN, and the plan starts once the provider confirms it (confirmPass). Until then
// the learner stays on the Free plan. The school never sees or types a PIN, and nothing here marks a plan as paid.

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"slices"
	"strconv"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/momo"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	learnerPlansPath = "/api/v1/schools/{school}/learner-plans/"

	// maxAsked is how many parents one press asks, and chargesAtOnce how many of them the provider is asked at a time.
	maxAsked      = 50
	chargesAtOnce = 8
	// pinMinutes is how long a request waits for the parent's PIN before the school may ask again.
	pinMinutes = 10
	// renewDays is how near the end of the paid days a parent may be asked for the next ones.
	renewDays = 14

	kes = "KES"
	// noAnswer is the reason shown once a request has waited its time.
	noAnswer = "No answer yet"
)

// How a learner's plan stands.
const (
	planPaid     = "paid"
	planWaiting  = "waiting"
	planNotPaid  = "not_paid"
	planNotAsked = "not_asked"
	planNoPhone  = "no_phone"
)

var (
	passCycles  = []string{"Monthly", "Termly", "Annual"}
	networkName = map[string]string{momo.MTN: "MTN", momo.Airtel: "Airtel", momo.MPesa: "M-Pesa"}

	errNoSchool       = refused{http.StatusNotFound, "not_found", "Not found."}
	errNotSchoolStaff = refused{http.StatusForbidden, "permission_denied", "Only the school's leaders and registrar ask for learners' payments."}
)

// LearnerPlans is the school's learners with the plan each has or could have, in the money the school's parents pay in.
type LearnerPlans struct {
	Currency string `json:"currency"`
	// Closed says why no parent can be asked now; empty when they can.
	Closed   string           `json:"closed"`
	Plans    []PassChoice     `json:"plans"`
	Learners []LearnerOnAPlan `json:"learners"`
}

// PassChoice is a plan on sale to learners with what each cycle of it costs.
type PassChoice struct {
	ID     string      `json:"id"`
	Name   string      `json:"name"`
	Prices []PassPrice `json:"prices"`
}

type PassPrice struct {
	Billing string `json:"billing"`
	Months  int    `json:"months"`
	Off     int64  `json:"off"`
	Amount  int64  `json:"amount"`
	ugx     int64
}

// LearnerOnAPlan is one learner. Plan, Billing and Amount are of the last request, or of the plan already paid.
type LearnerOnAPlan struct {
	ID        int64   `json:"id"`
	Name      string  `json:"name"`
	Class     string  `json:"class"`
	Phone     string  `json:"phone"`
	Network   string  `json:"network"`
	Status    string  `json:"status"`
	Reason    string  `json:"reason"`
	PaidUntil *string `json:"paid_until"`
	Plan      *string `json:"plan"`
	Billing   *string `json:"billing"`
	Amount    *int64  `json:"amount"`
	// CanAsk is whether the parent may be asked now.
	CanAsk bool `json:"can_ask"`
	method string
}

func (h *Handler) mountSchoolPasses(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore)
		r.Get(learnerPlansPath, h.learnerPlans)
		r.Put(learnerPlansPath+"phones/{learner}/", h.setParentPhone)
		r.Post(learnerPlansPath+"requests/", h.askParents)
	})
}

// plansSchool is a school whose parents are asked: its country and the money they pay in.
type plansSchool struct {
	id       int64
	country  string
	currency string
	// rate turns Uganda shillings into the school's money.
	rate   float64
	closed string
}

// staffSchool is the school in the path, once the caller is known to be one of its leaders or its registrar.
func (h *Handler) staffSchool(ctx context.Context, tx pgx.Tx, r *http.Request) (plansSchool, error) {
	s := plansSchool{currency: ugx, rate: 1}
	var err error
	if s.id, err = strconv.ParseInt(chi.URLParam(r, "school"), 10, 64); err != nil || s.id <= 0 {
		return s, errNoSchool
	}
	var allowed bool
	if err := tx.QueryRow(ctx, `SELECT i.country_code, EXISTS (SELECT 1 FROM institutions_institutionmembership m
			WHERE m.user_id = $2 AND m.institution_id = i.id AND m.status = 'active' AND m.role = ANY($3))
		FROM institutions_institution i WHERE i.id = $1`, s.id, identity.UserFrom(ctx).ID, roles.Admissions).Scan(&s.country, &allowed); errors.Is(err, pgx.ErrNoRows) {
		return s, errNoSchool
	} else if err != nil {
		return s, fmt.Errorf("the school asking parents: %w", err)
	}
	if !allowed {
		return s, errNotSchoolStaff
	}
	if err := h.priced(ctx, tx, &s); err != nil {
		return s, err
	}
	return s, nil
}

// priced sets the money a school's parents pay in, or why they can't be asked yet. Kenyan prices are Maple's prices in
// Uganda shillings at Maple's own exchange rate.
func (h *Handler) priced(ctx context.Context, tx pgx.Tx, s *plansSchool) error {
	methods := []string{momo.MTN, momo.Airtel}
	switch s.country {
	case "UG":
	case "KE":
		methods, s.currency = []string{momo.MPesa, momo.Airtel}, kes
		err := tx.QueryRow(ctx, `SELECT per_ugx::float8 FROM maple_fx_rates WHERE currency = $1`, kes).Scan(&s.rate)
		if errors.Is(err, pgx.ErrNoRows) {
			s.closed = "Maple has no prices in Kenyan shillings yet."
			return nil
		}
		if err != nil {
			return fmt.Errorf("the Kenyan shilling's rate: %w", err)
		}
	default:
		s.closed = "Paying from a phone works in Uganda and Kenya for now."
		return nil
	}
	if !slices.ContainsFunc(methods, func(m string) bool { return h.providers[m] != nil }) {
		s.closed = "Maple isn't connected to the mobile money networks yet, so nobody can be asked to pay."
	}
	return nil
}

func (s plansSchool) amount(inUGX int64) int64 { return int64(math.Round(float64(inUGX) * s.rate)) }

// passChoices is every plan on sale to learners, cheapest first, in the school's money.
func passChoices(ctx context.Context, tx pgx.Tx, s plansSchool) ([]PassChoice, error) {
	out := []PassChoice{}
	if s.closed != "" {
		return out, nil
	}
	rows, err := tx.Query(ctx, `SELECT id, name, monthly_minor FROM access_plans WHERE payer = 'learner' AND active AND monthly_minor > 0 ORDER BY monthly_minor, id`)
	if err != nil {
		return nil, fmt.Errorf("the learners' plans: %w", err)
	}
	return pgx.AppendRows(out, rows, func(row pgx.CollectableRow) (PassChoice, error) {
		var c PassChoice
		var monthly int64
		if err := row.Scan(&c.ID, &c.Name, &monthly); err != nil {
			return c, err
		}
		monthly /= accessMinorPerUGX
		for _, cycle := range passCycles {
			months := access.CycleMonths(cycle)
			p := PassPrice{Billing: cycle, Months: months, ugx: access.CycleCharge("learner", monthly, cycle)}
			p.Amount = s.amount(p.ugx)
			p.Off = 100 - p.ugx*100/(monthly*int64(months))
			c.Prices = append(c.Prices, p)
		}
		return c, nil
	})
}

// readLearnerPlans lists the school's learners by name, or the one named.
func readLearnerPlans(ctx context.Context, tx pgx.Tx, s plansSchool, only int64, today, now time.Time) ([]LearnerOnAPlan, error) {
	rows, err := tx.Query(ctx, `
		SELECT u.id, u.full_name, COALESCE(cl.title, ''), COALESCE(ph.phone, ''), sub.paid_until, sub.plan_id, sub.billing,
		       o.plan_id, o.billing, o.status, o.reason, o.created_at, COALESCE(o.amount_minor / CASE o.currency WHEN 'KES' THEN 100 ELSE $4::bigint END, o.amount_ugx)
		  FROM institutions_institutionmembership m
		  JOIN accounts_user u ON u.id = m.user_id
		  LEFT JOIN school_parent_phones ph ON ph.school_id = m.institution_id AND ph.learner_id = m.user_id
		  LEFT JOIN LATERAL (SELECT c.title FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
			WHERE e.student_id = m.user_id AND e.status = 'active' AND c.institution_id = m.institution_id AND (c.is_stream OR c.institution_subject_id IS NULL)
			ORDER BY c.is_stream DESC, c.id LIMIT 1) cl ON true
		  LEFT JOIN access_subscriptions sub ON sub.payer = 'learner' AND sub.user_id = m.user_id AND sub.plan_id IS NOT NULL AND sub.paid_until >= $3
		  LEFT JOIN LATERAL (SELECT * FROM access_pass_orders o WHERE o.school_id = m.institution_id AND o.learner_id = m.user_id ORDER BY o.id DESC LIMIT 1) o ON true
		 WHERE m.institution_id = $1 AND m.role = 'student' AND m.status = 'active' AND $2::bigint IN (0, m.user_id)
		 ORDER BY u.full_name, u.id`, s.id, only, pgDate(today), accessMinorPerUGX)
	if err != nil {
		return nil, fmt.Errorf("the learners' plans: %w", err)
	}
	out, err := pgx.AppendRows([]LearnerOnAPlan{}, rows, func(row pgx.CollectableRow) (LearnerOnAPlan, error) {
		var l LearnerOnAPlan
		var paid pgtype.Date
		var hasPlan, hasBilling, plan, billing, status, reason *string
		var asked *time.Time
		var amount *int64
		if err := row.Scan(&l.ID, &l.Name, &l.Class, &l.Phone, &paid, &hasPlan, &hasBilling, &plan, &billing, &status, &reason, &asked, &amount); err != nil {
			return l, err
		}
		if l.Phone != "" {
			_, l.method, _ = momo.Number(s.country, l.Phone)
			l.Network = networkName[l.method]
		}
		l.Plan, l.Billing, l.Amount = plan, billing, amount
		waiting := status != nil && *status == "pending" && now.Sub(*asked) < pinMinutes*time.Minute
		switch {
		case waiting:
			l.Status = planWaiting
		case paid.Valid:
			until := paid.Time.Format(time.DateOnly)
			l.Status, l.PaidUntil, l.Plan, l.Billing = planPaid, &until, hasPlan, hasBilling
		case l.Phone == "":
			l.Status = planNoPhone
		case status == nil || *status == "paid":
			l.Status = planNotAsked
		case *status == "pending":
			l.Status, l.Reason = planNotPaid, noAnswer
		default:
			l.Status, l.Reason = planNotPaid, *reason
		}
		l.CanAsk = !waiting && l.method != "" && s.closed == "" && (!paid.Valid || !paid.Time.After(today.AddDate(0, 0, renewDays)))
		return l, nil
	})
	if err != nil {
		return nil, fmt.Errorf("the learners' plans: %w", err)
	}
	return out, nil
}

func (h *Handler) plansPage(ctx context.Context, tx pgx.Tx, s plansSchool, only int64) (LearnerPlans, error) {
	plans, err := passChoices(ctx, tx, s)
	if err != nil {
		return LearnerPlans{}, err
	}
	learners, err := readLearnerPlans(ctx, tx, s, only, h.today(), h.now())
	return LearnerPlans{Currency: s.currency, Closed: s.closed, Plans: plans, Learners: learners}, err
}

// learnerPlans lists the school's learners, or the one in ?learner=.
func (h *Handler) learnerPlans(w http.ResponseWriter, r *http.Request) {
	only, err := strconv.ParseInt(r.URL.Query().Get("learner"), 10, 64)
	if err != nil {
		only = 0
	}
	h.onPlans(w, r, "learners' plans", only, func(context.Context, pgx.Tx, plansSchool) error { return nil })
}

// onPlans runs a change in the school's plans and answers with how they then stand.
func (h *Handler) onPlans(w http.ResponseWriter, r *http.Request, what string, only int64, do func(ctx context.Context, tx pgx.Tx, s plansSchool) error) {
	var out LearnerPlans
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		s, err := h.staffSchool(r.Context(), tx, r)
		if err != nil {
			return err
		}
		if err := do(r.Context(), tx, s); err != nil {
			return err
		}
		out, err = h.plansPage(r.Context(), tx, s, only)
		return err
	})
	if err != nil {
		fail(w, what, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// setParentPhone keeps the number the school asks a learner's parent on.
func (h *Handler) setParentPhone(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Phone string `json:"phone"`
	}
	learner, err := strconv.ParseInt(chi.URLParam(r, "learner"), 10, 64)
	if err != nil || learner <= 0 {
		fail(w, "a parent's number", errNoSchool)
		return
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Type the phone number that pays.")
		return
	}
	h.onPlans(w, r, "a parent's number", learner, func(ctx context.Context, tx pgx.Tx, s plansSchool) error {
		phone, _, ok := momo.Number(s.country, in.Phone)
		if !ok {
			detail := "Type an MTN or Airtel number, such as 0772 410 226."
			if s.country == "KE" {
				detail = "Type a Safaricom or Airtel number, such as 0712 345 678."
			}
			return refused{http.StatusBadRequest, "invalid", detail}
		}
		tag, err := tx.Exec(ctx, `INSERT INTO school_parent_phones (school_id, learner_id, phone, set_by)
			SELECT m.institution_id, m.user_id, $3, $4 FROM institutions_institutionmembership m
			 WHERE m.institution_id = $1 AND m.user_id = $2 AND m.role = 'student' AND m.status = 'active' LIMIT 1
			ON CONFLICT (school_id, learner_id) DO UPDATE SET phone = EXCLUDED.phone, set_by = EXCLUDED.set_by, set_at = now()`,
			s.id, learner, phone, identity.UserFrom(ctx).ID)
		if err != nil {
			return fmt.Errorf("keep a parent's number: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return errNoSchool
		}
		return nil
	})
}

type askedParent struct {
	Learner int64  `json:"learner_id"`
	Plan    string `json:"plan"`
	Billing string `json:"billing"`
}

// parentCharge is a request to send once its order is recorded.
type parentCharge struct {
	order  int64
	charge finance.Charge
}

// askParents records a request for each learner chosen, then has the parents' networks show it on their phones.
func (h *Handler) askParents(w http.ResponseWriter, r *http.Request) {
	var in struct {
		// Agreed is the school saying these parents agreed and have their phone and the money ready.
		Agreed   bool          `json:"agreed"`
		Learners []askedParent `json:"learners"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || len(in.Learners) == 0 || len(in.Learners) > maxAsked {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("Tick from 1 to %d learners whose payment is agreed.", maxAsked))
		return
	}
	if !in.Agreed {
		httpx.WriteError(w, http.StatusBadRequest, "not_agreed", "Ask only people who have agreed and have the phone and the money ready.")
		return
	}
	ctx := r.Context()
	var s plansSchool
	var charges []parentCharge
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) (err error) {
		if s, err = h.staffSchool(ctx, tx, r); err != nil {
			return err
		}
		charges, err = h.orderForParents(ctx, tx, s, in.Learners)
		return err
	})
	if err != nil {
		fail(w, "ask parents to pay", err)
		return
	}
	h.sendCharges(ctx, charges)
	var out LearnerPlans
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) (err error) {
		out, err = h.plansPage(ctx, tx, s, 0)
		return err
	})
	if err != nil {
		fail(w, "ask parents to pay", err)
		return
	}
	httpx.WriteJSON(w, http.StatusAccepted, out)
}

// orderForParents records every request, or none when one of them can't be sent. Each learner's place at the school is
// held first, so two staff pressing together ask a parent once.
func (h *Handler) orderForParents(ctx context.Context, tx pgx.Tx, s plansSchool, asked []askedParent) ([]parentCharge, error) {
	if s.closed != "" {
		return nil, refused{http.StatusServiceUnavailable, "no_provider", s.closed}
	}
	ids := make([]int64, len(asked))
	for i, a := range asked {
		ids[i] = a.Learner
	}
	if _, err := tx.Exec(ctx, `SELECT 1 FROM institutions_institutionmembership WHERE institution_id = $1 AND role = 'student' AND user_id = ANY($2)
		ORDER BY id FOR UPDATE`, s.id, ids); err != nil {
		return nil, fmt.Errorf("hold the learners asked for: %w", err)
	}
	plans, err := passChoices(ctx, tx, s)
	if err != nil {
		return nil, err
	}
	list, err := readLearnerPlans(ctx, tx, s, 0, h.today(), h.now())
	if err != nil {
		return nil, err
	}
	learners := make(map[int64]LearnerOnAPlan, len(list))
	for _, l := range list {
		learners[l.ID] = l
	}
	out := make([]parentCharge, 0, len(asked))
	for _, a := range asked {
		l, ok := learners[a.Learner]
		if !ok {
			return nil, refused{http.StatusBadRequest, "invalid", "One of these learners is no longer at the school."}
		}
		price, err := h.mayAsk(ctx, tx, plans, l, a)
		if err != nil {
			return nil, err
		}
		delete(learners, a.Learner) // a learner named twice is asked for once, and refused the second time
		minor := price.Amount * minorPer(s.currency)
		if s.currency == ugx {
			minor = price.Amount * accessMinorPerUGX
		}
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO access_pass_orders (learner_id, plan_id, billing, amount_ugx, method, phone, school_id, asked_by, currency, amount_minor)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`, l.ID, a.Plan, a.Billing, price.ugx, l.method, l.Phone, s.id,
			identity.UserFrom(ctx).ID, s.currency, minor).Scan(&id); err != nil {
			return nil, fmt.Errorf("record a request to a parent: %w", err)
		}
		out = append(out, parentCharge{order: id, charge: finance.Charge{PaymentID: id, AmountMinor: minor, Currency: s.currency, Phone: l.Phone, Method: l.method}})
	}
	return out, nil
}

// mayAsk is the price a parent is asked for, or why they can't be asked now.
func (h *Handler) mayAsk(ctx context.Context, tx pgx.Tx, plans []PassChoice, l LearnerOnAPlan, a askedParent) (PassPrice, error) {
	no := func(code, detail string) (PassPrice, error) {
		return PassPrice{}, refused{http.StatusConflict, code, l.Name + " " + detail}
	}
	p := slices.IndexFunc(plans, func(c PassChoice) bool { return c.ID == a.Plan })
	if p < 0 {
		return PassPrice{}, refused{http.StatusBadRequest, "invalid", "Choose one of the plans on sale to learners."}
	}
	c := slices.IndexFunc(plans[p].Prices, func(x PassPrice) bool { return x.Billing == a.Billing })
	switch {
	case c < 0:
		return PassPrice{}, refused{http.StatusBadRequest, "invalid", "Choose a month, a term or a year."}
	case l.Status == planWaiting:
		return no("waiting", "is waiting for the PIN of whoever pays. Give them a few minutes.")
	case l.method == "":
		return no("no_phone", "has no phone number that can be asked to pay. Add one first.")
	case !l.CanAsk:
		return no("paid", "is already paid for.")
	case h.providers[l.method] == nil:
		return PassPrice{}, refused{http.StatusServiceUnavailable, "no_provider", fmt.Sprintf("%s isn't connected yet.", networkName[l.method])}
	}
	if l.Status == planPaid && l.Plan != nil {
		var dearer bool
		if err := tx.QueryRow(ctx, `SELECT (SELECT monthly_minor FROM access_plans WHERE id = $1) > (SELECT monthly_minor FROM access_plans WHERE id = $2)`, *l.Plan, a.Plan).Scan(&dearer); err != nil {
			return PassPrice{}, fmt.Errorf("compare the plans: %w", err)
		}
		if dearer {
			return no("paid", "can move to a cheaper plan once the days already paid for end.")
		}
	}
	return plans[p].Prices[c], nil
}

// sendCharges has the providers show each request, a few at a time. One a provider can't start is marked so, and the
// school may ask again.
func (h *Handler) sendCharges(ctx context.Context, charges []parentCharge) {
	// A request that has begun is finished even if the school closes the page.
	ctx = context.WithoutCancel(ctx)
	var wg sync.WaitGroup
	slots := make(chan struct{}, chargesAtOnce)
	for _, c := range charges {
		wg.Add(1)
		slots <- struct{}{}
		go func() {
			defer func() { <-slots; wg.Done() }()
			provider := h.providers[c.charge.Method]
			ref, err := provider.Charge(ctx, c.charge)
			if err != nil {
				slog.Warn("books: ask a parent", "order", c.order, "err", err)
				h.failOrder(ctx, c.order, "The network couldn't send the request")
				return
			}
			if _, err := h.pool.Exec(ctx, `UPDATE access_pass_orders SET provider = $2, provider_reference = $3 WHERE id = $1`, c.order, provider.Name(), ref); err != nil {
				slog.Error("books: keep the provider's reference", "order", c.order, "err", err)
			}
		}()
	}
	wg.Wait()
}

// tellPlanPaid tells the learner and the parents linked to them that the plan is paid.
func tellPlanPaid(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, learner int64, plan string, until time.Time) error {
	day := until.Format("2 Jan 2006")
	return tellAboutPlan(ctx, tx, q, learner, "plan_paid", func(name string) (inbox.Note, inbox.Note) {
		return inbox.Note{Title: "Your " + plan + " plan is paid", Body: "It runs until " + day + "."},
			inbox.Note{Title: name + "'s Maple plan is paid", Body: "The " + plan + " plan runs until " + day + "."}
	})
}

// tellPlanNotPaid tells them that a payment for the plan didn't go through, so nobody waits for a plan that isn't
// coming. The provider's own words stay out of it: they can name an account.
func tellPlanNotPaid(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, o storedOrder) error {
	plan, err := q.CommandPlanPrice(ctx, o.plan)
	if err != nil {
		return fmt.Errorf("the order's plan: %w", err)
	}
	return tellAboutPlan(ctx, tx, q, o.learner, "plan_not_paid", func(name string) (inbox.Note, inbox.Note) {
		const body = "No plan was opened. Check the balance on the phone that pays, then try again."
		return inbox.Note{Title: "The payment for your " + plan.Name + " plan didn't go through", Body: body},
			inbox.Note{Title: "The payment for " + name + "'s Maple plan didn't go through", Body: body}
	})
}

func tellAboutPlan(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, learner int64, kind string, words func(name string) (learner, parent inbox.Note)) error {
	var name string
	var parents []int64
	if err := tx.QueryRow(ctx, `SELECT u.full_name, ARRAY(SELECT DISTINCT p.user_id FROM parent_portal_parentstudentlink l
		JOIN accounts_parentprofile p ON p.id = l.parent_profile_id JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
		WHERE sp.user_id = u.id AND l.consent_status = 'approved' ORDER BY p.user_id)
		FROM accounts_user u WHERE u.id = $1`, learner).Scan(&name, &parents); err != nil {
		return fmt.Errorf("the learner's parents: %w", err)
	}
	toLearner, toParent := words(name)
	toLearner.Kind, toLearner.Link = kind, "/learn/billing"
	toParent.Kind, toParent.Link = kind, "/family/settings?tab=children"
	if err := inbox.Notify(ctx, q, learner, toLearner); err != nil {
		return err
	}
	for _, p := range parents {
		if err := inbox.Notify(ctx, q, p, toParent); err != nil {
			return err
		}
	}
	return nil
}
