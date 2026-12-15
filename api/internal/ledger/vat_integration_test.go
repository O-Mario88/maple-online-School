package ledger

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
)

var errRollback = errors.New("roll the test back")

// Maple's VAT registration (Edwin, 14 Dec 2026) is recorded by one admin and verified by another before it starts;
// from its effective date Maple's sales hold 18% output VAT in 2330, a refund of unearned months gives back their
// VAT too, and each month's net output VAT is a VAT_MONTHLY obligation paid to URA from the tax reserve bank. The
// whole test runs in one transaction that is rolled back, so the registration never reaches the other tests' books.
func TestMaplesVATRegistrationTaxesItsSalesFromTheDayItStarts(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	admin, checker := b.w.Person("admin", "", 0), b.w.Person("admin", "", 0)
	starts := b.month
	recordedOn := starts.AddDate(0, 0, -10)
	reg := VATRegistration{TIN: "1000123456", EffectiveFrom: starts, CertificateURI: "file://archive/vat-certificate.pdf",
		CertificateSHA256: strings.Repeat("a", 64), RecordedBy: admin}

	err := b.tx(func(tx pgx.Tx) error {
		for _, bad := range []VATRegistration{
			{TIN: "12345", EffectiveFrom: starts, CertificateURI: reg.CertificateURI, CertificateSHA256: reg.CertificateSHA256, RecordedBy: admin},
			{TIN: reg.TIN, EffectiveFrom: recordedOn.AddDate(0, 0, -1), CertificateURI: reg.CertificateURI, CertificateSHA256: reg.CertificateSHA256, RecordedBy: admin},
			{TIN: reg.TIN, EffectiveFrom: starts, CertificateSHA256: reg.CertificateSHA256, RecordedBy: admin},
			{TIN: reg.TIN, EffectiveFrom: starts, CertificateURI: reg.CertificateURI, CertificateSHA256: "abc", RecordedBy: admin},
		} {
			if err := RecordVATRegistration(ctx, tx, bad, recordedOn); !errors.Is(err, ErrVATRegistration) {
				t.Errorf("%+v: %v", bad, err)
			}
		}
		if err := VerifyVATRegistration(ctx, tx, checker, recordedOn); !errors.Is(err, ErrVATRegistrationNone) {
			t.Errorf("nothing to verify yet: %v", err)
		}
		if err := RecordVATRegistration(ctx, tx, reg, recordedOn); err != nil {
			return err
		}
		if p, err := PolicyAt(ctx, tx, starts.AddDate(0, 0, 4)); err != nil || p.VAT {
			t.Errorf("a recorded registration starts nothing until it is verified: %v %v", p.VAT, err)
		}
		if err := VerifyVATRegistration(ctx, tx, admin, recordedOn); !errors.Is(err, ErrVATRegistrationOwn) {
			t.Errorf("its recorder can't verify it: %v", err)
		}
		if err := VerifyVATRegistration(ctx, tx, checker, starts.AddDate(0, 0, 1)); !errors.Is(err, ErrVATRegistrationLate) {
			t.Errorf("a registration verified after it started would miss sales: %v", err)
		}
		if err := VerifyVATRegistration(ctx, tx, checker, recordedOn.AddDate(0, 0, 2)); err != nil {
			return err
		}
		if err := VerifyVATRegistration(ctx, tx, checker, recordedOn.AddDate(0, 0, 2)); !errors.Is(err, ErrVATRegistrationVerified) {
			t.Errorf("a registration is verified once: %v", err)
		}
		if err := RecordVATRegistration(ctx, tx, reg, recordedOn); !errors.Is(err, ErrVATRegistrationVerified) {
			t.Errorf("a verified registration can't be recorded over: %v", err)
		}
		if p, err := PolicyAt(ctx, tx, starts.AddDate(0, 0, -1)); err != nil || p.VAT {
			t.Errorf("the day before it starts carries no VAT: %v %v", p.VAT, err)
		}

		pay := func(key string, gross int64, months int) error {
			return RecordSubscription(ctx, tx, SubscriptionPayment{Key: b.prefix + key, Stream: B2CMarketplace, Date: starts.AddDate(0, 0, 4),
				Gross: gross, Method: "mtn_momo", Months: months})
		}
		if err := pay("sub:1:pay-1", 125_000, 1); err != nil {
			return err
		}
		if err := pay("sub:4:pay-1", 320_000, 3); err != nil {
			return err
		}
		if got := vatBalance(t, tx, b.prefix); got != -(19_068 + 48_814) {
			t.Errorf("the month's sales hold their VAT in 2330: %d", got)
		}
		if _, err := Recognize(ctx, tx, starts.AddDate(0, 1, 1), b.prefix); err != nil {
			return err
		}
		refunded, err := RefundUnearned(ctx, tx, b.prefix+"sub:4:pay-1", b.prefix+"refund:sub-4", starts.AddDate(0, 1, 10))
		if err != nil {
			return err
		}
		if refunded != 90_395+16_271 {
			t.Errorf("the unearned month is refunded with its VAT: %d", refunded)
		}
		if got := vatBalance(t, tx, b.prefix); got != -(19_068 + 48_814 - 16_271) {
			t.Errorf("the refund gives back its share of the VAT: %d", got)
		}

		month, err := VATForMonth(ctx, tx, starts)
		if err != nil || month != 19_068+48_814 {
			t.Errorf("the month's output VAT: %d %v", month, err)
		}
		today := starts.AddDate(0, 0, 20)
		if _, err := ScheduleObligations(ctx, tx, today); err != nil {
			return err
		}
		if err := RefreshObligations(ctx, tx, today); err != nil {
			return err
		}
		var liability int64
		var roles []string
		if err := tx.QueryRow(ctx, `SELECT liability_ugx, roles FROM tax_obligations WHERE obligation_type = $1 AND period = $2`,
			ObligationVAT, starts.Format("2006-01")).Scan(&liability, &roles); err != nil {
			t.Fatalf("the month's VAT return is on the calendar: %v", err)
		}
		if liability != 67_882 || strings.Join(roles, ",") != "ACCOUNTANT,TAX_OFFICER" {
			t.Errorf("the VAT return owes the month's VAT: %d %v", liability, roles)
		}
		var before int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM tax_obligations WHERE obligation_type = $1 AND period < $2`,
			ObligationVAT, starts.Format("2006-01")).Scan(&before); err != nil || before != 0 {
			t.Errorf("no VAT return before the registration: %d %v", before, err)
		}

		if _, err := RemitVAT(ctx, tx, starts, "PRN-1", starts.AddDate(0, 0, 25), checker); !errors.Is(err, ErrVATMonthOpen) {
			t.Errorf("a month is paid once it is over: %v", err)
		}
		if _, err := RemitVAT(ctx, tx, starts, "", starts.AddDate(0, 1, 3), checker); !errors.Is(err, ErrVATPRN) {
			t.Errorf("a payment needs URA's PRN: %v", err)
		}
		paid, err := RemitVAT(ctx, tx, starts, "PRN-2200-VAT", starts.AddDate(0, 1, 3), checker)
		if err != nil || paid != 67_882 {
			t.Errorf("the month's VAT is paid: %d %v", paid, err)
		}
		if _, err := RemitVAT(ctx, tx, starts, "PRN-2200-VAT", starts.AddDate(0, 1, 4), checker); !errors.Is(err, ErrVATRemitted) {
			t.Errorf("a month is paid once: %v", err)
		}
		if err := RefreshObligations(ctx, tx, starts.AddDate(0, 1, 4)); err != nil {
			return err
		}
		var status, prn string
		if err := tx.QueryRow(ctx, `SELECT status, ura_prn FROM tax_obligations WHERE obligation_type = $1 AND period = $2`,
			ObligationVAT, starts.Format("2006-01")).Scan(&status, &prn); err != nil || status != "PAID_UNFILED" || prn != "PRN-2200-VAT" {
			t.Errorf("the obligation sees the payment: %s %s %v", status, prn, err)
		}
		return errRollback
	})
	if !errors.Is(err, errRollback) {
		t.Fatal(err)
	}
}

func vatBalance(t *testing.T, tx pgx.Tx, prefix string) int64 {
	t.Helper()
	var n int64
	if err := tx.QueryRow(context.Background(), `SELECT COALESCE(sum(l.debit_minor - l.credit_minor), 0)::bigint
		FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id WHERE e.idempotency_key LIKE $1 || '%' AND l.account_code = $2`,
		prefix, VATOutput).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}
