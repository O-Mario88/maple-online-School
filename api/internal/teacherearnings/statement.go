package teacherearnings

// The Tax Statements card's Download PDF on the teacher's earnings page: one calendar year of what the teacher
// earned (by kind) and every payout from Maple's ledger with its withholding tax (by the teacher's verified tax
// profile since phase 27e: 6% of every resident payout, 15% or the treaty rate for a non-resident), the URA PRN it
// was remitted under once it has been (phase 27g), and what the teacher was sent.

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

const (
	statementPath = "/api/v1/teacher/earnings/statement/"
	// firstStatementYear and the current year bound the years a statement can be asked for.
	firstStatementYear = 2020
	colAmount          = 545
	colGross, colWHT   = 330, 430
	colPRN             = 130
)

// sourceNames are how the statement names each kind of earning.
var sourceNames = map[string]string{"byos_class": "BYOS classes", "marketplace_class": "Marketplace classes", "resource_sale": "Resource sales",
	"video_buyout": "Work-for-hire lesson buyouts"}

// statementEarning is one kind of earning over the year.
type statementEarning struct {
	kind   string
	amount int64
}

// statementPayout is one payout as the ledger posted it.
type statementPayout struct {
	date            time.Time
	gross, withheld int64
	prn             string
}

// statement is a teacher's year.
type statement struct {
	teacher  string
	year     int
	earnings []statementEarning
	payouts  []statementPayout
}

func (h *Handler) loadStatement(ctx context.Context, teacher int64, year int) (statement, error) {
	s := statement{year: year}
	if err := h.pool.QueryRow(ctx, `SELECT COALESCE(NULLIF(full_name, ''), email) FROM accounts_user WHERE id = $1`, teacher).Scan(&s.teacher); err != nil {
		return s, fmt.Errorf("teacher: %w", err)
	}
	// Earnings, and the lessons Maple bought from the teacher outright (work-for-hire buyouts, phase 27h).
	rows, err := h.pool.Query(ctx, `SELECT kind, amount FROM (
		SELECT source_type AS kind, sum(amount_minor)::bigint AS amount FROM teacher_earning_records
		WHERE teacher_id = $1 AND status = 'completed' AND extract(year FROM earned_at AT TIME ZONE 'Africa/Kampala') = $2
		GROUP BY source_type
		UNION ALL
		SELECT 'video_buyout', sum(l.debit_minor)::bigint FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id
		WHERE e.source_type = 'video_buyout' AND e.metadata->>'teacher' = $1::bigint::text AND l.account_code = $3
		  AND extract(year FROM e.entry_date) = $2
		HAVING count(*) > 0) x ORDER BY kind`, teacher, year, ledger.VideoLibrary)
	if err != nil {
		return s, fmt.Errorf("earnings: %w", err)
	}
	for rows.Next() {
		var e statementEarning
		if err := rows.Scan(&e.kind, &e.amount); err != nil {
			rows.Close()
			return s, err
		}
		s.earnings = append(s.earnings, e)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return s, err
	}
	// Payouts from 2120, and buyouts paid to the teacher (their cost in 1610), each with what was withheld.
	rows, err = h.pool.Query(ctx, `SELECT e.entry_date,
		COALESCE(sum(l.debit_minor) FILTER (WHERE l.account_code = $3 AND l.entity_type = 'teacher' AND l.entity_id = $1
			OR e.source_type = 'video_buyout' AND l.account_code = $6), 0)::bigint,
		COALESCE(sum(l.credit_minor) FILTER (WHERE l.account_code IN ($4, $5)), 0)::bigint,
		COALESCE((SELECT x.ura_prn FROM wht_ledgers x WHERE x.entry_key = e.idempotency_key AND x.remitted_at IS NOT NULL), '')
		FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id
		WHERE extract(year FROM e.entry_date) = $2
		  AND (e.source_type = 'teacher_payout'
		       AND EXISTS (SELECT 1 FROM journal_lines t WHERE t.entry_id = e.id AND t.account_code = $3 AND t.entity_type = 'teacher' AND t.entity_id = $1)
		    OR e.source_type = 'video_buyout' AND e.metadata->>'teacher' = $1::bigint::text)
		GROUP BY e.id, e.entry_date, e.idempotency_key ORDER BY e.entry_date, e.id`,
		teacher, year, ledger.TeacherPayable, ledger.WithholdingTax, ledger.WithholdingNonResident, ledger.VideoLibrary)
	if err != nil {
		return s, fmt.Errorf("payouts: %w", err)
	}
	for rows.Next() {
		var p statementPayout
		if err := rows.Scan(&p.date, &p.gross, &p.withheld, &p.prn); err != nil {
			rows.Close()
			return s, err
		}
		s.payouts = append(s.payouts, p)
	}
	rows.Close()
	return s, rows.Err()
}

func nameOf(kind string) string {
	if n, ok := sourceNames[kind]; ok {
		return n
	}
	return kind
}

// statementDocument lays out the year as an A4 PDF.
func statementDocument(s statement) []byte {
	p := pdfdoc.New()
	x := pdfdoc.MarginX
	p.Text(x, "Maple Online School", true, 18)
	p.Next(26)
	p.Text(x, fmt.Sprintf("Tax Statement %d", s.year), true, 14)
	p.Next(pdfdoc.LineGap)
	p.Text(x, fmt.Sprintf("%s • 1 January to 31 December %d", s.teacher, s.year), false, 10)
	p.Next(28)

	p.Text(x, "Earnings (UGX)", true, 12)
	p.Next(pdfdoc.LineGap)
	p.Rule()
	var earned int64
	for _, e := range s.earnings {
		p.Text(x, nameOf(e.kind), false, 10)
		p.TextRight(colAmount, pdfdoc.Grouped(e.amount), false, 10)
		p.Next(pdfdoc.LineGap)
		earned += e.amount
	}
	p.Rule()
	p.Text(x, "Total earned", true, 10)
	p.TextRight(colAmount, pdfdoc.Grouped(earned), true, 10)
	p.Next(30)

	p.Text(x, "Payouts (UGX)", true, 12)
	p.Next(pdfdoc.LineGap)
	p.Text(x, "Date", true, 9)
	p.Text(colPRN, "URA PRN", true, 9)
	p.TextRight(colGross, "Gross", true, 9)
	p.TextRight(colWHT, "Withholding tax", true, 9)
	p.TextRight(colAmount, "Sent to you", true, 9)
	p.Next(pdfdoc.LineGap)
	p.Rule()
	var gross, withheld int64
	for _, o := range s.payouts {
		p.Text(x, o.date.Format("2 Jan 2006"), false, 10)
		if o.prn != "" {
			p.Text(colPRN, o.prn, false, 9)
		}
		p.TextRight(colGross, pdfdoc.Grouped(o.gross), false, 10)
		p.TextRight(colWHT, pdfdoc.Grouped(o.withheld), false, 10)
		p.TextRight(colAmount, pdfdoc.Grouped(o.gross-o.withheld), false, 10)
		p.Next(pdfdoc.LineGap)
		gross, withheld = gross+o.gross, withheld+o.withheld
	}
	if len(s.payouts) == 0 {
		p.Text(x, "No payouts this year.", false, 10)
		p.Next(pdfdoc.LineGap)
	}
	p.Rule()
	p.Text(x, "Total", true, 10)
	p.TextRight(colGross, pdfdoc.Grouped(gross), true, 10)
	p.TextRight(colWHT, pdfdoc.Grouped(withheld), true, 10)
	p.TextRight(colAmount, pdfdoc.Grouped(gross-withheld), true, 10)
	p.Next(30)
	p.Text(x, "Withholding tax is kept from your payouts and paid by Maple to the Uganda Revenue Authority on your behalf;", false, 9)
	p.Next(13)
	p.Text(x, "the URA PRN shows the payment that carried it. Keep this statement with your tax records.", false, 9)
	return p.Bytes()
}

func (h *Handler) taxStatement(w http.ResponseWriter, r *http.Request) {
	now := schoolday.Now()
	year := now.Year()
	if raw := r.URL.Query().Get("year"); raw != "" {
		y, err := strconv.Atoi(raw)
		if err != nil || y < firstStatementYear || y > now.Year() {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose a year to download.")
			return
		}
		year = y
	}
	s, err := h.loadStatement(r.Context(), identity.UserFrom(r.Context()).ID, year)
	if err != nil {
		slog.Error("teacherearnings: tax statement", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not make the statement.")
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%d_Maple_Educator_Tax_Statement.pdf"`, year))
	_, _ = w.Write(statementDocument(s))
}
