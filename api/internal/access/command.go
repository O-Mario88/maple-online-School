package access

import (
	"context"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	commandPath       = "/api/v1/command/subscriptions/"
	platformAdminRole = "admin"
)

// CommandSubscriptions is Maple Command's view of who pays for Maple: how many payers stand in each phase,
// the newest 200 payers on record with their standing, and each plan with how many pay for it now.
// Payers with no row yet (they joined and never chose) are in the free month that started when they joined.
type CommandSubscriptions struct {
	Today         string                `json:"today"`
	Counts        CommandPhaseCounts    `json:"counts"`
	Subscriptions []CommandSubscription `json:"subscriptions"`
	Plans         []CommandPlan         `json:"plans"`
}

type CommandPhaseCounts struct {
	Trial  int64 `json:"trial"`
	Paid   int64 `json:"paid"`
	Locked int64 `json:"locked"`
}

// CommandSubscription is one payer's standing; plan is empty until they pay for one.
type CommandSubscription struct {
	ID        int64  `json:"id"`
	Payer     string `json:"payer"`
	Name      string `json:"name"`
	Plan      string `json:"plan"`
	Phase     string `json:"phase"`
	TrialEnds string `json:"trial_ends"`
	PaidUntil string `json:"paid_until"`
}

// CommandPlan is a plan and how many payers it covers today. A school's price is per learner each month.
type CommandPlan struct {
	ID           string  `json:"id"`
	Payer        string  `json:"payer"`
	Name         string  `json:"name"`
	Tier         *string `json:"tier"`
	MonthlyMinor int64   `json:"monthly_minor"`
	Currency     string  `json:"currency"`
	Active       bool    `json:"active"`
	Paying       int64   `json:"paying"`
}

// Command reads every payer's standing on a day.
func (s *PostgresStore) Command(ctx context.Context, today time.Time) (CommandSubscriptions, error) {
	day := pgtype.Date{Time: dateOnly(today), Valid: true}
	counts, err := s.q.CommandSubscriptionCounts(ctx, day)
	if err != nil {
		return CommandSubscriptions{}, err
	}
	rows, err := s.q.CommandSubscriptions(ctx)
	if err != nil {
		return CommandSubscriptions{}, err
	}
	plans, err := s.q.CommandPlans(ctx, day)
	if err != nil {
		return CommandSubscriptions{}, err
	}
	out := CommandSubscriptions{
		Today:         dateOnly(today).Format(time.DateOnly),
		Counts:        CommandPhaseCounts{Trial: counts.Trial, Paid: counts.Paid, Locked: counts.Locked},
		Subscriptions: make([]CommandSubscription, 0, len(rows)),
		Plans:         make([]CommandPlan, 0, len(plans)),
	}
	for _, r := range rows {
		st := standingOn(subscription(r.TrialStart, r.PlanID, r.Tier, r.PaidUntil), today)
		out.Subscriptions = append(out.Subscriptions, CommandSubscription{
			ID: r.ID, Payer: r.Payer, Name: r.Name, Plan: r.PlanName, Phase: st.Phase, TrialEnds: st.TrialEnds, PaidUntil: st.PaidUntil,
		})
	}
	for _, p := range plans {
		var tier *string
		if p.Tier.Valid {
			tier = &p.Tier.String
		}
		out.Plans = append(out.Plans, CommandPlan{
			ID: p.ID, Payer: p.Payer, Name: p.Name, Tier: tier, MonthlyMinor: p.MonthlyMinor, Currency: p.Currency, Active: p.Active, Paying: p.Paying,
		})
	}
	return out, nil
}

func (h *Handler) command(w http.ResponseWriter, r *http.Request) {
	if identity.UserFrom(r.Context()).Role != platformAdminRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only Maple's platform admins see every subscription.")
		return
	}
	out, err := h.store.Command(r.Context(), time.Now().In(schoolZone))
	if err != nil {
		serverError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, http.StatusOK, out)
}
