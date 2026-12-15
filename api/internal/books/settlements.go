package books

// Settlement Reconciliation (Maple Command › Finance › Settlements; phase 23g). A day's money waiting in a clearing
// account (1010 Mobile Money, 1020 card) for one bank is one settlement batch, built from the ledger entries behind
// it: their gross, the gateway fees, the refunds and the net the provider should deposit. Maple's admins match the
// bank deposit to a batch and explain any difference, following the approved page's rules: a shortfall is a
// provider deduction (5010 Payment Gateway Fees) and an excess waits in 2190 Unidentified Receipts for review.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

const (
	settlementsPath = "/api/v1/command/settlements/"
	// settlementSource marks the entries a batch posts, so a later sync never batches them again.
	settlementSource = "settlement_batch"
	maxBatchNote     = 300
	// batchesShown caps the batches the page lists, newest first.
	batchesShown = 500
)

// railOf names a clearing account the way the page does, for money posted before receipts named their provider.
var railOf = map[string]struct{ name string }{
	ledger.MobileMoneyClearing: {"Mobile Money"},
	ledger.CardClearing:        {"Card"},
}

// bankAccounts are the banks a provider deposits into, as the Upload Bank Statement form offers them.
var bankAccounts = []string{"Operating account (1000)", "Segregated wallet account (1005)"}

func (h *Handler) mountSettlements(r chi.Router) {
	r.Get(settlementsPath, h.settlements)
	r.Post(settlementsPath+"sync/", h.syncSettlements)
	r.Post(settlementsPath+"{ref}/match/", h.matchSettlement)
	r.Post(settlementsPath+"{ref}/resolve/", h.resolveSettlement)
	r.Post(settlementsPath+"{ref}/escalate/", h.escalateSettlement)
}

type settlementBatch struct {
	Reference    string     `json:"reference"`
	Provider     string     `json:"provider"`
	Account      string     `json:"account"`
	Day          string     `json:"day"`
	Transactions int        `json:"transactions"`
	Gross        int64      `json:"gross"`
	Fees         int64      `json:"fees"`
	Refunds      int64      `json:"refunds"`
	Expected     int64      `json:"expected"`
	Deposit      *int64     `json:"deposit"`
	MatchedAt    *time.Time `json:"matched_at"`
	Resolved     bool       `json:"resolved"`
	Note         string     `json:"note"`
	Escalated    bool       `json:"escalated"`
	// BankAccount is the bank the provider deposits into, as the page writes it: "1000 · Operating".
	BankAccount    string     `json:"bank_account"`
	CreatedAt      time.Time  `json:"created_at"`
	ResolvedAt     *time.Time `json:"resolved_at"`
	EscalatedAt    *time.Time `json:"escalated_at"`
	EscalationNote string     `json:"escalation_note"`

	clearing string
	wallet   bool
}

func (b settlementBatch) bank() string {
	if b.wallet {
		return ledger.SegregatedWallet
	}
	return ledger.OperatingBank
}

func (b settlementBatch) stream() ledger.Stream {
	if b.wallet {
		return ledger.WalletTreasury
	}
	return ledger.Settlement
}

const batchColumns = `reference, clearing, wallet, day, transactions, gross_ugx, fees_ugx, refunds_ugx, deposit_ugx,
	matched_at, resolved, note, provider, created_at, resolved_at, escalated_at, escalation_note`

// scanBatch reads batchColumns, then any columns a query adds after them into extra.
func scanBatch(row pgx.Row, extra ...any) (settlementBatch, error) {
	var b settlementBatch
	var day time.Time
	dest := []any{&b.Reference, &b.clearing, &b.wallet, &day, &b.Transactions, &b.Gross, &b.Fees, &b.Refunds, &b.Deposit,
		&b.MatchedAt, &b.Resolved, &b.Note, &b.Provider, &b.CreatedAt, &b.ResolvedAt, &b.EscalatedAt, &b.EscalationNote}
	err := row.Scan(append(dest, extra...)...)
	if err != nil {
		return b, err
	}
	b.Day = day.Format(time.DateOnly)
	if b.Provider == "" {
		b.Provider = railOf[b.clearing].name
	}
	b.Escalated = b.EscalatedAt != nil
	b.Account, b.BankAccount = "operating", ledger.OperatingBank+" · Operating"
	if b.wallet {
		b.Account, b.BankAccount = "wallet", ledger.SegregatedWallet+" · Wallet"
	}
	b.Expected = b.Gross - b.Fees - b.Refunds
	return b, nil
}

// settlementStep is one thing that happened to a batch, for the page's History tab.
type settlementStep struct {
	Kind      string    `json:"kind"`
	Reference string    `json:"reference"`
	Provider  string    `json:"provider"`
	At        time.Time `json:"at"`
	Amount    *int64    `json:"amount"`
	Note      string    `json:"note"`
}

// stepsOf is what happened to the batches, newest first: made from the ledger, matched to a deposit, escalated to
// the provider and resolved.
func stepsOf(batches []settlementBatch) []settlementStep {
	out := []settlementStep{}
	for _, b := range batches {
		out = append(out, settlementStep{Kind: "created", Reference: b.Reference, Provider: b.Provider, At: b.CreatedAt, Amount: &b.Expected})
		if b.MatchedAt != nil {
			out = append(out, settlementStep{Kind: "matched", Reference: b.Reference, Provider: b.Provider, At: *b.MatchedAt, Amount: b.Deposit})
		}
		if b.EscalatedAt != nil {
			out = append(out, settlementStep{Kind: "escalated", Reference: b.Reference, Provider: b.Provider, At: *b.EscalatedAt, Note: b.EscalationNote})
		}
		if b.ResolvedAt != nil {
			out = append(out, settlementStep{Kind: "resolved", Reference: b.Reference, Provider: b.Provider, At: *b.ResolvedAt, Note: b.Note})
		}
	}
	slices.SortStableFunc(out, func(x, y settlementStep) int { return y.At.Compare(x.At) })
	return out
}

// settlements lists a month's batches (?month=YYYY-MM; every month's when left out), newest first, with the months
// that have batches, the banks deposits reach and what happened to the batches.
func (h *Handler) settlements(w http.ResponseWriter, r *http.Request) {
	month := r.URL.Query().Get("month")
	var from, to *time.Time
	if month != "" {
		start, err := time.Parse("2006-01", month)
		if err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose a month such as 2026-12.")
			return
		}
		end := start.AddDate(0, 1, 0)
		from, to = &start, &end
	}
	rows, err := h.pool.Query(r.Context(), `SELECT `+batchColumns+` FROM maple_settlement_batches
		WHERE ($2::date IS NULL OR day >= $2) AND ($3::date IS NULL OR day < $3)
		ORDER BY day DESC, id DESC LIMIT $1`, batchesShown, from, to)
	if err != nil {
		fail(w, "settlements", err)
		return
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (settlementBatch, error) { return scanBatch(row) })
	if err != nil {
		fail(w, "settlements", err)
		return
	}
	months := []string{}
	mrows, err := h.pool.Query(r.Context(), `SELECT DISTINCT to_char(day, 'YYYY-MM') FROM maple_settlement_batches ORDER BY 1 DESC`)
	if err == nil {
		months, err = pgx.CollectRows(mrows, pgx.RowTo[string])
	}
	if err != nil {
		fail(w, "settlement months", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"batches": out, "bank_accounts": bankAccounts, "as_of": h.today().Format(time.DateOnly),
		"month": month, "months": months, "history": stepsOf(out)})
}

// inTreasury runs fn in a transaction serialised with every other treasury change, so two at once can't both take
// the same money out of clearing.
func (h *Handler) inTreasury(ctx context.Context, fn func(pgx.Tx) error) error {
	return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('maple-treasury', 0))`); err != nil {
			return fmt.Errorf("lock the treasury: %w", err)
		}
		return fn(tx)
	})
}

// batchKey groups a day's entries on one clearing account for one bank.
type batchKey struct {
	day      time.Time
	clearing string
	wallet   bool
	provider string
}

type batchTotals struct {
	entries              []int64
	gross, fees, refunds int64
}

// unbatched gathers the entries before today that moved money into or out of clearing and aren't in a batch yet.
func unbatched(ctx context.Context, tx pgx.Tx, today time.Time) (map[batchKey]*batchTotals, []batchKey, error) {
	rows, err := tx.Query(ctx, `SELECT e.id, e.entry_date, l.account_code, e.revenue_stream = $2, COALESCE(e.metadata->>'provider', ''),
			sum(l.debit_minor)::bigint, sum(l.credit_minor)::bigint,
			COALESCE((SELECT sum(f.debit_minor) FROM journal_lines f WHERE f.entry_id = e.id AND f.account_code = ANY($3)), 0)::bigint
		FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id
		WHERE l.account_code = ANY($4) AND e.entry_date < $1
		  AND COALESCE(e.source_type, '') NOT IN ('provider_settlement', $5)
		  AND NOT EXISTS (SELECT 1 FROM maple_settlement_batch_entries be WHERE be.entry_id = e.id)
		GROUP BY e.id, e.entry_date, l.account_code, e.revenue_stream, e.metadata->>'provider'
		ORDER BY e.entry_date, e.id`,
		today, string(ledger.WalletTreasury),
		[]string{ledger.GatewayFees, ledger.PrepaidGatewayFees, ledger.DeferredWalletFees},
		[]string{ledger.MobileMoneyClearing, ledger.CardClearing}, settlementSource)
	if err != nil {
		return nil, nil, fmt.Errorf("unbatched clearing: %w", err)
	}
	defer rows.Close()
	groups := map[batchKey]*batchTotals{}
	var order []batchKey
	for rows.Next() {
		var id, debit, credit, fee int64
		var k batchKey
		if err := rows.Scan(&id, &k.day, &k.clearing, &k.wallet, &k.provider, &debit, &credit, &fee); err != nil {
			return nil, nil, err
		}
		g, seen := groups[k]
		if !seen {
			g = &batchTotals{}
			groups[k] = g
			order = append(order, k)
		}
		g.entries = append(g.entries, id)
		g.gross += debit + fee
		g.fees += fee
		g.refunds += credit
	}
	return groups, order, rows.Err()
}

// syncSettlements makes a batch for each day before today and each clearing account and bank that has money not
// yet in one.
func (h *Handler) syncSettlements(w http.ResponseWriter, r *http.Request) {
	admin := identity.UserFrom(r.Context()).ID
	created := 0
	err := h.inTreasury(r.Context(), func(tx pgx.Tx) error {
		groups, order, err := unbatched(r.Context(), tx, h.today())
		if err != nil {
			return err
		}
		for _, k := range order {
			if err := newBatch(r.Context(), tx, k, groups[k], admin); err != nil {
				return err
			}
			created++
		}
		return nil
	})
	if err != nil {
		fail(w, "sync settlements", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]int{"created": created})
}

func newBatch(ctx context.Context, tx pgx.Tx, k batchKey, g *batchTotals, admin int64) error {
	provider := k.provider
	if provider == "" {
		provider = railOf[k.clearing].name
	}
	var id int64
	err := tx.QueryRow(ctx, `INSERT INTO maple_settlement_batches
		(reference, clearing, wallet, day, transactions, gross_ugx, fees_ugx, refunds_ugx, created_by, provider)
		VALUES ('ST-' || nextval('maple_settlement_batch_number'), $1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
		k.clearing, k.wallet, k.day, len(g.entries), g.gross, g.fees, g.refunds, admin, provider).Scan(&id)
	if err != nil {
		return fmt.Errorf("make the batch: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO maple_settlement_batch_entries (batch_id, entry_id) SELECT $1, unnest($2::bigint[])`, id, g.entries); err != nil {
		return fmt.Errorf("hold the batch's entries: %w", err)
	}
	return nil
}

// lockedBatch is the batch a request names, held for the rest of the transaction.
func lockedBatch(ctx context.Context, tx pgx.Tx, ref string) (settlementBatch, error) {
	b, err := scanBatch(tx.QueryRow(ctx, `SELECT `+batchColumns+` FROM maple_settlement_batches WHERE reference = $1 FOR UPDATE`, ref))
	if errors.Is(err, pgx.ErrNoRows) {
		return b, refused{http.StatusNotFound, "not_found", "That settlement batch doesn't exist."}
	}
	return b, err
}

// postBatch posts one of a batch's entries, once.
func postBatch(ctx context.Context, tx pgx.Tx, b settlementBatch, step, description string, admin int64, lines []ledger.Line) error {
	kept := make([]ledger.Line, 0, len(lines))
	for _, l := range lines {
		if l.Debit != 0 || l.Credit != 0 {
			kept = append(kept, l)
		}
	}
	_, err := ledger.Post(ctx, tx, ledger.Entry{
		Key: "settlement-batch:" + b.Reference + ":" + step, Stream: b.stream(), Date: time.Now(), Description: description,
		SourceType: settlementSource, SourceID: b.Reference, PostedBy: &admin, Lines: kept,
	})
	if errors.Is(err, ledger.ErrPeriodLocked) {
		return refused{http.StatusConflict, "period_locked", "This month's books are closed."}
	}
	return err
}

// takeFromClearing refuses to settle more than is waiting in the batch's clearing account for its bank.
func takeFromClearing(ctx context.Context, tx pgx.Tx, b settlementBatch, amount int64) error {
	waiting, err := ledger.InClearing(ctx, tx, b.clearing, b.wallet)
	if err != nil {
		return err
	}
	if amount > waiting {
		return refused{http.StatusBadRequest, "invalid", fmt.Sprintf("Only UGX %d is waiting to settle on that rail.", waiting)}
	}
	return nil
}

// matchSettlement records the bank deposit for a batch: what the batch expected leaves clearing for the bank, and
// anything above it waits in 2190 Unidentified Receipts.
func (h *Handler) matchSettlement(w http.ResponseWriter, r *http.Request) {
	var in struct {
		DepositUGX int64 `json:"deposit_ugx"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.DepositUGX <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter the amount that reached the bank.")
		return
	}
	admin := identity.UserFrom(r.Context()).ID
	err := h.inTreasury(r.Context(), func(tx pgx.Tx) error {
		b, err := lockedBatch(r.Context(), tx, chi.URLParam(r, "ref"))
		if err != nil {
			return err
		}
		if b.Deposit != nil {
			return refused{http.StatusConflict, "duplicate", b.Reference + " is already matched to a deposit."}
		}
		settled := min(in.DepositUGX, max(b.Expected, 0))
		if err := takeFromClearing(r.Context(), tx, b, settled); err != nil {
			return err
		}
		lines := []ledger.Line{
			{Account: b.bank(), Debit: in.DepositUGX},
			{Account: b.clearing, Credit: settled},
			{Account: ledger.UnidentifiedReceipts, Credit: in.DepositUGX - settled},
		}
		if err := postBatch(r.Context(), tx, b, "deposit", b.Provider+" settlement "+b.Reference, admin, lines); err != nil {
			return err
		}
		_, err = tx.Exec(r.Context(), `UPDATE maple_settlement_batches SET deposit_ugx = $2, matched_at = now() WHERE reference = $1`, b.Reference, in.DepositUGX)
		return err
	})
	if err != nil {
		fail(w, "match settlement", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"reference": chi.URLParam(r, "ref"), "deposit": in.DepositUGX})
}

// resolveSettlement explains a matched batch's difference: a shortfall is booked as the provider's deduction, and
// an excess stays in 2190 with the explanation on the batch.
func (h *Handler) resolveSettlement(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Note string `json:"note"`
	}
	_ = httpx.DecodeJSON(r, &in)
	note := strings.TrimSpace(in.Note)
	if note == "" || len(note) > maxBatchNote {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Explain the difference before resolving it.")
		return
	}
	admin := identity.UserFrom(r.Context()).ID
	err := h.inTreasury(r.Context(), func(tx pgx.Tx) error {
		b, err := lockedBatch(r.Context(), tx, chi.URLParam(r, "ref"))
		if err != nil {
			return err
		}
		switch {
		case b.Deposit == nil:
			return refused{http.StatusBadRequest, "invalid", "Match the bank deposit to " + b.Reference + " first."}
		case b.Resolved:
			return refused{http.StatusConflict, "duplicate", b.Reference + " is already resolved."}
		case *b.Deposit == b.Expected:
			return refused{http.StatusBadRequest, "invalid", b.Reference + " has no difference to resolve."}
		}
		if short := b.Expected - *b.Deposit; short > 0 {
			if err := takeFromClearing(r.Context(), tx, b, short); err != nil {
				return err
			}
			lines := []ledger.Line{{Account: ledger.GatewayFees, Debit: short}, {Account: b.clearing, Credit: short}}
			if err := postBatch(r.Context(), tx, b, "shortfall", "Provider deduction on "+b.Reference+": "+note, admin, lines); err != nil {
				return err
			}
		}
		_, err = tx.Exec(r.Context(), `UPDATE maple_settlement_batches SET resolved = true, resolved_at = now(), note = $2 WHERE reference = $1`, b.Reference, note)
		return err
	})
	if err != nil {
		fail(w, "resolve settlement", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"reference": chi.URLParam(r, "ref"), "resolved": true})
}

// escalateSettlement notes that the batch went to the provider's settlement support, with what was asked, once.
func (h *Handler) escalateSettlement(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Note string `json:"note"`
	}
	_ = httpx.DecodeJSON(r, &in)
	note := strings.TrimSpace(in.Note)
	if len(note) > maxBatchNote {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("Keep the note to %d characters.", maxBatchNote))
		return
	}
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		b, err := lockedBatch(r.Context(), tx, chi.URLParam(r, "ref"))
		if err != nil {
			return err
		}
		if b.Escalated {
			return refused{http.StatusConflict, "duplicate", b.Reference + " is already with " + b.Provider + "'s settlement support."}
		}
		_, err = tx.Exec(r.Context(), `UPDATE maple_settlement_batches SET escalated_at = now(), escalation_note = $2 WHERE reference = $1`, b.Reference, note)
		return err
	})
	if err != nil {
		fail(w, "escalate settlement", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"reference": chi.URLParam(r, "ref"), "escalated": true})
}
