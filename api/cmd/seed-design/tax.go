package main

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Maple Command › Finance › Tax & Compliance (commandCenter.billing):
// seeds Uganda VAT/WHT/DST transactions, URA filing calendar, monthly tax collection trend,
// statutory exemptions, compliance audit entries and October tax breakdown totals into PostgreSQL.

type taxTxnSeed struct {
	N            int    `json:"n"`
	ID           string `json:"id"`
	Date         string `json:"date"`
	Invoice      string `json:"invoice"`
	Customer     string `json:"customer"`
	Kind         string `json:"kind"`
	Type         string `json:"type"`
	Taxable      int64  `json:"taxable"`
	TaxType      string `json:"taxType"`
	Method       string `json:"method"`
	Notes        string `json:"notes"`
	Efris        string `json:"efris"`
	EfrisReceipt string `json:"efrisReceipt"`
}

type taxFilingSeed struct {
	ID      string `json:"id"`
	Title   string `json:"title"`
	Due     string `json:"due"`
	Done    bool   `json:"done"`
	FiledOn string `json:"filedOn"`
}

type taxTrendSeed struct {
	Labels []string  `json:"labels"`
	Vat    []float64 `json:"vat"`
	Wht    []float64 `json:"wht"`
	Other  []float64 `json:"other"`
}

type octoberTaxSeed struct {
	VAT   int64 `json:"VAT"`
	WHT   int64 `json:"WHT"`
	DST   int64 `json:"DST"`
	Other int64 `json:"Other"`
}

type taxExemptionSeed struct {
	Item string `json:"item"`
	Rule string `json:"rule"`
}

type taxSeed struct {
	today      string
	txns       []taxTxnSeed
	filings    []taxFilingSeed
	trend      taxTrendSeed
	octoberTax octoberTaxSeed
	exemptions []taxExemptionSeed
	audit      []string
}

func taxFromExport(raw json.RawMessage) (taxSeed, error) {
	var b struct {
		Today      string             `json:"TODAY"`
		TaxTxns    []taxTxnSeed       `json:"taxTxns"`
		Filings    []taxFilingSeed    `json:"filings"`
		TaxTrend   taxTrendSeed       `json:"taxTrend"`
		OctoberTax octoberTaxSeed     `json:"octoberTax"`
		Exemptions []taxExemptionSeed `json:"exemptions"`
		TaxAudit   []string           `json:"taxAudit"`
	}
	if err := json.Unmarshal(raw, &b); err != nil {
		return taxSeed{}, fmt.Errorf("read tax export: %w", err)
	}
	if len(b.TaxTxns) == 0 {
		return taxSeed{}, fmt.Errorf("tax export has no transactions")
	}
	if len(b.Filings) == 0 {
		return taxSeed{}, fmt.Errorf("tax export has no filings")
	}
	n := len(b.TaxTrend.Labels)
	if n == 0 || len(b.TaxTrend.Vat) != n || len(b.TaxTrend.Wht) != n || len(b.TaxTrend.Other) != n {
		return taxSeed{}, fmt.Errorf("tax export has mismatched taxTrend lengths")
	}
	return taxSeed{
		today:      b.Today,
		txns:       b.TaxTxns,
		filings:    b.Filings,
		trend:      b.TaxTrend,
		octoberTax: b.OctoberTax,
		exemptions: b.Exemptions,
		audit:      b.TaxAudit,
	}, nil
}

func seedTaxCompliance(ctx context.Context, pool *pgxpool.Pool, pages pagesExport) (int, error) {
	var cc struct {
		Billing json.RawMessage `json:"billing"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &cc); err != nil || len(cc.Billing) == 0 {
		return 0, fmt.Errorf("the export has no commandCenter.billing: %v", err)
	}
	seed, err := taxFromExport(cc.Billing)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for _, q := range []string{
			`DELETE FROM maple_tax_transactions`,
			`DELETE FROM maple_tax_filings`,
			`DELETE FROM maple_tax_trend`,
			`DELETE FROM maple_tax_exemptions`,
			`DELETE FROM maple_tax_audit`,
			`DELETE FROM maple_brought_forward WHERE page = 'tax'`,
		} {
			if _, err := tx.Exec(ctx, q); err != nil {
				return err
			}
		}
		for _, t := range seed.txns {
			var receipt any
			if t.EfrisReceipt != "" {
				receipt = t.EfrisReceipt
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_tax_transactions
					(txn_no, ref_id, txn_date, invoice_no, customer, kind, txn_type, taxable, tax_type, method, notes, efris_status, efris_receipt)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
				t.N, t.ID, t.Date, t.Invoice, t.Customer, t.Kind, t.Type, t.Taxable, t.TaxType, t.Method, t.Notes, t.Efris, receipt); err != nil {
				return err
			}
		}
		for i, f := range seed.filings {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_tax_filings (filing_id, title, due_date, done, filed_on, sort_order)
				VALUES ($1, $2, $3, $4, $5, $6)`,
				f.ID, f.Title, f.Due, f.Done, f.FiledOn, i+1); err != nil {
				return err
			}
		}
		for i, lbl := range seed.trend.Labels {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_tax_trend (month_order, label, vat_millions, wht_millions, other_millions)
				VALUES ($1, $2, $3, $4, $5)`,
				i+1, lbl, seed.trend.Vat[i], seed.trend.Wht[i], seed.trend.Other[i]); err != nil {
				return err
			}
		}
		for i, ex := range seed.exemptions {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_tax_exemptions (item, rule, sort_order)
				VALUES ($1, $2, $3)`, ex.Item, ex.Rule, i+1); err != nil {
				return err
			}
		}
		base := time.Date(2026, 10, 26, 14, 32, 0, 0, time.UTC)
		for i, entry := range seed.audit {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_tax_audit (entry, created_at)
				VALUES ($1, $2)`, entry, base.Add(-time.Duration(i)*time.Hour)); err != nil {
				return err
			}
		}
		for _, kv := range []struct {
			k string
			v int64
		}{
			{"oct_vat", seed.octoberTax.VAT},
			{"oct_wht", seed.octoberTax.WHT},
			{"oct_dst", seed.octoberTax.DST},
			{"oct_other", seed.octoberTax.Other},
			{"total_delta_pct", 28},
			{"vat_delta_pct", 32},
			{"wht_delta_pct", 12},
			{"pending_delta_pct", 50},
			{"efris_seq", 7800},
		} {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_brought_forward (page, measure, period, amount)
				VALUES ('tax', $1, 'all', $2)`, kv.k, kv.v); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(seed.txns), nil
}
