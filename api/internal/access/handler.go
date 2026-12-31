package access

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const prefix = "/api/v1/access/"

// schoolZone is Kampala's clock (UTC+3 all year): a free month ends on the school's day.
var schoolZone = time.FixedZone("EAT", 3*60*60)

// Plan is a plan on sale to one kind of payer.
type Plan struct {
	ID           string   `json:"id"`
	Payer        string   `json:"payer"`
	Name         string   `json:"name"`
	Short        string   `json:"short"`
	Tier         *string  `json:"tier"`
	MonthlyMinor int64    `json:"monthly_minor"`
	Currency     string   `json:"currency"`
	Blurb        string   `json:"blurb"`
	Features     []string `json:"features"`
	Icon         string   `json:"icon"`
	Tint         string   `json:"tint"`
	Popular      bool     `json:"popular"`
}

// Access is a payer's standing and the plans they can buy.
type Access struct {
	Standing
	Payer      string `json:"payer"`
	TrialStart string `json:"trial_start"`
	Plan       string `json:"plan,omitempty"`
	Billing    string `json:"billing,omitempty"`
	RenewsOn   string `json:"renews_on,omitempty"`
	AutoRenew  bool   `json:"auto_renew"`
	// NextPlan and NextBilling are a cheaper pass waiting for the renewal date.
	NextPlan    string `json:"next_plan,omitempty"`
	NextBilling string `json:"next_billing,omitempty"`
	Plans       []Plan `json:"plans"`
	// FreeUse is what a learner has opened on the Free plan this month; nobody else has one.
	FreeUse *FreeUse `json:"free_use,omitempty"`
}

// Store is what the handler needs from the database.
type Store interface {
	Plans(ctx context.Context, payer string) ([]Plan, error)
	PersonSubscription(ctx context.Context, payer string, userID int64) (Subscription, error)
	SchoolSubscription(ctx context.Context, school int64) (Subscription, error)
	SchoolStaff(ctx context.Context, userID, school int64) (bool, error)
	FreeUse(ctx context.Context, learner int64, now time.Time) (FreeUse, error)
	OpenFree(ctx context.Context, learner int64, kind, item string, now time.Time) (FreeUse, bool, error)
}

type PostgresStore struct {
	q    *dbgen.Queries
	pool *pgxpool.Pool
}

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore {
	return &PostgresStore{q: dbgen.New(pool), pool: pool}
}

func (s *PostgresStore) Plans(ctx context.Context, payer string) ([]Plan, error) {
	rows, err := s.q.AccessPlans(ctx, payer)
	if err != nil {
		return nil, fmt.Errorf("access plans: %w", err)
	}
	out := make([]Plan, 0, len(rows))
	for _, r := range rows {
		p := Plan{ID: r.ID, Payer: r.Payer, Name: r.Name, Short: r.Short, MonthlyMinor: r.MonthlyMinor, Currency: r.Currency,
			Blurb: r.Blurb, Features: r.Features, Icon: r.Icon, Tint: r.Tint, Popular: r.Popular}
		if r.Tier.Valid {
			tier := r.Tier.String
			p.Tier = &tier
		}
		out = append(out, p)
	}
	return out, nil
}

func subscription(trialStart pgtype.Date, plan, tier pgtype.Text, paid pgtype.Date) Subscription {
	s := Subscription{TrialStart: trialStart.Time, PlanID: plan.String, Tier: tier.String}
	if paid.Valid {
		t := paid.Time
		s.PaidUntil = &t
	}
	return s
}

// PersonSubscription is a learner's or teacher's; without a row the free month started the day they joined.
func (s *PostgresStore) PersonSubscription(ctx context.Context, payer string, userID int64) (Subscription, error) {
	r, err := s.q.PersonSubscription(ctx, dbgen.PersonSubscriptionParams{Payer: payer, UserID: pgtype.Int8{Int64: userID, Valid: true}})
	if errors.Is(err, pgx.ErrNoRows) {
		joined, err := s.q.UserJoinedDay(ctx, userID)
		if err != nil {
			return Subscription{}, fmt.Errorf("joined day: %w", err)
		}
		return Subscription{TrialStart: joined.Time}, nil
	}
	if err != nil {
		return Subscription{}, fmt.Errorf("person subscription: %w", err)
	}
	sub := subscription(r.TrialStart, r.PlanID, r.Tier, r.PaidUntil)
	sub.Billing, sub.Cancelled = r.Billing, r.CancelledOn.Valid
	sub.NextPlan, sub.NextBilling = r.NextPlanID.String, r.NextBilling.String
	if r.RenewsOn.Valid {
		renews := r.RenewsOn.Time
		sub.RenewsOn = &renews
	}
	return sub, nil
}

// SchoolSubscription is a school's; without a row the free month started the day the school joined.
func (s *PostgresStore) SchoolSubscription(ctx context.Context, school int64) (Subscription, error) {
	r, err := s.q.SchoolSubscription(ctx, pgtype.Int8{Int64: school, Valid: true})
	if errors.Is(err, pgx.ErrNoRows) {
		joined, err := s.q.SchoolJoinedDay(ctx, school)
		if err != nil {
			return Subscription{}, fmt.Errorf("school joined day: %w", err)
		}
		return Subscription{TrialStart: joined.Time}, nil
	}
	if err != nil {
		return Subscription{}, fmt.Errorf("school subscription: %w", err)
	}
	return subscription(r.TrialStart, r.PlanID, r.Tier, r.PaidUntil), nil
}

func (s *PostgresStore) SchoolStaff(ctx context.Context, userID, school int64) (bool, error) {
	ok, err := s.q.SchoolStaffAt(ctx, dbgen.SchoolStaffAtParams{UserID: userID, InstitutionID: school, StaffRoles: roles.Staff})
	if err != nil {
		return false, fmt.Errorf("school staff: %w", err)
	}
	return ok, nil
}

// Handler serves a payer's access.
type Handler struct {
	store       Store
	requireUser func(http.Handler) http.Handler
}

func NewHandler(store Store, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{store: store, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.With(h.requireUser).Get(prefix, h.get)
	r.With(h.requireUser).Post(prefix+"free-opens/", h.openFree)
}

// A learner's plan is a student's own, a teacher's a teacher's; parents and Maple staff hold none.
var personPayer = map[string]string{"learner": "student", "teacher": "teacher"}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	payer := r.URL.Query().Get("payer")
	var sub Subscription
	var err error
	switch payer {
	case "learner", "teacher":
		if user.Role != personPayer[payer] {
			httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only a "+payer+" has a "+payer+"'s plan.")
			return
		}
		sub, err = h.store.PersonSubscription(r.Context(), payer, user.ID)
	case "school":
		school, perr := strconv.ParseInt(r.URL.Query().Get("school"), 10, 64)
		if perr != nil || school <= 0 {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose the school (?school=).")
			return
		}
		staff, serr := h.store.SchoolStaff(r.Context(), user.ID, school)
		if serr != nil {
			serverError(w, serr)
			return
		}
		if !staff {
			httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only the school's staff see its plan.")
			return
		}
		sub, err = h.store.SchoolSubscription(r.Context(), school)
	default:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "payer is learner, teacher or school.")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	plans, err := h.store.Plans(r.Context(), payer)
	if err != nil {
		serverError(w, err)
		return
	}
	out := Access{
		Standing: standingOn(sub, time.Now().In(schoolZone)), Payer: payer,
		TrialStart: sub.TrialStart.Format(time.DateOnly), Plan: sub.PlanID, Plans: plans,
		Billing: sub.Billing, AutoRenew: sub.PlanID != "" && !sub.Cancelled, NextPlan: sub.NextPlan, NextBilling: sub.NextBilling,
	}
	if payer == "learner" {
		use, err := h.store.FreeUse(r.Context(), user.ID, time.Now())
		if err != nil {
			serverError(w, err)
			return
		}
		out.FreeUse = &use
	}
	if sub.RenewsOn != nil {
		out.RenewsOn = sub.RenewsOn.Format(time.DateOnly)
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func serverError(w http.ResponseWriter, err error) {
	slog.Error("access", "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
