package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The learner billing design (learner.billingHub, /learn/billing) becomes the design learner's
// active study pass, saved payment methods, tutoring credit balance, referral code and verified
// purchase receipts in the local design database.

const billingDateLayout = "2 Jan 2006"

type billingSeed struct {
	planID        string
	cycle         string
	renews        time.Time
	autoRenew     bool
	creditBalance int
	usedThisMonth int
	autoTopUpOn   bool
	autoBelow     int
	autoAdd       int
	referralCode  string
	referralUGX   int64
	methods       []billingMethodSeed
	purchases     []billingPurchaseSeed
}

type billingMethodSeed struct {
	publicID string
	kind     string
	label    string
	sub      string
	primary  bool
}

type billingPurchaseSeed struct {
	receiptID   string
	title       string
	category    string
	amountUGX   int64
	methodLabel string
	iconKey     string
	purchasedAt time.Time
}

func billingCategoryOf(title string) (category, iconKey string) {
	lower := strings.ToLower(title)
	switch {
	case strings.Contains(lower, "credit"):
		return "credits", "buy-credits"
	case strings.Contains(lower, "bootcamp"):
		return "bootcamp", "buy-bootcamp"
	default:
		return "pass", "buy-pass"
	}
}

func learnerBillingFromExport(raw json.RawMessage) (billingSeed, error) {
	var hub struct {
		Current struct {
			Plan      string `json:"plan"`
			Cycle     string `json:"cycle"`
			Renews    string `json:"renews"`
			AutoRenew bool   `json:"autoRenew"`
		} `json:"current"`
		Credits struct {
			Balance       int `json:"balance"`
			UsedThisMonth int `json:"usedThisMonth"`
			Auto          struct {
				On    bool `json:"on"`
				Below int  `json:"below"`
				Add   int  `json:"add"`
			} `json:"auto"`
		} `json:"credits"`
		Methods []struct {
			ID      string `json:"id"`
			Kind    string `json:"kind"`
			Label   string `json:"label"`
			Sub     string `json:"sub"`
			Primary bool   `json:"primary"`
		} `json:"methods"`
		Purchases []struct {
			ID     string `json:"id"`
			Title  string `json:"title"`
			Amount int64  `json:"amount"`
			Date   string `json:"date"`
			Method string `json:"method"`
		} `json:"purchases"`
		Referral struct {
			Reward int64  `json:"reward"`
			Code   string `json:"code"`
		} `json:"referral"`
	}
	if err := json.Unmarshal(raw, &hub); err != nil {
		return billingSeed{}, fmt.Errorf("read the learner billing hub: %w", err)
	}
	renews, err := time.ParseInLocation(billingDateLayout, hub.Current.Renews, teacherHomeKampala)
	if err != nil {
		return billingSeed{}, fmt.Errorf("billing renewal date %q: %w", hub.Current.Renews, err)
	}
	out := billingSeed{
		planID:        hub.Current.Plan,
		cycle:         hub.Current.Cycle,
		renews:        renews,
		autoRenew:     hub.Current.AutoRenew,
		creditBalance: hub.Credits.Balance,
		usedThisMonth: hub.Credits.UsedThisMonth,
		autoTopUpOn:   hub.Credits.Auto.On,
		autoBelow:     hub.Credits.Auto.Below,
		autoAdd:       hub.Credits.Auto.Add,
		referralCode:  hub.Referral.Code,
		referralUGX:   hub.Referral.Reward,
		methods:       make([]billingMethodSeed, 0, len(hub.Methods)),
		purchases:     make([]billingPurchaseSeed, 0, len(hub.Purchases)),
	}
	for _, m := range hub.Methods {
		out.methods = append(out.methods, billingMethodSeed{
			publicID: m.ID, kind: m.Kind, label: m.Label, sub: m.Sub, primary: m.Primary,
		})
	}
	for i, p := range hub.Purchases {
		day, err := time.ParseInLocation(billingDateLayout, p.Date, teacherHomeKampala)
		if err != nil {
			return billingSeed{}, fmt.Errorf("purchase %q date %q: %w", p.ID, p.Date, err)
		}
		cat, icon := billingCategoryOf(p.Title)
		if cat == "credits" && i == len(hub.Purchases)-1 {
			icon = "buy-credits-2"
		}
		out.purchases = append(out.purchases, billingPurchaseSeed{
			receiptID:   p.ID,
			title:       p.Title,
			category:    cat,
			amountUGX:   p.Amount,
			methodLabel: p.Method,
			iconKey:     icon,
			purchasedAt: day.Add(12 * time.Hour),
		})
	}
	return out, nil
}

// seedLearnerBilling stores the design learner's billing state, payment methods and verified receipts.
func seedLearnerBilling(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, studentEmail string, now time.Time) (int, error) {
	var learner struct {
		BillingHub json.RawMessage `json:"billingHub"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.BillingHub) == 0 {
		return 0, fmt.Errorf("the export has no sample learner billing hub: %v", err)
	}
	seed, err := learnerBillingFromExport(learner.BillingHub)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var userID int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, studentEmail).Scan(&userID); err != nil {
			return fmt.Errorf("find design student %s: %w", studentEmail, err)
		}
		trialStart := trialStartFor(now, 0)
		_, err := tx.Exec(ctx, `
			INSERT INTO access_subscriptions (payer, user_id, trial_start, plan_id, paid_until, tier, billing_cycle, auto_renew, pending_plan_id, pending_cycle)
			VALUES ('learner', $1, $2, $3, $4, $3, $5, $6, NULL, NULL)
			ON CONFLICT (payer, user_id) WHERE user_id IS NOT NULL DO UPDATE
			SET plan_id = EXCLUDED.plan_id,
			    paid_until = EXCLUDED.paid_until,
			    tier = EXCLUDED.tier,
			    billing_cycle = EXCLUDED.billing_cycle,
			    auto_renew = EXCLUDED.auto_renew,
			    pending_plan_id = NULL,
			    pending_cycle = NULL,
			    updated_at = now()`,
			userID, trialStart, seed.planID, seed.renews, seed.cycle, seed.autoRenew)
		if err != nil {
			return fmt.Errorf("upsert learner subscription: %w", err)
		}

		_, err = tx.Exec(ctx, `
			INSERT INTO learner_billing_profiles (
				user_id, credit_balance, credits_used_this_month,
				auto_topup_on, auto_topup_below, auto_topup_add,
				referral_code, referral_reward_ugx
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
			ON CONFLICT (user_id) DO UPDATE SET
				credit_balance = EXCLUDED.credit_balance,
				credits_used_this_month = EXCLUDED.credits_used_this_month,
				auto_topup_on = EXCLUDED.auto_topup_on,
				auto_topup_below = EXCLUDED.auto_topup_below,
				auto_topup_add = EXCLUDED.auto_topup_add,
				referral_code = EXCLUDED.referral_code,
				referral_reward_ugx = EXCLUDED.referral_reward_ugx,
				updated_at = now()`,
			userID, seed.creditBalance, seed.usedThisMonth,
			seed.autoTopUpOn, seed.autoBelow, seed.autoAdd,
			seed.referralCode, seed.referralUGX)
		if err != nil {
			return fmt.Errorf("upsert learner billing profile: %w", err)
		}

		if _, err := tx.Exec(ctx, `DELETE FROM learner_payment_methods WHERE user_id = $1`, userID); err != nil {
			return fmt.Errorf("clear payment methods: %w", err)
		}
		for _, m := range seed.methods {
			if _, err := tx.Exec(ctx, `
				INSERT INTO learner_payment_methods (user_id, public_id, kind, label, sub, is_primary)
				VALUES ($1, $2, $3, $4, $5, $6)`,
				userID, m.publicID, m.kind, m.label, m.sub, m.primary); err != nil {
				return fmt.Errorf("insert payment method %s: %w", m.publicID, err)
			}
		}

		if _, err := tx.Exec(ctx, `DELETE FROM learner_billing_purchases WHERE user_id = $1`, userID); err != nil {
			return fmt.Errorf("clear billing purchases: %w", err)
		}
		for _, p := range seed.purchases {
			if _, err := tx.Exec(ctx, `
				INSERT INTO learner_billing_purchases (receipt_id, user_id, title, category, amount_ugx, method_label, icon_key, purchased_at)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
				p.receiptID, userID, p.title, p.category, p.amountUGX, p.methodLabel, p.iconKey, p.purchasedAt); err != nil {
				return fmt.Errorf("insert purchase %s: %w", p.receiptID, err)
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(seed.purchases), nil
}
