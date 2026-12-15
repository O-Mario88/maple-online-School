package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"path"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
)

// The Payment Transactions Centre (commandCenter.platformFinance.payments): the ten newest of Maple's payments with
// their payers' pictures, the window's figures, the chart and each provider's value. The payments are stored
// (maple_payments); the rest of each figure is brought forward (maple_brought_forward, page "transactions", period
// "all"). The sample's window ends on its newest payment's day, which moves to the seed's today.

const (
	transactionsPage = "transactions"
	payerPhotos      = "payers/"
	// sampleTransactionsToday is the sample's today: its range is Oct 1 – Oct 31, 2026 and its newest payment is Oct 31.
	sampleTransactionsToday = "2026-10-31"
	sampleTxnTime           = "Jan 2, 2006, 03:04 PM"
	// sampleSuccessGain is how far the design's insight says the success rate rose on the window before (+1.6 pp).
	sampleSuccessGain = 1.6
	percent           = 100
)

// sampleTxnMethod is how a sample payment was taken, by its provider: mobile money, card, or outside the gateways.
var sampleTxnMethod = map[string]string{"Mobile Money": "mtn_momo", "Airtel Money": "airtel_money", "Bank Transfer": ""}

type sampleTransactions struct {
	Txns []struct {
		ID       string   `json:"id"`
		At       string   `json:"at"`
		Customer string   `json:"customer"`
		Ref      string   `json:"ref"`
		Kind     string   `json:"kind"`
		Type     string   `json:"type"`
		Provider string   `json:"provider"`
		Amount   int64    `json:"amount"`
		Status   string   `json:"status"`
		Refunded int64    `json:"refunded"`
		Avatar   assetRef `json:"avatar"`
		Settled  string   `json:"settlement"`
	} `json:"txns"`
	Stats []struct {
		Label string `json:"label"`
		Delta string `json:"delta"`
	} `json:"txnStats"`
	Totals map[string]int64 `json:"txnTotals"`
	Volume struct {
		Labels []string  `json:"labels"`
		Value  []float64 `json:"value"`
		Count  []int64   `json:"count"`
	} `json:"volume"`
	ByProvider []struct {
		Label string `json:"label"`
		Value int64  `json:"value"`
	} `json:"byProvider"`
}

func transactionsFromExport(pages pagesExport) (sampleTransactions, error) {
	var center struct {
		PlatformFinance struct {
			Payments sampleTransactions `json:"payments"`
		} `json:"platformFinance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return sampleTransactions{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	s := center.PlatformFinance.Payments
	v := s.Volume
	if len(s.Txns) == 0 || len(s.ByProvider) == 0 || len(v.Labels) == 0 || len(v.Labels) != len(v.Value) || len(v.Labels) != len(v.Count) ||
		v.Labels[0] == "" || v.Labels[len(v.Labels)-1] == "" {
		return s, fmt.Errorf("the sample payments: %d payments, %d providers, %d chart points", len(s.Txns), len(s.ByProvider), len(v.Labels))
	}
	return s, nil
}

// sampleChartDays is how many days before the sample's today each chart point falls: a labelled point on its date,
// an unlabelled one halfway between its labelled neighbours.
func sampleChartDays(labels []string, today time.Time) ([]int, error) {
	days := make([]int, len(labels))
	for i, l := range labels {
		if l == "" {
			continue
		}
		d, err := time.Parse("Jan 2 2006", l+" "+today.Format("2006"))
		if err != nil {
			return nil, fmt.Errorf("the chart label %q: %w", l, err)
		}
		days[i] = int(today.Sub(d).Hours() / 24)
	}
	for i, l := range labels {
		if l != "" {
			continue
		}
		prev, next := i-1, i+1
		for labels[prev] == "" {
			prev--
		}
		for labels[next] == "" {
			next++
		}
		days[i] = days[prev] + (days[next]-days[prev])*(i-prev)/(next-prev)
	}
	return days, nil
}

func samplePayerEmail(ctx context.Context, tx pgx.Tx, name, kind string) (string, error) {
	if kind != "Learner" {
		return "", nil
	}
	var email string
	err := tx.QueryRow(ctx, `SELECT email FROM accounts_user WHERE full_name = $1 AND role = 'student' ORDER BY id LIMIT 1`, name).Scan(&email)
	if err == pgx.ErrNoRows {
		return "", nil
	}
	return email, err
}

// storeSamplePayments stores the sample's payments, replacing any stored before, and returns the pictures to store.
func storeSamplePayments(ctx context.Context, tx pgx.Tx, s sampleTransactions, shift int) (map[string]string, error) {
	refs := make([]string, 0, len(s.Txns))
	for _, x := range s.Txns {
		refs = append(refs, x.ID)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM maple_payments WHERE reference = ANY($1)`, refs); err != nil {
		return nil, fmt.Errorf("clear the sample payments: %w", err)
	}
	photos := map[string]string{}
	for _, x := range s.Txns {
		at, err := time.ParseInLocation(sampleTxnTime, x.At, eat)
		if err != nil {
			return nil, fmt.Errorf("the payment %s's time: %w", x.ID, err)
		}
		method, known := sampleTxnMethod[x.Provider]
		if !known {
			method = "card"
		}
		gateway, gatewayRef := "", any(nil)
		if method != "" {
			gateway, gatewayRef = "sandbox", "sbx_sample_"+strings.ToLower(x.ID)
		}
		photo := ""
		if x.Avatar.Path != "" {
			photo = payerPhotos + strings.ToLower(x.ID) + path.Ext(x.Avatar.Path)
			photos[photo] = x.Avatar.Path
		}
		email, err := samplePayerEmail(ctx, tx, x.Customer, x.Kind)
		if err != nil {
			return nil, err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO maple_payments (reference, at, customer, customer_kind, customer_ref, email, photo_key, type,
			  provider, gateway, gateway_ref, method, amount_ugx, status, refunded_ugx, settled)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
			x.ID, at.AddDate(0, 0, shift), x.Customer, x.Kind, x.Ref, email, photo, x.Type, x.Provider, gateway, gatewayRef, method,
			x.Amount, x.Status, x.Refunded, x.Settled == "Settled"); err != nil {
			return nil, fmt.Errorf("the payment %s: %w", x.ID, err)
		}
	}
	return photos, nil
}

// previousWindow is the window before's value, count and successful payments: the value from the value tile's
// change, the count in the same proportion, and the successful ones at the rate the design's insight compares with.
func previousWindow(s sampleTransactions) (map[string]int64, error) {
	t := s.Totals
	for _, x := range s.Stats {
		if x.Delta == "" {
			continue
		}
		value, err := lastYearsSpending(t["value"], x.Delta, false)
		if err != nil {
			return nil, err
		}
		count := int64(math.Round(float64(t["count"]) * float64(value) / float64(t["value"])))
		rate := float64(t["successful"])/float64(t["count"]) - sampleSuccessGain/percent
		return map[string]int64{"previous:value": value, "previous:count": count, "previous:successful": int64(math.Round(float64(count) * rate))}, nil
	}
	return nil, fmt.Errorf("the sample has no change on its value tile")
}

// transactionForward is what the page brings forward: the sample's figures less what the stored payments count.
func transactionForward(s sampleTransactions, rec books.TransactionsPage, sampleToday, today time.Time) (map[string]int64, error) {
	t, f := s.Totals, rec.Figures
	out, err := previousWindow(s)
	if err != nil {
		return nil, err
	}
	out["previous:value"] -= f.Previous.ValueUGX
	out["previous:count"] -= f.Previous.Count
	out["previous:successful"] -= f.Previous.Successful
	for measure, got := range map[string]int64{
		"value": f.ValueUGX, "count": f.Count, "successful": f.Successful, "pending": f.Pending, "failed": f.Failed,
		"refunded": f.Refunded, "refundedValue": f.RefundedUGX, "chargebacks": f.Chargebacks, "chargebackValue": f.ChargebackUGX,
	} {
		key := strings.NewReplacer("Value", "_value").Replace(measure)
		out[key] = t[measure] - got
	}
	days, err := sampleChartDays(s.Volume.Labels, sampleToday)
	if err != nil {
		return nil, err
	}
	for i, d := range days {
		key := fmt.Sprintf("chart:%02d:", d)
		out[key+"value"] = int64(math.Round(s.Volume.Value[i] * million))
		out[key+"count"] = s.Volume.Count[i]
		if s.Volume.Labels[i] != "" {
			out[key+"label"] = 1
		}
	}
	for _, p := range rec.Volume { // the records alone make one point a day
		day, err := time.Parse(time.DateOnly, p.Day)
		if err != nil {
			return nil, err
		}
		ago, point := int(today.Sub(day).Hours()/24), -1
		for _, d := range days {
			if d <= ago && d > point {
				point = d
			}
		}
		if point >= 0 {
			key := fmt.Sprintf("chart:%02d:", point)
			out[key+"value"] -= p.ValueUGX
			out[key+"count"] -= p.Count
		}
	}
	named := map[string]bool{}
	for _, p := range s.ByProvider {
		out[providerMeasure(p.Label)] += p.Value
		named[p.Label] = true
	}
	for _, p := range rec.ByProvider {
		if !named[p.Provider] {
			out[providerMeasure(books.OtherProviders)] -= p.ValueUGX
			continue
		}
		out[providerMeasure(p.Provider)] -= p.ValueUGX
	}
	return out, nil
}

func providerMeasure(name string) string {
	return "provider:" + strings.ReplaceAll(strings.ToLower(name), " ", "-")
}

// seedTransactionPlans stores the Payment Transactions Centre's payments and pictures and brings its figures
// forward; it returns how many payments it stored.
func seedTransactionPlans(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string, now time.Time) (int, error) {
	s, err := transactionsFromExport(pages)
	if err != nil {
		return 0, err
	}
	shift, err := dayShift(sampleTransactionsToday, now)
	if err != nil {
		return 0, err
	}
	y, m, d := now.In(eat).Date()
	today := time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		photos, err := storeSamplePayments(ctx, tx, s, shift)
		if err != nil {
			return err
		}
		if err := storeSiteAssets(ctx, tx, appRoot, photos); err != nil {
			return err
		}
		rec, err := books.RecordedTransactions(ctx, tx, today)
		if err != nil {
			return fmt.Errorf("count the stored payments: %w", err)
		}
		sampleToday, err := time.Parse(time.DateOnly, sampleTransactionsToday)
		if err != nil {
			return err
		}
		forward, err := transactionForward(s, rec, sampleToday, today)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = $1`, transactionsPage); err != nil {
			return fmt.Errorf("clear the transactions page's figures: %w", err)
		}
		for measure, amount := range forward {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, $2, 'all', $3)`,
				transactionsPage, measure, amount); err != nil {
				return fmt.Errorf("bring forward %s: %w", measure, err)
			}
		}
		return nil
	})
	return len(s.Txns), err
}
