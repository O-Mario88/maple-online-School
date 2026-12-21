package main

import (
	"fmt"
	"maps"
	"slices"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// accessDesigns is the export's plans for each payer and how far into the free month the sample is.
type accessDesigns struct {
	Plans map[string][]struct {
		ID       string   `json:"id"`
		Tier     string   `json:"tier"`
		Name     string   `json:"name"`
		Short    string   `json:"short"`
		Monthly  int64    `json:"monthly"`
		Blurb    string   `json:"blurb"`
		Features []string `json:"features"`
		Icon     string   `json:"icon"`
		Tint     string   `json:"tint"`
		Popular  bool     `json:"popular"`
	} `json:"plans"`
	TrialDaysUsed map[string]int `json:"trialDaysUsed"`
}

// payerRoles: whose free month each kind of plan is (a school's is the school's own).
var payerRoles = map[string]string{"learner": "student", "teacher": "teacher"}

// trialStartFor is the day a free month began when the sample has used this many days of it by today in Kampala.
func trialStartFor(now time.Time, used int) time.Time {
	y, m, d := now.In(seedZone).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC).AddDate(0, 0, -used)
}

// seedAccess puts the sample's plans on sale and starts everyone's free month where the sample has it.
func (s *seeder) seedAccess() error {
	q := dbgen.New(s.pool)
	for payer, list := range s.data.Access.Plans {
		for i, p := range list {
			tier := pgtype.Text{String: p.Tier, Valid: p.Tier != ""}
			err := q.UpsertAccessPlan(s.ctx, dbgen.UpsertAccessPlanParams{
				ID: p.ID, Payer: payer, Name: p.Name, Short: p.Short, Tier: tier, MonthlyMinor: minor(p.Monthly), Currency: currency,
				Blurb: p.Blurb, Features: p.Features, Icon: p.Icon, Tint: p.Tint, Popular: p.Popular, Position: int32(i),
			})
			if err != nil {
				return fmt.Errorf("plan %s: %w", p.ID, err)
			}
		}
	}
	now := time.Now()
	for payer, role := range payerRoles {
		start := trialStartFor(now, s.data.Access.TrialDaysUsed[payer])
		err := s.exec(`
			INSERT INTO access_subscriptions (payer, user_id, trial_start)
			SELECT $1, id, $2 FROM accounts_user WHERE role = $3
			ON CONFLICT (payer, user_id) WHERE user_id IS NOT NULL DO UPDATE SET trial_start = EXCLUDED.trial_start`, payer, start, role)
		if err != nil {
			return fmt.Errorf("%s free months: %w", payer, err)
		}
	}
	start := pgtype.Date{Time: trialStartFor(now, s.data.Access.TrialDaysUsed["school"]), Valid: true}
	for _, fake := range slices.Sorted(maps.Keys(s.schools)) {
		school := s.schools[fake]
		if err := q.UpsertSchoolSubscription(s.ctx, dbgen.UpsertSchoolSubscriptionParams{SchoolID: pgtype.Int8{Int64: school, Valid: true}, TrialStart: start}); err != nil {
			return fmt.Errorf("school free month: %w", err)
		}
	}
	return nil
}
