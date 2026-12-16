package books

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// URA's eFRIS (Electronic Fiscal Receipting and Invoicing Solution) gives each VAT sale its fiscal document number
// (FDN). A sale's receipt row is made when the Tax page first lists it, and stays Pending until eFRIS accepts it;
// a refused one is Failed and is sent again. Each is sent with its row locked, so two admins never issue it twice.

// FiscalReceipt is what eFRIS is told about one sale.
type FiscalReceipt struct {
	Reference string
	Invoice   string
	Customer  string
	Kind      string
	Date      time.Time
	Taxable   int64
	VAT       int64
}

// EFRIS issues a sale's fiscal document number.
type EFRIS interface {
	Issue(ctx context.Context, r FiscalReceipt) (string, error)
}

// EFRISFunc is a function that issues fiscal receipts.
type EFRISFunc func(ctx context.Context, r FiscalReceipt) (string, error)

func (f EFRISFunc) Issue(ctx context.Context, r FiscalReceipt) (string, error) { return f(ctx, r) }

// SandboxEFRIS issues made-up FDNs, for development servers only: nothing reaches URA.
var SandboxEFRIS = EFRISFunc(func(_ context.Context, r FiscalReceipt) (string, error) {
	return "SANDBOX-" + strings.TrimPrefix(r.Reference, "TXN-"), nil
})

// WithEFRIS sends Maple's VAT sales to eFRIS through e.
func WithEFRIS(e EFRIS) Option { return func(h *Handler) { h.efris = e } }

const (
	efrisTimeout   = 20 * time.Second
	maxEFRISError  = 200
	maxFDN         = 60
	receiptPending = "Pending"
	receiptFailed  = "Failed"
	receiptDone    = "Submitted"
)

var (
	errEFRISNone  = errors.New("eFRIS isn't connected on this server")
	errEFRISNoFDN = errors.New("eFRIS gave no fiscal document number")
)

// ensureReceipts gives the month's VAT sales without one a receipt row, with Maple's reference and invoice number.
func ensureReceipts(ctx context.Context, tx pgx.Tx, month time.Time) error {
	_, err := tx.Exec(ctx, `INSERT INTO maple_efris_receipts (entry_key, reference, invoice)
		SELECT k, 'TXN-' || to_char(d, 'YYYYMMDD') || '-' || lpad(n::text, greatest(3, length(n::text)), '0'),
			'INV-' || to_char(d, 'YYYYMMDD') || '-' || lpad(n::text, greatest(3, length(n::text)), '0')
		FROM (SELECT e.idempotency_key AS k, e.entry_date AS d, nextval('maple_efris_number') AS n
			FROM journal_entries e
			WHERE e.entry_date >= $1 AND e.entry_date < $2 AND e.reverses_id IS NULL
			  AND NOT EXISTS (SELECT 1 FROM maple_efris_receipts r WHERE r.entry_key = e.idempotency_key)
			  AND EXISTS (SELECT 1 FROM journal_lines l WHERE l.entry_id = e.id AND l.account_code = '2330' AND l.credit_minor > 0)
			ORDER BY e.entry_date, e.id) s
		ON CONFLICT DO NOTHING`, month, month.AddDate(0, 1, 0))
	if err != nil {
		return fmt.Errorf("make the month's eFRIS receipts: %w", err)
	}
	return nil
}

// issueReceipt sends one sale to eFRIS with its receipt row locked and records what eFRIS answered. It answers the
// receipt's new status and, when eFRIS refused it, eFRIS's reason.
func (h *Handler) issueReceipt(ctx context.Context, key string) (string, error) {
	if h.efris == nil {
		return "", errEFRISNone
	}
	var status string
	var refusal error
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var current string
		if err := tx.QueryRow(ctx, `SELECT status FROM maple_efris_receipts WHERE entry_key = $1 FOR UPDATE`, key).Scan(&current); err != nil {
			return fmt.Errorf("lock the receipt: %w", err)
		}
		if current == receiptDone {
			return conflict("already_submitted", "eFRIS has already accepted this sale.")
		}
		sales, err := vatSales(ctx, tx, `r.entry_key = $1`, key)
		if err != nil {
			return err
		}
		if len(sales) == 0 {
			return fmt.Errorf("the sale behind receipt %s: %w", key, pgx.ErrNoRows)
		}
		s := sales[0]
		call, cancel := context.WithTimeout(ctx, efrisTimeout)
		fdn, issueErr := h.efris.Issue(call, FiscalReceipt{Reference: s.Reference, Invoice: s.Invoice, Customer: s.Customer, Kind: s.Kind,
			Date: s.date, Taxable: s.Taxable, VAT: s.Tax})
		cancel()
		fdn = strings.TrimSpace(fdn)
		if issueErr == nil && fdn == "" {
			issueErr = errEFRISNoFDN
		}
		if issueErr != nil {
			status, refusal = receiptFailed, issueErr
			_, err = tx.Exec(ctx, `UPDATE maple_efris_receipts SET status = $2, attempts = attempts + 1, last_error = $3 WHERE entry_key = $1`,
				key, receiptFailed, clip(issueErr.Error(), maxEFRISError))
			return err
		}
		status = receiptDone
		_, err = tx.Exec(ctx, `UPDATE maple_efris_receipts SET status = $2, fdn = $3, attempts = attempts + 1, last_error = '', submitted_at = now()
			WHERE entry_key = $1`, key, receiptDone, clip(fdn, maxFDN))
		return err
	})
	if err != nil {
		return "", err
	}
	return status, refusal
}
