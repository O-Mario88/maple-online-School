package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
)

// The design's payment link (/pay/<token>): a link the school's fees staff sent for the invoice the sample's
// payment page shows, the design family's. A real link's token is random and shown once; the design's is fixed, so the
// real-build crawl can open it (e2e/real/routes.json). It is derived from a phrase, never used outside a *_design
// database, and only its hash is stored. The invoice, its fees and its payments are read live from the ledger;
// the logos of the methods Maple collects are stored with the site's pictures (site_assets, payLogoKeys).
const designPayToken = "BegzIqZ8Cw6h6dkmjr9WO7zkCK-MNlBFrVMNVneBt2E"

// payLogoKeys names each collected method's logo (the API's method → the sample's name for it). M-Pesa, Apple
// Pay, Google Pay and paying by QR aren't collected, so their logos aren't stored.
var payLogoKeys = map[string]string{"mtn_momo": "mtn", "airtel_money": "airtel", "card": "card"}

// payLife is how long the design link opens: two weeks, like a real one.
const payLife = 14 * 24 * time.Hour

// payLogos is each collected method's logo: its site key (pay/<method>.jpg) → the app file it comes from.
func payLogos(pages pagesExport) (map[string]string, error) {
	var public struct {
		InvoicePage *struct {
			Methods map[string]assetRef `json:"methods"`
		} `json:"invoicePage"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil {
		return nil, fmt.Errorf("the sample's public pages: %w", err)
	}
	if public.InvoicePage == nil {
		return nil, errors.New("the sample has no payment page (publicPages.invoicePage)")
	}
	out := map[string]string{}
	for method, name := range payLogoKeys {
		logo := public.InvoicePage.Methods[name]
		if logo.Path == "" {
			return nil, fmt.Errorf("the sample's payment page has no %s logo", name)
		}
		out["pay/"+method+".jpg"] = logo.Path
	}
	return out, nil
}

// payInvoiceNumber is the invoice the sample's payment page shows (publicPages.invoicePage.invoice).
func payInvoiceNumber(pages pagesExport) (string, error) {
	var public struct {
		InvoicePage *struct {
			Invoice string `json:"invoice"`
		} `json:"invoicePage"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil {
		return "", fmt.Errorf("the sample's public pages: %w", err)
	}
	if public.InvoicePage == nil || strings.TrimSpace(public.InvoicePage.Invoice) == "" {
		return "", errors.New("the sample's payment page names no invoice (publicPages.invoicePage.invoice)")
	}
	return strings.TrimSpace(public.InvoicePage.Invoice), nil
}

// seedPayLink stores the design pay link and the logos. The link opens the invoice the sample's payment page shows,
// which the family's fees store (seedFamilyFees), and it returns that invoice's number.
func seedPayLink(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string, now time.Time) (string, error) {
	logos, err := payLogos(pages)
	if err != nil {
		return "", err
	}
	want, err := payInvoiceNumber(pages)
	if err != nil {
		return "", err
	}
	var number string
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, logos); err != nil {
			return err
		}
		err := tx.QueryRow(ctx, `
			WITH owed AS (
			    SELECT id, number, issued_by FROM fin_invoices WHERE number = $3 ORDER BY id LIMIT 1
			)
			INSERT INTO fin_pay_links (token_hash, invoice_id, issued_by, expires_at)
			SELECT $1, id, issued_by, $2 FROM owed
			ON CONFLICT (token_hash) DO UPDATE SET invoice_id = EXCLUDED.invoice_id, issued_by = EXCLUDED.issued_by,
			  created_at = now(), expires_at = EXCLUDED.expires_at
			RETURNING (SELECT number FROM owed)`,
			finance.HashPayLinkToken(designPayToken), now.Add(payLife), want).Scan(&number)
		if errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("no invoice %s is stored, so the pay link has nothing to open", want)
		}
		if err != nil {
			return fmt.Errorf("the design pay link: %w", err)
		}
		return nil
	})
	return number, err
}
