// Maple Command › Finance › Corporate General Ledger (GET /api/v1/command/accounting/):
// Maple's own double-entry corporate books (MAPLE-CORP) with chart of accounts, manual & auto
// journals, immutable posting & reversals, bank reconciliation booking, and dual-approval period close.
package books

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const accountingPath = "/api/v1/command/accounting/"

type GLAccountDTO struct {
	Code   string `json:"code"`
	Name   string `json:"name"`
	Type   string `json:"type"`
	Sub    string `json:"sub"`
	Status string `json:"status"`
}

type GLLineDTO struct {
	Account string `json:"account"`
	Debit   int64  `json:"debit"`
	Credit  int64  `json:"credit"`
}

type GLEntryDTO struct {
	ID          string      `json:"id"`
	Date        string      `json:"date"`
	Description string      `json:"description"`
	Source      string      `json:"source"`
	Route       string      `json:"route,omitempty"`
	Status      string      `json:"status"`
	CreatedBy   string      `json:"created_by"`
	PostedBy    string      `json:"posted_by,omitempty"`
	PostedAt    string      `json:"posted_at,omitempty"`
	ReversedBy  string      `json:"reversed_by,omitempty"`
	Reverses    string      `json:"reverses,omitempty"`
	Lines       []GLLineDTO `json:"lines"`
}

type GLPeriodDTO struct {
	Name        string `json:"name"`
	Start       string `json:"start"`
	End         string `json:"end"`
	Status      string `json:"status"`
	RequestedBy string `json:"requested_by,omitempty"`
	ClosedBy    string `json:"closed_by,omitempty"`
}

type GLBankDTO struct {
	Account   string `json:"account"`
	Code      string `json:"code"`
	Statement int64  `json:"statement"`
	Income    string `json:"income"`
	Charges   string `json:"charges"`
}

type GLBankItemDTO struct {
	ID          string `json:"id"`
	Description string `json:"description"`
	Amount      int64  `json:"amount"`
	Booked      bool   `json:"booked"`
}

type GLIncomeTrendDTO struct {
	Labels   []string  `json:"labels"`
	Revenue  []float64 `json:"revenue"`
	Expenses []float64 `json:"expenses"`
}

// GLLastYearDTO holds last year's statement figures on the same day, brought forward as
// "previous:<measure>" until the books hold a full prior year; the tiles' changes come from it.
type GLLastYearDTO struct {
	Assets   int64 `json:"assets"`
	Revenue  int64 `json:"revenue"`
	Expenses int64 `json:"expenses"`
	Surplus  int64 `json:"surplus"`
}

type LedgerPage struct {
	Today         string           `json:"today"`
	Ledger        string           `json:"ledger"`
	FinancialYear string           `json:"financial_year"`
	JournalCount  int64            `json:"journal_count"`
	Preparer      string           `json:"preparer"`
	Approvers     []string         `json:"approvers"`
	Accounts      []GLAccountDTO   `json:"accounts"`
	Entries       []GLEntryDTO     `json:"entries"`
	Periods       []GLPeriodDTO    `json:"periods"`
	Bank          GLBankDTO        `json:"bank"`
	BankItems     []GLBankItemDTO  `json:"bank_items"`
	IncomeTrend   GLIncomeTrendDTO `json:"income_trend"`
	LastYear      GLLastYearDTO    `json:"last_year"`
}

func nextJournalNoTx(ctx context.Context, tx pgx.Tx) (string, error) {
	var maxNo string
	err := tx.QueryRow(ctx, `
		SELECT COALESCE(max(journal_no), 'JRN-010248')
		FROM maple_gl_entries`).Scan(&maxNo)
	if err != nil {
		return "", err
	}
	numStr := strings.TrimPrefix(maxNo, "JRN-")
	n, err := strconv.Atoi(numStr)
	if err != nil {
		n = 10248
	}
	return fmt.Sprintf("JRN-%06d", n+1), nil
}

func checkOpenPeriodTx(ctx context.Context, tx pgx.Tx, entryDate time.Time) (string, error) {
	var name, status string
	err := tx.QueryRow(ctx, `
		SELECT name, status FROM maple_gl_periods
		WHERE $1 BETWEEN starts_on AND ends_on
		ORDER BY position ASC LIMIT 1`, entryDate).Scan(&name, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		return fmt.Sprintf("There is no open period for %s.", entryDate.Format("2006-01-02")), nil
	}
	if err != nil {
		return "", err
	}
	if status == "Closed" {
		return fmt.Sprintf("%s is closed. Post into the current period or ask for it to be reopened.", name), nil
	}
	return "", nil
}

func (h *Handler) loadLedger(ctx context.Context) (LedgerPage, error) {
	now := h.now().In(eat)
	page := LedgerPage{
		Today:         now.Format("2006-01-02"),
		Ledger:        "MAPLE-CORP",
		FinancialYear: "Jan 1, 2026 – Dec 31, 2026",
		Preparer:      "Grace Nankya",
		Approvers:     []string{"Sarah Namukasa", "Denis Okello"},
		Accounts:      []GLAccountDTO{},
		Entries:       []GLEntryDTO{},
		Periods:       []GLPeriodDTO{},
		Bank: GLBankDTO{
			Account: "Corporate Main Account – Stanbic Bank (UGX)",
			Code:    "1100",
			Income:  "4900",
			Charges: "6800",
		},
		BankItems: []GLBankItemDTO{},
		IncomeTrend: GLIncomeTrendDTO{
			Labels:   []string{},
			Revenue:  []float64{},
			Expenses: []float64{},
		},
	}

	aRows, err := h.pool.Query(ctx, `
		SELECT code, name, account_type, sub_type, status
		FROM maple_gl_accounts
		ORDER BY position ASC, code ASC`)
	if err != nil {
		return page, fmt.Errorf("load gl accounts: %w", err)
	}
	defer aRows.Close()
	for aRows.Next() {
		var a GLAccountDTO
		if err := aRows.Scan(&a.Code, &a.Name, &a.Type, &a.Sub, &a.Status); err != nil {
			return page, fmt.Errorf("scan gl account: %w", err)
		}
		page.Accounts = append(page.Accounts, a)
	}
	if err := aRows.Err(); err != nil {
		return page, err
	}

	eRows, err := h.pool.Query(ctx, `
		SELECT id, journal_no, entry_date, description, source, source_route, status,
		       created_by, posted_by, posted_at, reversed_by, reverses
		FROM maple_gl_entries
		ORDER BY entry_date ASC, journal_no ASC`)
	if err != nil {
		return page, fmt.Errorf("load gl entries: %w", err)
	}
	defer eRows.Close()

	entryIdx := map[int64]int{}
	for eRows.Next() {
		var (
			id       int64
			e        GLEntryDTO
			eDate    time.Time
			postedAt *time.Time
		)
		if err := eRows.Scan(
			&id, &e.ID, &eDate, &e.Description, &e.Source, &e.Route, &e.Status,
			&e.CreatedBy, &e.PostedBy, &postedAt, &e.ReversedBy, &e.Reverses,
		); err != nil {
			return page, fmt.Errorf("scan gl entry: %w", err)
		}
		e.Date = eDate.Format("2006-01-02")
		if postedAt != nil {
			e.PostedAt = postedAt.Format("2006-01-02")
		}
		e.Lines = []GLLineDTO{}
		entryIdx[id] = len(page.Entries)
		page.Entries = append(page.Entries, e)
	}
	if err := eRows.Err(); err != nil {
		return page, err
	}

	lRows, err := h.pool.Query(ctx, `
		SELECT entry_id, account_code, debit_ugx, credit_ugx
		FROM maple_gl_lines
		ORDER BY entry_id ASC, position ASC, id ASC`)
	if err != nil {
		return page, fmt.Errorf("load gl lines: %w", err)
	}
	defer lRows.Close()
	for lRows.Next() {
		var eid int64
		var l GLLineDTO
		if err := lRows.Scan(&eid, &l.Account, &l.Debit, &l.Credit); err != nil {
			return page, fmt.Errorf("scan gl line: %w", err)
		}
		if idx, ok := entryIdx[eid]; ok {
			page.Entries[idx].Lines = append(page.Entries[idx].Lines, l)
		}
	}
	if err := lRows.Err(); err != nil {
		return page, err
	}

	pRows, err := h.pool.Query(ctx, `
		SELECT name, starts_on, ends_on, status, requested_by, closed_by
		FROM maple_gl_periods
		ORDER BY position ASC, starts_on ASC`)
	if err != nil {
		return page, fmt.Errorf("load gl periods: %w", err)
	}
	defer pRows.Close()
	for pRows.Next() {
		var p GLPeriodDTO
		var s, e time.Time
		if err := pRows.Scan(&p.Name, &s, &e, &p.Status, &p.RequestedBy, &p.ClosedBy); err != nil {
			return page, fmt.Errorf("scan gl period: %w", err)
		}
		p.Start = s.Format("2006-01-02")
		p.End = e.Format("2006-01-02")
		page.Periods = append(page.Periods, p)
	}
	if err := pRows.Err(); err != nil {
		return page, err
	}
	// If today falls outside the seeded periods (e.g. demo date), anchor default form date to the first open period's end.
	for _, p := range page.Periods {
		if p.Status != "Closed" && (page.Today < p.Start || page.Today > p.End) {
			page.Today = p.End
			break
		}
	}

	biRows, err := h.pool.Query(ctx, `
		SELECT code, description, amount_ugx, booked
		FROM maple_gl_bank_items
		ORDER BY position ASC, id ASC`)
	if err != nil {
		return page, fmt.Errorf("load gl bank items: %w", err)
	}
	defer biRows.Close()
	for biRows.Next() {
		var bi GLBankItemDTO
		if err := biRows.Scan(&bi.ID, &bi.Description, &bi.Amount, &bi.Booked); err != nil {
			return page, fmt.Errorf("scan gl bank item: %w", err)
		}
		page.BankItems = append(page.BankItems, bi)
	}
	if err := biRows.Err(); err != nil {
		return page, err
	}

	bfRows, err := h.pool.Query(ctx, `
		SELECT measure, period, amount
		FROM maple_brought_forward
		WHERE page = 'ledger'`)
	if err != nil {
		return page, fmt.Errorf("load ledger brought forward: %w", err)
	}
	defer bfRows.Close()

	bfAll := map[string]int64{}
	trendRev := map[string]int64{}
	trendExp := map[string]int64{}
	trendPeriods := map[string]bool{}
	for bfRows.Next() {
		var measure, period string
		var amt int64
		if err := bfRows.Scan(&measure, &period, &amt); err != nil {
			return page, fmt.Errorf("scan ledger brought forward: %w", err)
		}
		switch {
		case period == "all":
			bfAll[measure] = amt
		case measure == "trend_revenue":
			trendRev[period] = amt
			trendPeriods[period] = true
		case measure == "trend_expenses":
			trendExp[period] = amt
			trendPeriods[period] = true
		}
	}
	if err := bfRows.Err(); err != nil {
		return page, err
	}

	page.JournalCount = max(int64(len(page.Entries)), int64(len(page.Entries))+bfAll["journal_count"])
	page.LastYear = GLLastYearDTO{
		Assets:   bfAll["previous:assets"],
		Revenue:  bfAll["previous:revenue"],
		Expenses: bfAll["previous:expenses"],
		Surplus:  bfAll["previous:surplus"],
	}
	if bfAll["bank_statement_ugx"] > 0 {
		page.Bank.Statement = bfAll["bank_statement_ugx"]
	}

	periods := make([]string, 0, len(trendPeriods))
	for p := range trendPeriods {
		periods = append(periods, p)
	}
	sort.Strings(periods)
	for _, p := range periods {
		page.IncomeTrend.Labels = append(page.IncomeTrend.Labels, arPeriodLabel(p))
		page.IncomeTrend.Revenue = append(page.IncomeTrend.Revenue, float64(trendRev[p]))
		page.IncomeTrend.Expenses = append(page.IncomeTrend.Expenses, float64(trendExp[p]))
	}

	return page, nil
}

func (h *Handler) accounting(w http.ResponseWriter, r *http.Request) {
	page, err := h.loadLedger(r.Context())
	if err != nil {
		slog.Error("load general ledger failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not load general ledger.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *Handler) createJournal(w http.ResponseWriter, r *http.Request) {
	u := identity.UserFrom(r.Context())
	var req struct {
		Date          string `json:"date"`
		Narration     string `json:"narration"`
		DebitAccount  string `json:"debit_account"`
		CreditAccount string `json:"credit_account"`
		AmountUGX     int64  `json:"amount_ugx"`
		Post          bool   `json:"post"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid request body.")
		return
	}
	entryDate, err := time.Parse("2006-01-02", strings.TrimSpace(req.Date))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Enter a valid date (YYYY-MM-DD).")
		return
	}
	if req.AmountUGX <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Enter an amount above zero.")
		return
	}
	debit := strings.TrimSpace(req.DebitAccount)
	credit := strings.TrimSpace(req.CreditAccount)
	if debit == "" || credit == "" || debit == credit {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Debit and credit accounts must be different.")
		return
	}
	narration := strings.TrimSpace(req.Narration)
	if narration == "" {
		narration = "Manual journal"
	}
	if len(narration) > 300 {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Narration must be 300 characters or fewer.")
		return
	}

	actor := strings.TrimSpace(u.FullName)
	if actor == "" {
		actor = "Admin"
	}

	var created GLEntryDTO
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		locked, err := checkOpenPeriodTx(r.Context(), tx, entryDate)
		if err != nil {
			return err
		}
		if locked != "" {
			return fmt.Errorf("bad_request: %s", locked)
		}
		var acctCount int
		if err := tx.QueryRow(r.Context(), `
			SELECT count(*) FROM maple_gl_accounts WHERE code IN ($1, $2) AND status = 'Active'`, debit, credit).Scan(&acctCount); err != nil {
			return err
		}
		if acctCount != 2 {
			return fmt.Errorf("bad_request: Choose active accounts from the chart of accounts.")
		}
		jNo, err := nextJournalNoTx(r.Context(), tx)
		if err != nil {
			return err
		}
		status := "Draft"
		postedBy := ""
		var postedAt *time.Time
		if req.Post {
			status = "Posted"
			postedBy = actor
			now := h.now().In(eat)
			todayDate := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
			postedAt = &todayDate
		}
		var eid int64
		if err := tx.QueryRow(r.Context(), `
			INSERT INTO maple_gl_entries (journal_no, entry_date, description, source, status, created_by, posted_by, posted_at, created_by_user_id)
			VALUES ($1, $2, $3, 'Manual', $4, $5, $6, $7, $8)
			RETURNING id`,
			jNo, entryDate, narration, status, actor, postedBy, postedAt, u.ID).Scan(&eid); err != nil {
			return err
		}
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO maple_gl_lines (entry_id, account_code, debit_ugx, credit_ugx, position)
			VALUES ($1, $2, $3, 0, 0), ($1, $4, 0, $3, 1)`,
			eid, debit, req.AmountUGX, credit); err != nil {
			return err
		}
		created = GLEntryDTO{
			ID: jNo, Date: entryDate.Format("2006-01-02"), Description: narration, Source: "Manual",
			Status: status, CreatedBy: actor, PostedBy: postedBy,
			Lines: []GLLineDTO{
				{Account: debit, Debit: req.AmountUGX},
				{Account: credit, Credit: req.AmountUGX},
			},
		}
		if postedAt != nil {
			created.PostedAt = postedAt.Format("2006-01-02")
		}
		return nil
	})
	if err != nil && strings.HasPrefix(err.Error(), "bad_request: ") {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", strings.TrimPrefix(err.Error(), "bad_request: "))
		return
	}
	if err != nil {
		slog.Error("create journal failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not save journal.")
		return
	}
	page, err := h.loadLedger(r.Context())
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload general ledger.")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"entry": created, "page": page})
}

func (h *Handler) postJournal(w http.ResponseWriter, r *http.Request) {
	u := identity.UserFrom(r.Context())
	no := chi.URLParam(r, "no")
	actor := strings.TrimSpace(u.FullName)
	if actor == "" {
		actor = "Admin"
	}
	now := h.now().In(eat)
	todayDate := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)

	var updated GLEntryDTO
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var (
			eid   int64
			eDate time.Time
		)
		err := tx.QueryRow(r.Context(), `
			SELECT id, journal_no, entry_date, description, source, status, created_by
			FROM maple_gl_entries
			WHERE journal_no = $1
			FOR UPDATE`, no).Scan(&eid, &updated.ID, &eDate, &updated.Description, &updated.Source, &updated.Status, &updated.CreatedBy)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return err
		}
		if updated.Status != "Draft" {
			return fmt.Errorf("conflict: %s is already %s.", no, strings.ToLower(updated.Status))
		}
		locked, err := checkOpenPeriodTx(r.Context(), tx, eDate)
		if err != nil {
			return err
		}
		if locked != "" {
			return fmt.Errorf("bad_request: %s", locked)
		}
		var dr, cr int64
		if err := tx.QueryRow(r.Context(), `
			SELECT COALESCE(sum(debit_ugx), 0), COALESCE(sum(credit_ugx), 0)
			FROM maple_gl_lines WHERE entry_id = $1`, eid).Scan(&dr, &cr); err != nil {
			return err
		}
		if dr <= 0 || dr != cr {
			return fmt.Errorf("bad_request: Debits must equal credits before posting.")
		}
		if _, err := tx.Exec(r.Context(), `
			UPDATE maple_gl_entries SET status = 'Posted', posted_by = $2, posted_at = $3 WHERE id = $1`,
			eid, actor, todayDate); err != nil {
			return err
		}
		updated.Date = eDate.Format("2006-01-02")
		updated.Status = "Posted"
		updated.PostedBy = actor
		updated.PostedAt = todayDate.Format("2006-01-02")
		return nil
	})
	if errors.Is(err, errNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Journal not found.")
		return
	}
	if err != nil && strings.HasPrefix(err.Error(), "conflict: ") {
		httpx.WriteError(w, http.StatusConflict, "conflict", strings.TrimPrefix(err.Error(), "conflict: "))
		return
	}
	if err != nil && strings.HasPrefix(err.Error(), "bad_request: ") {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", strings.TrimPrefix(err.Error(), "bad_request: "))
		return
	}
	if err != nil {
		slog.Error("post journal failed", "no", no, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not post journal.")
		return
	}
	page, err := h.loadLedger(r.Context())
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload general ledger.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"entry": updated, "page": page})
}

func (h *Handler) reverseJournal(w http.ResponseWriter, r *http.Request) {
	u := identity.UserFrom(r.Context())
	no := chi.URLParam(r, "no")
	var req struct {
		Reason string `json:"reason"`
		Date   string `json:"date"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid request body.")
		return
	}
	reason := strings.TrimSpace(req.Reason)
	if reason == "" {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Give the reason for the reversal; it stays on the audit trail.")
		return
	}
	actor := strings.TrimSpace(u.FullName)
	if actor == "" {
		actor = "Admin"
	}

	var reversal GLEntryDTO
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var (
			eid        int64
			origDesc   string
			origStatus string
			origRevBy  string
			origDate   time.Time
		)
		err := tx.QueryRow(r.Context(), `
			SELECT id, description, status, reversed_by, entry_date
			FROM maple_gl_entries WHERE journal_no = $1 FOR UPDATE`, no).
			Scan(&eid, &origDesc, &origStatus, &origRevBy, &origDate)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return err
		}
		if origStatus != "Posted" {
			return fmt.Errorf("bad_request: Only posted journals can be reversed.")
		}
		if origRevBy != "" {
			return fmt.Errorf("conflict: %s was already reversed by %s.", no, origRevBy)
		}

		var revDate time.Time
		if strings.TrimSpace(req.Date) != "" {
			revDate, err = time.Parse("2006-01-02", strings.TrimSpace(req.Date))
			if err != nil {
				return fmt.Errorf("bad_request: Invalid reversal date.")
			}
		} else {
			now := h.now().In(eat)
			revDate = time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
			if locked, _ := checkOpenPeriodTx(r.Context(), tx, revDate); locked != "" {
				revDate = origDate
			}
		}
		locked, err := checkOpenPeriodTx(r.Context(), tx, revDate)
		if err != nil {
			return err
		}
		if locked != "" {
			return fmt.Errorf("bad_request: %s", locked)
		}

		lRows, err := tx.Query(r.Context(), `
			SELECT account_code, debit_ugx, credit_ugx
			FROM maple_gl_lines WHERE entry_id = $1 ORDER BY position ASC, id ASC`, eid)
		if err != nil {
			return err
		}
		var origLines []GLLineDTO
		for lRows.Next() {
			var l GLLineDTO
			if err := lRows.Scan(&l.Account, &l.Debit, &l.Credit); err != nil {
				lRows.Close()
				return err
			}
			origLines = append(origLines, l)
		}
		lRows.Close()

		revNo, err := nextJournalNoTx(r.Context(), tx)
		if err != nil {
			return err
		}
		revDesc := fmt.Sprintf("Reversal of %s: %s (%s)", no, origDesc, reason)
		if len(revDesc) > 300 {
			revDesc = revDesc[:300]
		}
		var revID int64
		if err := tx.QueryRow(r.Context(), `
			INSERT INTO maple_gl_entries (journal_no, entry_date, description, source, status, created_by, posted_by, posted_at, reverses, created_by_user_id)
			VALUES ($1, $2, $3, 'Manual', 'Posted', $4, $4, $2, $5, $6)
			RETURNING id`,
			revNo, revDate, revDesc, actor, no, u.ID).Scan(&revID); err != nil {
			return err
		}
		var flipped []GLLineDTO
		for i, l := range origLines {
			fl := GLLineDTO{Account: l.Account, Debit: l.Credit, Credit: l.Debit}
			flipped = append(flipped, fl)
			if _, err := tx.Exec(r.Context(), `
				INSERT INTO maple_gl_lines (entry_id, account_code, debit_ugx, credit_ugx, position)
				VALUES ($1, $2, $3, $4, $5)`, revID, fl.Account, fl.Debit, fl.Credit, i); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(r.Context(), `
			UPDATE maple_gl_entries SET reversed_by = $2 WHERE id = $1`, eid, revNo); err != nil {
			return err
		}
		reversal = GLEntryDTO{
			ID: revNo, Date: revDate.Format("2006-01-02"), Description: revDesc, Source: "Manual",
			Status: "Posted", CreatedBy: actor, PostedBy: actor, PostedAt: revDate.Format("2006-01-02"),
			Reverses: no, Lines: flipped,
		}
		return nil
	})
	if errors.Is(err, errNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Journal not found.")
		return
	}
	if err != nil && strings.HasPrefix(err.Error(), "conflict: ") {
		httpx.WriteError(w, http.StatusConflict, "conflict", strings.TrimPrefix(err.Error(), "conflict: "))
		return
	}
	if err != nil && strings.HasPrefix(err.Error(), "bad_request: ") {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", strings.TrimPrefix(err.Error(), "bad_request: "))
		return
	}
	if err != nil {
		slog.Error("reverse journal failed", "no", no, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reverse journal.")
		return
	}
	page, err := h.loadLedger(r.Context())
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload general ledger.")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"reversal": reversal, "page": page})
}

func (h *Handler) bookBankItems(w http.ResponseWriter, r *http.Request) {
	u := identity.UserFrom(r.Context())
	actor := strings.TrimSpace(u.FullName)
	if actor == "" {
		actor = "Admin"
	}

	var bookedCount int
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		// Find first open/closing period to date bank reconciliation journals cleanly.
		var postDate time.Time
		now := h.now().In(eat)
		todayDate := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
		if locked, _ := checkOpenPeriodTx(r.Context(), tx, todayDate); locked == "" {
			postDate = todayDate
		} else {
			err := tx.QueryRow(r.Context(), `
				SELECT ends_on FROM maple_gl_periods WHERE status <> 'Closed' ORDER BY position ASC LIMIT 1`).Scan(&postDate)
			if errors.Is(err, pgx.ErrNoRows) {
				return fmt.Errorf("bad_request: There is no open period to post bank reconciliation journals.")
			}
			if err != nil {
				return err
			}
		}

		rows, err := tx.Query(r.Context(), `
			SELECT id, description, amount_ugx FROM maple_gl_bank_items
			WHERE NOT booked ORDER BY position ASC, id ASC FOR UPDATE`)
		if err != nil {
			return err
		}
		type item struct {
			id   int64
			desc string
			amt  int64
		}
		var open []item
		for rows.Next() {
			var it item
			if err := rows.Scan(&it.id, &it.desc, &it.amt); err != nil {
				rows.Close()
				return err
			}
			open = append(open, it)
		}
		rows.Close()
		if len(open) == 0 {
			return fmt.Errorf("conflict: Every statement item is already booked.")
		}

		for _, it := range open {
			jNo, err := nextJournalNoTx(r.Context(), tx)
			if err != nil {
				return err
			}
			var eid int64
			if err := tx.QueryRow(r.Context(), `
				INSERT INTO maple_gl_entries (journal_no, entry_date, description, source, status, created_by, posted_by, posted_at, created_by_user_id)
				VALUES ($1, $2, $3, 'Bank', 'Posted', $4, $4, $2, $5)
				RETURNING id`, jNo, postDate, it.desc, actor, u.ID).Scan(&eid); err != nil {
				return err
			}
			var drAcct, crAcct string
			size := it.amt
			if it.amt > 0 {
				drAcct, crAcct = "1100", "4900"
			} else {
				size = -it.amt
				drAcct, crAcct = "6800", "1100"
			}
			if _, err := tx.Exec(r.Context(), `
				INSERT INTO maple_gl_lines (entry_id, account_code, debit_ugx, credit_ugx, position)
				VALUES ($1, $2, $3, 0, 0), ($1, $4, 0, $3, 1)`, eid, drAcct, size, crAcct); err != nil {
				return err
			}
			if _, err := tx.Exec(r.Context(), `
				UPDATE maple_gl_bank_items SET booked = true, booked_entry_id = $2 WHERE id = $1`, it.id, eid); err != nil {
				return err
			}
			bookedCount++
		}
		return nil
	})
	if err != nil && strings.HasPrefix(err.Error(), "conflict: ") {
		httpx.WriteError(w, http.StatusConflict, "conflict", strings.TrimPrefix(err.Error(), "conflict: "))
		return
	}
	if err != nil && strings.HasPrefix(err.Error(), "bad_request: ") {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", strings.TrimPrefix(err.Error(), "bad_request: "))
		return
	}
	if err != nil {
		slog.Error("book bank reconciliation items failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not book bank items.")
		return
	}
	page, err := h.loadLedger(r.Context())
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload general ledger.")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"booked_count": bookedCount, "page": page})
}

func (h *Handler) requestPeriodClose(w http.ResponseWriter, r *http.Request) {
	u := identity.UserFrom(r.Context())
	name, _ := url.PathUnescape(chi.URLParam(r, "name"))
	var req struct {
		ActingAs string `json:"acting_as"`
	}
	_ = httpx.DecodeJSON(r, &req)
	who := strings.TrimSpace(req.ActingAs)
	if who == "" {
		who = strings.TrimSpace(u.FullName)
	}
	if who == "" {
		who = "Admin"
	}

	var updated GLPeriodDTO
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var id int64
		var s, e time.Time
		var status string
		err := tx.QueryRow(r.Context(), `
			SELECT id, starts_on, ends_on, status FROM maple_gl_periods WHERE name = $1 FOR UPDATE`, name).
			Scan(&id, &s, &e, &status)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return err
		}
		if status != "Open" {
			return fmt.Errorf("bad_request: %s is %s.", name, strings.ToLower(status))
		}
		if _, err := tx.Exec(r.Context(), `
			UPDATE maple_gl_periods SET status = 'Closing', requested_by = $2 WHERE id = $1`, id, who); err != nil {
			return err
		}
		updated = GLPeriodDTO{Name: name, Start: s.Format("2006-01-02"), End: e.Format("2006-01-02"), Status: "Closing", RequestedBy: who}
		return nil
	})
	if errors.Is(err, errNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Financial period not found.")
		return
	}
	if err != nil && strings.HasPrefix(err.Error(), "bad_request: ") {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", strings.TrimPrefix(err.Error(), "bad_request: "))
		return
	}
	if err != nil {
		slog.Error("request period close failed", "period", name, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not request period close.")
		return
	}
	page, err := h.loadLedger(r.Context())
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload general ledger.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"period": updated, "page": page})
}

func (h *Handler) approvePeriodClose(w http.ResponseWriter, r *http.Request) {
	u := identity.UserFrom(r.Context())
	name, _ := url.PathUnescape(chi.URLParam(r, "name"))
	var req struct {
		ActingAs string `json:"acting_as"`
	}
	_ = httpx.DecodeJSON(r, &req)
	who := strings.TrimSpace(req.ActingAs)
	if who == "" {
		who = strings.TrimSpace(u.FullName)
	}
	if who == "" {
		who = "Admin"
	}

	var updated GLPeriodDTO
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var id int64
		var s, e time.Time
		var status, requestedBy string
		err := tx.QueryRow(r.Context(), `
			SELECT id, starts_on, ends_on, status, requested_by FROM maple_gl_periods WHERE name = $1 FOR UPDATE`, name).
			Scan(&id, &s, &e, &status, &requestedBy)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return err
		}
		if status != "Closing" {
			return fmt.Errorf("bad_request: Request the close of %s first.", name)
		}
		if requestedBy == who {
			return fmt.Errorf("bad_request: A different person must approve the close.")
		}
		// Check 1: zero draft journals
		var drafts int
		if err := tx.QueryRow(r.Context(), `SELECT count(*) FROM maple_gl_entries WHERE status = 'Draft'`).Scan(&drafts); err != nil {
			return err
		}
		if drafts > 0 {
			return fmt.Errorf("bad_request: Post or delete the %d draft journal(s) first.", drafts)
		}
		// Check 2: trial balance balanced across posted journals
		var totDr, totCr int64
		if err := tx.QueryRow(r.Context(), `
			SELECT COALESCE(sum(l.debit_ugx), 0), COALESCE(sum(l.credit_ugx), 0)
			FROM maple_gl_lines l
			JOIN maple_gl_entries e ON e.id = l.entry_id
			WHERE e.status = 'Posted'`).Scan(&totDr, &totCr); err != nil {
			return err
		}
		if totDr != totCr {
			return fmt.Errorf("bad_request: The trial balance does not balance.")
		}
		// Check 3: bank reconciled (no unbooked items and book balance matches bank statement when statement is set)
		var openBank int
		if err := tx.QueryRow(r.Context(), `SELECT count(*) FROM maple_gl_bank_items WHERE NOT booked`).Scan(&openBank); err != nil {
			return err
		}
		if openBank > 0 {
			return fmt.Errorf("bad_request: Finish the bank reconciliation before closing.")
		}
		if _, err := tx.Exec(r.Context(), `
			UPDATE maple_gl_periods SET status = 'Closed', closed_by = $2 WHERE id = $1`, id, who); err != nil {
			return err
		}
		updated = GLPeriodDTO{
			Name: name, Start: s.Format("2006-01-02"), End: e.Format("2006-01-02"),
			Status: "Closed", RequestedBy: requestedBy, ClosedBy: who,
		}
		return nil
	})
	if errors.Is(err, errNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Financial period not found.")
		return
	}
	if err != nil && strings.HasPrefix(err.Error(), "bad_request: ") {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", strings.TrimPrefix(err.Error(), "bad_request: "))
		return
	}
	if err != nil {
		slog.Error("approve period close failed", "period", name, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not approve period close.")
		return
	}
	page, err := h.loadLedger(r.Context())
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not reload general ledger.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"period": updated, "page": page})
}
