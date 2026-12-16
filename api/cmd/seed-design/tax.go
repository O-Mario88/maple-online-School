package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/archive"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
)

// Maple Command › Finance › Tax & Compliance, on the approved design. Maple is registered for VAT from 1 May 2026
// (a sample certificate, recorded by Mary N. and verified by James K.), so October's sales the table shows are
// posted as Maple's VAT-inclusive sales: their VAT is the design's 18% of the taxable amount, held in 2330, and each
// has its eFRIS receipt (Hope International's still waits). St. Mark's DST and Sunrise Schools' withholding are not
// Maple sales, so they are not posted. October's VAT return was paid with a sample PRN, filed and verified in
// November. The design's VAT treatments and audit trail are stored too.
//
// The figures no record can give are brought forward (maple_brought_forward, page "tax"): May to August are the
// design's chart; September and October follow its cards (VAT UGX 368.4M up 32%, withholding UGX 28.4M up 12%,
// total UGX 412.6M up 28%, DST UGX 8.2M and other UGX 7.6M), because its chart (October VAT 290M) disagrees with
// its own cards. October's VAT and withholding in the ledger count towards the cards' figures.

const (
	taxForwardPage = "tax"
	sampleTIN      = "1000245873"
	sampleVATFrom  = "2026-05-01"
	octoberPRN     = "2260015524180"
	octoberReturn  = "VAT-RTN-2026-10-0418"
)

type taxSaleSeed struct {
	Reference, Invoice, Customer, What, Method, Receipt string
	Date                                                time.Time
	Taxable, Gross                                      int64
	Institution                                         bool
}

func (s taxSaleSeed) key() string { return "design:tax:" + s.Reference }

// vatIn is the VAT in a VAT-inclusive price, 18/118 of it rounded half up, as the ledger takes it.
func vatIn(gross int64) int64 { return (gross*1800 + 5900) / 11800 }

func sampleTaxSales() []taxSaleSeed {
	sale := func(n, day int, customer string, institution bool, what string, taxable int64, waiting bool) taxSaleSeed {
		date := time.Date(2026, time.October, day, 0, 0, 0, 0, time.UTC)
		stamp := date.Format("20060102")
		s := taxSaleSeed{
			Reference: fmt.Sprintf("TXN-%s-%03d", stamp, n), Invoice: fmt.Sprintf("INV-%s-%03d", stamp, n),
			Customer: customer, What: what, Date: date, Taxable: taxable, Gross: taxable * 118 / 100, Institution: institution,
			Method: "mtn_momo",
		}
		if institution {
			s.Method = "bank"
		}
		if !waiting {
			s.Receipt = fmt.Sprintf("EFRIS-%s-%d", stamp, 7780+n)
		}
		return s
	}
	return []taxSaleSeed{
		sale(1, 26, "Green Valley Academy", true, "Invoice", 12_500_000, false),
		sale(2, 26, "Amina Namubiru", false, "Subject Purchase", 250_000, false),
		sale(3, 25, "Bright Future School", true, "Subscription", 18_750_000, false),
		sale(4, 25, "David Ojara", false, "Live Class", 150_000, false),
		sale(6, 24, "Grace Akello", false, "Tutoring Package", 200_000, false),
		sale(7, 23, "Hope International", true, "Invoice", 9_800_000, true),
		sale(8, 23, "Kevin Nsubuga", false, "Subject Purchase", 300_000, false),
		sale(10, 21, "Maria Lopez", false, "Live Class", 180_000, false),
	}
}

// taxForward is the tax brought forward by month, less October's VAT and withholding the ledger already holds.
func taxForward(ledgerVAT, ledgerWHT int64) map[forwardKey]int64 {
	out := map[forwardKey]int64{}
	put := func(month string, vat, wht, dst, other int64) {
		for measure, v := range map[string]int64{"vat": vat, "wht": wht, "dst": dst, "other": other} {
			if v > 0 {
				out[forwardKey{measure, month}] = v
			}
		}
	}
	chart := []struct {
		month           string
		vat, wht, other int64
	}{{"2026-05", 96, 36, 28}, {"2026-06", 138, 44, 34}, {"2026-07", 172, 52, 38}, {"2026-08", 198, 58, 44}}
	for _, c := range chart {
		put(c.month, c.vat*million, c.wht*million, 0, c.other*million)
	}
	put("2026-09", 279_100_000, 25_400_000, 9_000_000, 8_800_000)
	put("2026-10", max(368_400_000-ledgerVAT, 0), max(28_400_000-ledgerWHT, 0), 8_200_000, 7_600_000)
	return out
}

var sampleExemptions = [][2]string{
	{"School tuition (pre-primary to secondary)", "Exempt — VAT Act, Second Schedule"},
	{"Printed educational books", "Zero-rated"},
	{"Platform fees, AI Copilot and subscriptions", "Standard rated (18%)"},
}

// samplePDF lays out a sample tax document: its title and rows of label and value.
func samplePDF(title string, rows [][2]string) []byte {
	doc := pdfdoc.New()
	doc.Text(receiptLeft, "Uganda Revenue Authority (sample)", true, receiptTitle)
	doc.Next(receiptHeader)
	doc.Text(receiptLeft, title, true, receiptBody+2)
	doc.Next(receiptLine)
	doc.Rule()
	for _, r := range rows {
		doc.Next(receiptLine)
		doc.Text(receiptLeft, r[0], true, receiptBody)
		doc.Text(receiptLeft+150, r[1], false, receiptBody)
	}
	return doc.Bytes()
}

// keep archives a sample document under tax/ by its hash, where the API reads it back.
func keep(ctx context.Context, folder string, data []byte) (uri, sum string, err error) {
	h := sha256.Sum256(data)
	sum = hex.EncodeToString(h[:])
	uri, err = archive.Local{Dir: envOr("ARCHIVE_DIR", ".local/archive")}.Put(ctx, "tax/"+folder+"/"+sum[:12]+".pdf", data)
	return uri, sum, err
}

// eatAt is a sample moment, given in East Africa Time.
func eatAt(day, clock string) time.Time {
	t, _ := time.ParseInLocation("2006-01-02 15:04", day+" "+clock, eat)
	return t
}

// seedVATRegistration records the sample registration once; a verified one already there is kept.
func seedVATRegistration(ctx context.Context, tx pgx.Tx, admin, verifier int64) error {
	var verified bool
	err := tx.QueryRow(ctx, `SELECT verified_by IS NOT NULL FROM maple_vat_registration`).Scan(&verified)
	if err == nil && verified {
		return nil
	}
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("the VAT registration: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM maple_vat_registration`); err != nil {
		return err
	}
	uri, sum, err := keep(ctx, "vat-registration", samplePDF("VAT Registration Certificate", [][2]string{
		{"Taxpayer", "Maple Online School Ltd"}, {"TIN", sampleTIN}, {"VAT registered from", "1 May 2026"},
	}))
	if err != nil {
		return fmt.Errorf("the VAT certificate: %w", err)
	}
	_, err = tx.Exec(ctx, `INSERT INTO maple_vat_registration (tin, effective_from, certificate_uri, certificate_sha256,
			recorded_by, recorded_at, verified_by, verified_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
		sampleTIN, sampleVATFrom, uri, sum, admin, eatAt("2026-04-20", "09:15"), verifier, eatAt("2026-04-22", "11:40"))
	return err
}

// seedTaxSales posts October's sales and their eFRIS receipts; a sale already posted changes nothing.
func seedTaxSales(ctx context.Context, tx pgx.Tx) error {
	for _, s := range sampleTaxSales() {
		stream := ledger.B2CMarketplace
		if s.Institution {
			stream = ledger.B2BInstitutional
		}
		if err := ledger.RecordSubscription(ctx, tx, ledger.SubscriptionPayment{Key: s.key(), Stream: stream, Date: s.Date, Gross: s.Gross,
			Method: s.Method, Months: 1, Customer: s.Customer, What: s.What}); err != nil {
			return fmt.Errorf("%s: %w", s.Reference, err)
		}
		var entry string
		if err := tx.QueryRow(ctx, `SELECT e.idempotency_key FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id
				WHERE starts_with(e.idempotency_key, $1) AND l.account_code = $2 AND l.credit_minor > 0 ORDER BY e.id LIMIT 1`,
			s.key(), ledger.VATOutput).Scan(&entry); err != nil {
			return fmt.Errorf("%s holds no VAT (is the registration verified?): %w", s.Reference, err)
		}
		status, fdn, at := "Pending", (*string)(nil), (*time.Time)(nil)
		if s.Receipt != "" {
			sent := eatAt("2026-10-26", "14:32")
			status, fdn, at = "Submitted", &s.Receipt, &sent
		}
		if _, err := tx.Exec(ctx, `INSERT INTO maple_efris_receipts (entry_key, reference, invoice, status, fdn, attempts, submitted_at)
				VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (entry_key) DO NOTHING`,
			entry, s.Reference, s.Invoice, status, fdn, map[bool]int{true: 1, false: 0}[s.Receipt != ""], at); err != nil {
			return fmt.Errorf("%s's eFRIS receipt: %w", s.Reference, err)
		}
	}
	// Receipts the API numbers later start above the sample's.
	_, err := tx.Exec(ctx, `SELECT setval('maple_efris_number', GREATEST((SELECT last_value FROM maple_efris_number), 100))`)
	return err
}

// seedOctoberReturn pays, files and verifies October's VAT return, once.
func seedOctoberReturn(ctx context.Context, tx pgx.Tx, admin, verifier int64) (int64, error) {
	october := time.Date(2026, time.October, 1, 0, 0, 0, 0, time.UTC)
	paid, err := ledger.RemitVAT(ctx, tx, october, octoberPRN, time.Date(2026, time.November, 10, 0, 0, 0, 0, time.UTC), admin)
	if errors.Is(err, ledger.ErrVATRemitted) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("pay October's VAT: %w", err)
	}
	uri, sum, err := keep(ctx, "returns", samplePDF("VAT Return (Oct 2026) – Acknowledgement", [][2]string{
		{"TIN", sampleTIN}, {"Return", octoberReturn}, {"Period", "October 2026"}, {"Output VAT (UGX)", pdfdoc.Grouped(paid)}, {"PRN", octoberPRN},
	}))
	if err != nil {
		return 0, fmt.Errorf("October's acknowledgement: %w", err)
	}
	due, _ := ledger.StatutoryDue(ledger.ObligationVAT, "2026-10")
	holidays, err := ledger.GazettedHolidays(ctx, tx, due.AddDate(0, 0, -ledger.AlertLeadDays), due)
	if err != nil {
		return 0, err
	}
	effective := ledger.EffectiveDue(due, holidays)
	_, err = tx.Exec(ctx, `INSERT INTO tax_obligations (obligation_type, period, statutory_due, effective_due, alert_start, roles,
			liability_ugx, filed_amount_ugx, filing_reference, receipt_uri, receipt_sha256, filed_at, ura_prn, payment_entry_key,
			amount_paid_ugx, paid_at, completed_by, completed_at, verified_by, verified_at, status)
		VALUES ($1, '2026-10', $2, $3, $4, $5, $6, $6, $7, $8, $9, $10, $11, 'vat:remit:2026-10', $6, '2026-11-10', $12, $10, $13, $14, $15)
		ON CONFLICT (obligation_type, period) DO NOTHING`,
		ledger.ObligationVAT, due, effective, effective.AddDate(0, 0, -ledger.AlertLeadDays), ledger.ObligationRoles[ledger.ObligationVAT],
		paid, octoberReturn, uri, sum, eatAt("2026-11-10", "10:05"), octoberPRN, admin, verifier, eatAt("2026-11-11", "09:30"), ledger.StatusVerified)
	if err != nil {
		return 0, fmt.Errorf("October's VAT return: %w", err)
	}
	return paid, nil
}

func seedTaxForward(ctx context.Context, tx pgx.Tx) error {
	october := time.Date(2026, time.October, 1, 0, 0, 0, 0, time.UTC)
	vat, err := ledger.VATForMonth(ctx, tx, october)
	if err != nil {
		return err
	}
	var wht int64
	if err := tx.QueryRow(ctx, `SELECT COALESCE(sum(wht_ugx), 0)::bigint FROM wht_ledgers WHERE tax_month = $1`, october).Scan(&wht); err != nil {
		return fmt.Errorf("October's withholding: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = $1`, taxForwardPage); err != nil {
		return err
	}
	for k, amount := range taxForward(vat, wht) {
		if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, $2, $3, $4)`,
			taxForwardPage, k.measure, k.period, amount); err != nil {
			return err
		}
	}
	return nil
}

type taxAuditSeed struct {
	at   time.Time
	by   int64
	line string
}

func seedTaxRecords(ctx context.Context, tx pgx.Tx, admin, verifier int64, paid int64) error {
	for i, e := range sampleExemptions {
		if _, err := tx.Exec(ctx, `INSERT INTO maple_tax_exemptions (item, rule, position) VALUES ($1, $2, $3)
				ON CONFLICT (item) DO UPDATE SET rule = EXCLUDED.rule, position = EXCLUDED.position`, e[0], e[1], i+1); err != nil {
			return fmt.Errorf("the VAT treatment %q: %w", e[0], err)
		}
	}
	accepted := 0
	for _, s := range sampleTaxSales() {
		if s.Receipt != "" {
			accepted++
		}
	}
	lines := []taxAuditSeed{
		{eatAt("2026-04-20", "09:15"), admin, "recorded Maple's VAT registration (TIN " + sampleTIN + ", VAT from 1 May 2026)"},
		{eatAt("2026-04-22", "11:40"), verifier, "verified Maple's VAT registration"},
		{eatAt("2026-10-26", "14:32"), admin, fmt.Sprintf("synced October 2026 with eFRIS: %d accepted, 0 failed", accepted)},
	}
	if paid > 0 {
		lines = append(lines,
			taxAuditSeed{eatAt("2026-11-10", "10:05"), admin, fmt.Sprintf("paid October 2026 VAT of UGX %s with PRN %s and filed the return", pdfdoc.Grouped(paid), octoberPRN)},
			taxAuditSeed{eatAt("2026-11-11", "09:30"), verifier, "verified VAT Return (Oct 2026)"})
	}
	for _, l := range lines {
		if _, err := tx.Exec(ctx, `INSERT INTO maple_tax_audit (at, user_id, line) SELECT $1, $2, $3
				WHERE NOT EXISTS (SELECT 1 FROM maple_tax_audit WHERE at = $1 AND line = $3)`, l.at, l.by, l.line); err != nil {
			return fmt.Errorf("the tax audit trail: %w", err)
		}
	}
	return nil
}

// seedTax stores the Tax page's sample once; a second run changes nothing but the figures brought forward.
func seedTax(ctx context.Context, pool *pgxpool.Pool, adminEmail string) (int, error) {
	sales := sampleTaxSales()
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var admin int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, adminEmail).Scan(&admin); err != nil {
			return fmt.Errorf("the design admin %s: %w", adminEmail, err)
		}
		verifier, err := personAs(ctx, tx, "James K.", "admin")
		if err != nil {
			return err
		}
		if err := seedVATRegistration(ctx, tx, admin, verifier); err != nil {
			return err
		}
		if err := seedTaxSales(ctx, tx); err != nil {
			return err
		}
		if err := seedTaxForward(ctx, tx); err != nil {
			return err
		}
		paid, err := seedOctoberReturn(ctx, tx, admin, verifier)
		if err != nil {
			return err
		}
		return seedTaxRecords(ctx, tx, admin, verifier, paid)
	})
	return len(sales), err
}
