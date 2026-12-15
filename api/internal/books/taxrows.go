package books

import (
	"context"
	"fmt"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// The month's taxed lines: each sale that holds output VAT (its receipt entry, its eFRIS receipt, the customer and
// what was bought named on the entry), then the withholding Maple deducted from the payees it paid.

const (
	taxTypeVAT = "VAT"
	taxTypeWHT = "WHT"
	kindSchool = "Institution"
	kindPerson = "Individual"
)

// vatSaleSQL reads VAT sales with their receipts; the taxable amount is what the sale credited to revenue or deferred
// revenue, which for tutoring is Maple's commission alone.
const vatSaleSQL = `SELECT r.reference, r.invoice, e.entry_date, e.revenue_stream, e.description,
		COALESCE(e.metadata->>'customer', ''), COALESCE(e.metadata->>'sale_type', ''), COALESCE(e.metadata->>'provider', ''),
		COALESCE(sum(l.credit_minor) FILTER (WHERE l.account_code = '2330'), 0)::bigint,
		COALESCE(sum(l.credit_minor) FILTER (WHERE l.account_code IN ('4010', '4020', '4030', '2010', '2020')), 0)::bigint,
		r.status, r.fdn, r.last_error
	FROM maple_efris_receipts r JOIN journal_entries e ON e.idempotency_key = r.entry_key JOIN journal_lines l ON l.entry_id = e.id
	WHERE `

// vatSales lists the VAT sales matching where (its own parameters from $1), newest first.
func vatSales(ctx context.Context, tx pgx.Tx, where string, args ...any) ([]TaxRow, error) {
	rows, err := tx.Query(ctx, vatSaleSQL+where+` GROUP BY r.entry_key, e.id ORDER BY e.entry_date DESC, r.reference`, args...)
	if err != nil {
		return nil, fmt.Errorf("the VAT sales: %w", err)
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (t TaxRow, err error) {
		var stream, provider string
		err = r.Scan(&t.Reference, &t.Invoice, &t.date, &stream, &t.Notes, &t.Customer, &t.Type, &provider, &t.Tax, &t.Taxable,
			&t.Status, &t.EFRISReceipt, &t.EFRISError)
		t.Date, t.TaxType, t.Total = t.date.Format(time.DateOnly), taxTypeVAT, t.Taxable+t.Tax
		t.Kind, t.Method = kindPerson, provider
		if stream == string(ledger.B2BInstitutional) {
			t.Kind = kindSchool
		}
		if t.Method == "" {
			t.Method = "Bank Transfer"
		}
		if t.Customer == "" {
			t.Customer = t.Notes
		}
		if t.Type == "" {
			t.Type = saleTypeOf(stream)
		}
		return
	})
}

func saleTypeOf(stream string) string {
	switch stream {
	case string(ledger.B2BInstitutional):
		return "Invoice"
	case string(ledger.AddonTutoring):
		return "Tutoring Package"
	}
	return "Subscription"
}

// monthRows is the month's VAT sales, then its withholding.
func monthRows(ctx context.Context, tx pgx.Tx, month time.Time) ([]TaxRow, error) {
	sales, err := vatSales(ctx, tx, `e.entry_date >= $1 AND e.entry_date < $2`, month, month.AddDate(0, 1, 0))
	if err != nil {
		return nil, err
	}
	rows, err := tx.Query(ctx, `SELECT w.id, w.paid_on, COALESCE(NULLIF(w.payee_name, ''), NULLIF(u.full_name, ''), u.email, ''), w.classification,
			w.base_ugx, w.wht_ugx, w.ura_prn, w.remitted_at IS NOT NULL
		FROM wht_ledgers w LEFT JOIN accounts_user u ON u.id = w.teacher_id
		WHERE w.tax_month = $1 ORDER BY w.paid_on DESC, w.id DESC`, month)
	if err != nil {
		return nil, fmt.Errorf("the month's withholding: %w", err)
	}
	withheld, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (t TaxRow, err error) {
		var id int64
		var class string
		var prn *string
		var remitted bool
		err = r.Scan(&id, &t.date, &t.Customer, &class, &t.Taxable, &t.Tax, &prn, &remitted)
		t.Date, t.TaxType, t.Type, t.Total = t.date.Format(time.DateOnly), taxTypeWHT, "Withholding", t.Taxable-t.Tax
		t.Reference = "WHT-" + t.date.Format("20060102") + "-" + fmt.Sprintf("%03d", id)
		t.Kind, t.Method, t.Status = kindPerson, "Withheld at payout", receiptPending
		if class == "RESIDENT_COMPANY" {
			t.Kind = kindSchool
		}
		if remitted {
			t.Status, t.EFRISReceipt = receiptDone, prn
		}
		t.Notes = "Withholding tax deducted from Maple's payment"
		return
	})
	if err != nil {
		return nil, err
	}
	return append(sales, withheld...), nil
}

// obligationTitle names a return on the filing calendar and its acknowledgement.
func obligationTitle(kind, period string) string {
	month := period
	if m, err := time.Parse("2006-01", period); err == nil {
		month = m.Format("Jan 2006")
	}
	switch kind {
	case ledger.ObligationVAT:
		return "VAT Return (" + month + ")"
	case ledger.ObligationWHT:
		return "Withholding Tax (" + month + ")"
	case ledger.ObligationCITM6, ledger.ObligationCITM12:
		return "Provisional Income Tax (" + period + ")"
	case ledger.ObligationCITFinal:
		return "Annual Income Tax Return (" + period + ")"
	}
	return kind + " (" + period + ")"
}

// documentsOf is the VAT certificate and the latest filed returns' acknowledgements, as kept in the archive.
func documentsOf(ctx context.Context, tx pgx.Tx, registered bool) ([]taxDocument, error) {
	out := []taxDocument{}
	if registered {
		out = append(out, taxDocument{ID: docVAT, Name: "VAT Registration Certificate.pdf"})
	}
	rows, err := tx.Query(ctx, `SELECT id, obligation_type, period FROM tax_obligations WHERE receipt_uri <> ''
		ORDER BY filed_at DESC, id DESC LIMIT $1`, taxDocuments)
	if err != nil {
		return nil, fmt.Errorf("the filed returns: %w", err)
	}
	filed, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (d taxDocument, err error) {
		var id int64
		var kind, period string
		err = r.Scan(&id, &kind, &period)
		d.ID, d.Name = docReturn+strconv.FormatInt(id, 10), obligationTitle(kind, period)+" – Acknowledgement.pdf"
		return
	})
	if err != nil {
		return nil, err
	}
	return append(out, filed...), nil
}
