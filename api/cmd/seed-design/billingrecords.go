package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// The design learner's own billing records (learner.billingHub): their saved methods and Study Credits top-ups,
// stored as their records so /learn/billing draws them from the API. The sample's balance is more than its top-ups
// add up to; the difference is brought forward as an earlier top-up in the wallet, outside the purchase list.

// sampleBillingDay is how the sample writes a day: its dates move by how far today is past its own.
const sampleBillingDay = "2 Jan 2006"

// broughtForwardKey is the ledger key of the design learner's balance from before the sample's top-ups.
const broughtForwardKey = "design:studycredits:brought-forward"

// broughtForwardDays: the brought-forward balance is dated this long before today, outside the 30-day cap.
const broughtForwardDays = 90

type billingMethod struct {
	Kind, Phone, Brand, Last4, Expiry string
	Primary                           bool
}

type billingTopUp struct {
	Ref, Method, Phone string
	Amount             int64
	At                 time.Time
}

type billingRecords struct {
	Methods        []billingMethod
	TopUps         []billingTopUp
	BroughtForward int64
}

type exportedBillingRecords struct {
	Today   string `json:"today"`
	Credits struct {
		Balance int64 `json:"balance"`
	} `json:"credits"`
	Methods []struct {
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
}

// topUpMethods: a sample method's kind as a top-up's.
var topUpMethods = map[string]string{"mtn": "mtn_momo", "airtel": "airtel_money", "card": "card"}

// billingRecordsFromExport reads the sample learner's methods and top-ups, their dates moved to today.
func billingRecordsFromExport(raw json.RawMessage, today time.Time) (billingRecords, error) {
	var s exportedBillingRecords
	if err := json.Unmarshal(raw, &s); err != nil {
		return billingRecords{}, fmt.Errorf("read the sample billing records: %w", err)
	}
	day, err := time.ParseInLocation(sampleBillingDay, s.Today, seedZone)
	if err != nil {
		return billingRecords{}, fmt.Errorf("the sample billing day %q: %w", s.Today, err)
	}
	shift := daysBetween(day, today.In(seedZone))
	var out billingRecords
	byLabel := map[string]billingMethod{}
	for _, m := range s.Methods {
		r := billingMethod{Kind: m.Kind, Primary: m.Primary}
		if m.Kind == "card" {
			brand, last4, _ := strings.Cut(m.Label, " ending ")
			r.Brand, r.Last4, r.Expiry = brand, last4, strings.TrimPrefix(m.Sub, "Expires ")
		} else {
			r.Phone = strings.ReplaceAll(m.Sub, " ", "")
		}
		out.Methods = append(out.Methods, r)
		byLabel[m.Label] = r
	}
	var bought int64
	for _, p := range s.Purchases {
		if purchaseKind(p.Title) != "credits" {
			continue
		}
		m, ok := byLabel[p.Method]
		if !ok {
			return billingRecords{}, fmt.Errorf("the top-up %s is paid by %q, which the sample doesn't save", p.ID, p.Method)
		}
		at, err := time.ParseInLocation(sampleBillingDay, p.Date, seedZone)
		if err != nil {
			return billingRecords{}, fmt.Errorf("the top-up %s's date: %w", p.ID, err)
		}
		out.TopUps = append(out.TopUps, billingTopUp{Ref: "design-" + p.ID, Method: topUpMethods[m.Kind], Phone: m.Phone, Amount: p.Amount,
			At: at.AddDate(0, 0, shift).Add(12 * time.Hour)})
		bought += p.Amount
	}
	out.BroughtForward = max(0, s.Credits.Balance-bought)
	return out, nil
}

// seedBillingRecords replaces the design learner's saved methods and stores the sample's top-ups and balance once.
func seedBillingRecords(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, email string, now time.Time) (billingRecords, error) {
	var learner struct {
		BillingHub json.RawMessage `json:"billingHub"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.BillingHub) == 0 {
		return billingRecords{}, fmt.Errorf("the export has no sample billing page: %v", err)
	}
	r, err := billingRecordsFromExport(learner.BillingHub, now)
	if err != nil {
		return billingRecords{}, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var holder int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, email).Scan(&holder); err != nil {
			return fmt.Errorf("the design learner: %w", err)
		}
		if err := storeBillingMethods(ctx, tx, holder, r.Methods); err != nil {
			return err
		}
		for _, t := range r.TopUps {
			if err := storeBillingTopUp(ctx, tx, holder, t); err != nil {
				return err
			}
		}
		if r.BroughtForward == 0 {
			return nil
		}
		_, err := ledger.TopUpWallet(ctx, tx, ledger.TopUp{Key: broughtForwardKey, Holder: holder, Gross: r.BroughtForward, Method: "mtn_momo",
			Date: now.AddDate(0, 0, -broughtForwardDays)})
		if err != nil {
			return fmt.Errorf("the brought-forward Study Credits: %w", err)
		}
		return nil
	})
	return r, err
}

func storeBillingMethods(ctx context.Context, tx pgx.Tx, holder int64, methods []billingMethod) error {
	if _, err := tx.Exec(ctx, `DELETE FROM payment_methods WHERE holder_id = $1`, holder); err != nil {
		return fmt.Errorf("clear the saved methods: %w", err)
	}
	for i, m := range methods {
		// A second apart, so they list in the sample's order.
		_, err := tx.Exec(ctx, `INSERT INTO payment_methods (holder_id, kind, phone, card_brand, card_last4, card_expiry, is_primary, created_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(secs => $8))`,
			holder, m.Kind, m.Phone, m.Brand, m.Last4, m.Expiry, m.Primary, i)
		if err != nil {
			return fmt.Errorf("the saved method %s: %w", m.Kind, err)
		}
	}
	return nil
}

// storeBillingTopUp records a confirmed top-up the first time, and its Study Credits through the ledger.
func storeBillingTopUp(ctx context.Context, tx pgx.Tx, holder int64, t billingTopUp) error {
	var id int64
	err := tx.QueryRow(ctx, `INSERT INTO study_credit_topups (holder_id, method, phone, provider, provider_reference, amount_ugx, status, created_at, settled_at)
		VALUES ($1, $2, $3, 'design', $4, $5, 'succeeded', $6, $6)
		ON CONFLICT (provider_reference) DO UPDATE SET settled_at = study_credit_topups.settled_at
		RETURNING id`, holder, t.Method, t.Phone, t.Ref, t.Amount, t.At).Scan(&id)
	if err != nil {
		return fmt.Errorf("the top-up %s: %w", t.Ref, err)
	}
	// The same key the app's own top-ups use, so a top-up is in the wallet once however often this runs.
	if _, err := ledger.TopUpWallet(ctx, tx, ledger.TopUp{Key: fmt.Sprint("studycredits:topup:", id), Holder: holder, Date: t.At, Gross: t.Amount, Method: t.Method}); err != nil {
		return fmt.Errorf("the top-up %s's Study Credits: %w", t.Ref, err)
	}
	return nil
}
