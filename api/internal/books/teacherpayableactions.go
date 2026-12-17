package books

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// What Maple Command does on the register: record an earning (holding back the reserve), adjust earnings with a
// reason, pay a teacher out through their saved payout method, open and resolve disputes, clear holds, release
// reserves, and pay a batch. Each runs under the teacher's earnings lock, the same one their own withdrawals take.

const (
	maxPayableAmount   int64 = 10_000_000_000
	maxPayableReason         = 200
	commandEarning           = "Earning recorded in Maple Command"
	channelMobileMoney       = "Mobile Money"
	channelBank              = "Bank Transfer"
	bankPayoutPrefix         = "BNK-PO-"
	bankPayoutHexBytes       = 5
)

// payoutRail is the payment provider (by payment method) that sends a payout, by the teacher's saved method.
var payoutRail = map[string]string{"mtn": "mtn_momo", "airtel": "airtel_money"}

// JournalLine is one line of a journal entry the register posts.
type JournalLine struct {
	Account string `json:"account"`
	Debit   int64  `json:"debit"`
	Credit  int64  `json:"credit"`
}

type payableAnswer struct {
	Teacher PayableTeacher `json:"teacher"`
	Journal []JournalLine  `json:"journal"`
}

func posting(debit, credit string, amount int64) []JournalLine {
	return []JournalLine{{Account: debit, Debit: amount}, {Account: credit, Credit: amount}}
}

func teacherOf(r *http.Request) (int64, error) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		return 0, refused{http.StatusNotFound, "not_found", "That teacher isn't on the register."}
	}
	return id, nil
}

// entry records one line of the register's journal.
type entry struct {
	kind          string
	amount        int64
	earned        int64
	debit, credit string
	reason        string
}

func post(ctx context.Context, q *dbgen.Queries, teacher, me int64, e entry) error {
	return q.AddTeacherPayableEntry(ctx, dbgen.AddTeacherPayableEntryParams{TeacherID: teacher, Kind: e.kind, AmountUgx: e.amount, EarnedUgx: e.earned,
		DebitAccount: e.debit, CreditAccount: e.credit, Reason: e.reason, ByUser: pgtype.Int8{Int64: me, Valid: me != 0}})
}

// holdback sets what is held back from a teacher: their reserve, dispute (with its reason) and hold.
func holdback(ctx context.Context, q *dbgen.Queries, t PayableTeacher, reserve, dispute int64, reason, hold string) error {
	return q.SetTeacherPayableHoldback(ctx, dbgen.SetTeacherPayableHoldbackParams{TeacherID: t.ID, ReserveUgx: reserve, DisputeUgx: dispute,
		DisputeReason: reason, Hold: hold})
}

// onTeacher runs a change to one teacher under their earnings lock and answers where they now stand.
func (h *Handler) onTeacher(w http.ResponseWriter, r *http.Request, what string,
	change func(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, t PayableTeacher, me int64) ([]JournalLine, error)) {
	id, err := teacherOf(r)
	if err != nil {
		fail(w, what, err)
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var out payableAnswer
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		ctx := r.Context()
		if err := q.LockTeacherEarnings(ctx, id); err != nil {
			return err
		}
		list, err := register(ctx, q, id)
		if err != nil {
			return err
		}
		if len(list) == 0 {
			return refused{http.StatusNotFound, "not_found", "That teacher isn't on the register."}
		}
		if err := q.EnsureTeacherPayableAccount(ctx, id); err != nil {
			return err
		}
		if out.Journal, err = change(ctx, tx, q, list[0], me); err != nil {
			return err
		}
		after, err := register(ctx, q, id)
		if err != nil {
			return err
		}
		out.Teacher = after[0]
		return nil
	})
	if err != nil {
		fail(w, what, err)
		return
	}
	if out.Journal == nil {
		out.Journal = []JournalLine{}
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// amountIn reads a body with an amount and a reason.
type amountIn struct {
	AmountUGX   int64  `json:"amount_ugx"`
	Reason      string `json:"reason"`
	Description string `json:"description"`
}

func readAmount(w http.ResponseWriter, r *http.Request, in *amountIn) bool {
	if r.ContentLength == 0 {
		return true
	}
	if err := httpx.DecodeJSON(r, in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter the amount in shillings.")
		return false
	}
	in.Reason, in.Description = strings.TrimSpace(in.Reason), strings.TrimSpace(in.Description)
	return true
}

func (h *Handler) recordTeacherEarning(w http.ResponseWriter, r *http.Request) {
	var in amountIn
	if !readAmount(w, r, &in) {
		return
	}
	h.onTeacher(w, r, "record teacher earning", func(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, t PayableTeacher, me int64) ([]JournalLine, error) {
		if in.AmountUGX <= 0 || in.AmountUGX > maxPayableAmount {
			return nil, badRequest("Enter the earning amount.")
		}
		description := in.Description
		if description == "" || len(description) > maxPayableReason {
			description = commandEarning
		}
		// The ledger's 2120 credit adds the earning to the teacher's earnings page (migration 00149).
		if err := h.ledgerHandEarning(ctx, tx, t.ID, me, "teacher_earning", description, in.AmountUGX); err != nil {
			return nil, err
		}
		if err := post(ctx, q, t.ID, me, entry{kind: "earning", amount: in.AmountUGX, debit: accountEarnings, credit: accountPayables, reason: description}); err != nil {
			return nil, err
		}
		if reserve := reserveOf(in.AmountUGX); reserve > 0 {
			if err := holdback(ctx, q, t, t.ReserveUGX+reserve, t.DisputeUGX, "", t.Hold); err != nil {
				return nil, err
			}
			if err := post(ctx, q, t.ID, me, entry{kind: "reserve", amount: reserve, reason: "Rolling reserve on " + grouped(in.AmountUGX)}); err != nil {
				return nil, err
			}
		}
		return posting(accountEarnings, accountPayables, in.AmountUGX), nil
	})
}

func (h *Handler) adjustTeacherEarnings(w http.ResponseWriter, r *http.Request) {
	var in amountIn
	if !readAmount(w, r, &in) {
		return
	}
	h.onTeacher(w, r, "adjust teacher earnings", func(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, t PayableTeacher, me int64) ([]JournalLine, error) {
		size := in.AmountUGX
		if size < 0 {
			size = -size
		}
		switch {
		case in.Reason == "" || len(in.Reason) > maxPayableReason:
			return nil, badRequest("Give the reason for the adjustment; it goes on the journal entry.")
		case size == 0 || size > maxPayableAmount:
			return nil, badRequest("Enter the adjustment amount (negative to reduce earnings).")
		case in.AmountUGX < 0 && size > t.AwaitingUGX:
			return nil, badRequest("That would take the payable below zero after reserves and disputes.")
		}
		debit, credit := accountEarnings, accountPayables
		if in.AmountUGX < 0 {
			debit, credit = accountPayables, accountEarnings
		}
		e := entry{kind: "adjustment", amount: size, earned: in.AmountUGX, debit: debit, credit: credit, reason: in.Reason}
		if err := post(ctx, q, t.ID, me, e); err != nil {
			return nil, err
		}
		if err := h.ledgerHandEarning(ctx, tx, t.ID, me, "teacher_adjustment", in.Reason, in.AmountUGX); err != nil {
			return nil, err
		}
		return posting(debit, credit, size), nil
	})
}

// ledgerHandEarning posts an earning or adjustment Maple Command records by hand into Maple's ledger: what the
// teacher is owed in 2120 against 5120 (phase 23f), or the other way round when it takes earnings away.
func (h *Handler) ledgerHandEarning(ctx context.Context, tx pgx.Tx, teacher, me int64, source, description string, amount int64) error {
	ref, err := newTxnReference()
	if err != nil {
		return err
	}
	who := &ledger.Entity{Kind: ledger.EntityTeacher, ID: teacher}
	payable, cost := ledger.Line{Account: ledger.TeacherPayable, Credit: amount, Entity: who}, ledger.Line{Account: ledger.TeacherHandEarnings, Debit: amount}
	if amount < 0 {
		payable, cost = ledger.Line{Account: ledger.TeacherPayable, Debit: -amount, Entity: who}, ledger.Line{Account: ledger.TeacherHandEarnings, Credit: -amount}
	}
	// Who recorded it is kept in the register's journal (teacher_payable_entries.by_user) and here as metadata.
	_, err = ledger.Post(ctx, tx, ledger.Entry{Key: source + ":" + ref, Stream: ledger.B2CMarketplace, Date: h.today(), Description: description,
		SourceType: source, SourceID: strconv.FormatInt(teacher, 10), Metadata: map[string]any{"recorded_by": me}, Lines: []ledger.Line{cost, payable}})
	if err != nil {
		return fmt.Errorf("ledger %s: %w", source, err)
	}
	return nil
}

// newPayoutReference is the reference of a payout Maple sends by bank transfer, outside the payment providers.
func newPayoutReference() (string, error) {
	b := make([]byte, bankPayoutHexBytes)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("payout reference: %w", err)
	}
	return bankPayoutPrefix + strings.ToUpper(hex.EncodeToString(b)), nil
}

// sendPayout pays amount to a teacher through their saved payout method and records it against batch (0 for none).
// The teacher is sent it less any withholding tax, and Maple's ledger takes it out of 2120.
func (h *Handler) sendPayout(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, t PayableTeacher, amount, batch, me int64) error {
	if err := ledger.AuthorizeDisbursement(ctx, tx, t.ID, h.now()); err != nil {
		return disbursementRefused(t.Name, err)
	}
	payout, err := newTeacherPayout(ctx, tx, "", t.ID, amount, payoutRail[t.provider], h.now())
	if err != nil {
		return err
	}
	var ref string
	switch t.provider {
	case "":
		return refused{http.StatusConflict, "no_method", fmt.Sprintf("%s has no payout method on file.", t.Name)}
	case "bank":
		r, err := newPayoutReference()
		if err != nil {
			return err
		}
		ref = r
	default:
		payer, ok := h.providers[payoutRail[t.provider]].(finance.Payer)
		if !ok {
			return refused{http.StatusServiceUnavailable, "no_provider", fmt.Sprintf("%s payouts aren't connected yet.", t.Method)}
		}
		r, err := payer.Payout(ctx, t.destination, payout.net*accessMinorPerUGX, ugx)
		if err != nil {
			return refused{http.StatusBadGateway, "provider_failed", "The payment provider didn't take the payout. Try again shortly."}
		}
		ref = r
	}
	if _, err := q.AddCommandTeacherPayout(ctx, dbgen.AddCommandTeacherPayoutParams{TeacherID: t.ID, Provider: t.provider, Destination: t.destination,
		AmountMinor: amount, Reference: ref, BatchID: pgtype.Int8{Int64: batch, Valid: batch != 0}, PaidBy: pgtype.Int8{Int64: me, Valid: me != 0}}); err != nil {
		return err
	}
	if err := q.InsertTeacherPayoutWalletEntry(ctx, dbgen.InsertTeacherPayoutWalletEntryParams{UserID: t.ID, AmountMinor: -amount, Currency: ugx, Reference: ref}); err != nil {
		return err
	}
	payout.key = "payout:" + ref
	if err := payout.post(ctx, tx); err != nil {
		return err
	}
	if err := post(ctx, q, t.ID, me, entry{kind: "payout", amount: amount, debit: accountPayables, credit: accountBank, reason: ref}); err != nil {
		return err
	}
	return notePayout(ctx, tx, t, amount, ref)
}

// notePayout tells the teacher their payout was sent, unless they switched payout alerts off on their Earnings page.
func notePayout(ctx context.Context, tx pgx.Tx, t PayableTeacher, amount int64, ref string) error {
	_, err := tx.Exec(ctx, `INSERT INTO inbox_notifications (user_id, kind, title, body, link)
		SELECT $1, 'teacher_payout', 'Payout sent', $2, '/teach/earnings'
		WHERE coalesce((SELECT s.payout_alerts FROM teacher_earnings_settings s WHERE s.teacher_id = $1), true)`,
		t.ID, fmt.Sprintf("Maple sent UGX %s to your %s (%s).", grouped(amount), t.Method, ref))
	if err != nil {
		return fmt.Errorf("payout note: %w", err)
	}
	return nil
}

// payable refuses a payout to a teacher who can't withdraw.
func payable(t PayableTeacher) error {
	switch t.Status {
	case statusOnHold:
		return refused{http.StatusConflict, "on_hold", fmt.Sprintf("%s is on hold: %s.", t.Name, t.Hold)}
	case statusDispute:
		return refused{http.StatusConflict, "in_dispute", fmt.Sprintf("%s has a dispute open; resolve it before paying out.", t.Name)}
	}
	return nil
}

func (h *Handler) payTeacher(w http.ResponseWriter, r *http.Request) {
	var in amountIn
	if !readAmount(w, r, &in) {
		return
	}
	h.onTeacher(w, r, "pay teacher", func(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, t PayableTeacher, me int64) ([]JournalLine, error) {
		if err := payable(t); err != nil {
			return nil, err
		}
		amount := in.AmountUGX
		if amount == 0 {
			amount = t.WithdrawableUGX
		}
		if amount <= 0 || amount > t.WithdrawableUGX {
			return nil, badRequest(fmt.Sprintf("%s can withdraw up to %s.", t.Name, grouped(t.WithdrawableUGX)))
		}
		if err := h.sendPayout(ctx, tx, q, t, amount, 0, me); err != nil {
			return nil, err
		}
		return posting(accountPayables, accountBank, amount), nil
	})
}

func (h *Handler) openTeacherDispute(w http.ResponseWriter, r *http.Request) {
	var in amountIn
	if !readAmount(w, r, &in) {
		return
	}
	h.onTeacher(w, r, "open teacher dispute", func(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, t PayableTeacher, me int64) ([]JournalLine, error) {
		if in.AmountUGX <= 0 || in.AmountUGX > t.AwaitingUGX {
			return nil, badRequest(fmt.Sprintf("A dispute can hold up to the %s awaiting release.", grouped(t.AwaitingUGX)))
		}
		if len(in.Reason) > maxPayableReason {
			return nil, badRequest("Keep the dispute's reason shorter.")
		}
		if err := holdback(ctx, q, t, t.ReserveUGX, t.DisputeUGX+in.AmountUGX, in.Reason, t.Hold); err != nil {
			return nil, err
		}
		return nil, post(ctx, q, t.ID, me, entry{kind: "dispute", amount: in.AmountUGX, reason: in.Reason})
	})
}

func (h *Handler) resolveTeacherDispute(w http.ResponseWriter, r *http.Request) {
	var in struct {
		TeacherWins bool `json:"teacher_wins"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say whether the teacher is right.")
		return
	}
	h.onTeacher(w, r, "resolve teacher dispute", func(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, t PayableTeacher, me int64) ([]JournalLine, error) {
		if t.DisputeUGX == 0 {
			return nil, conflict("no_dispute", fmt.Sprintf("No dispute is open for %s.", t.Name))
		}
		if err := holdback(ctx, q, t, t.ReserveUGX, 0, "", t.Hold); err != nil {
			return nil, err
		}
		if in.TeacherWins {
			return nil, post(ctx, q, t.ID, me, entry{kind: "dispute_upheld", amount: t.DisputeUGX, reason: "Decided for the teacher"})
		}
		e := entry{kind: "dispute_reversed", amount: t.DisputeUGX, earned: -t.DisputeUGX, debit: accountPayables, credit: accountEarnings, reason: "Earnings reversed"}
		if err := post(ctx, q, t.ID, me, e); err != nil {
			return nil, err
		}
		return posting(accountPayables, accountEarnings, t.DisputeUGX), nil
	})
}

func (h *Handler) clearTeacherHold(w http.ResponseWriter, r *http.Request) {
	h.onTeacher(w, r, "clear teacher hold", func(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, t PayableTeacher, me int64) ([]JournalLine, error) {
		if t.Hold == "" {
			return nil, conflict("no_hold", fmt.Sprintf("%s isn't on hold.", t.Name))
		}
		if err := holdback(ctx, q, t, t.ReserveUGX, t.DisputeUGX, "", ""); err != nil {
			return nil, err
		}
		return nil, post(ctx, q, t.ID, me, entry{kind: "hold_cleared", reason: t.Hold})
	})
}

func (h *Handler) releaseTeacherReserve(w http.ResponseWriter, r *http.Request) {
	var in amountIn
	if !readAmount(w, r, &in) {
		return
	}
	h.onTeacher(w, r, "release teacher reserve", func(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, t PayableTeacher, me int64) ([]JournalLine, error) {
		if t.ReserveUGX == 0 {
			return nil, conflict("no_reserve", fmt.Sprintf("No reserve is held for %s.", t.Name))
		}
		amount := min(in.AmountUGX, t.ReserveUGX)
		if amount <= 0 {
			amount = t.ReserveUGX
		}
		if err := holdback(ctx, q, t, t.ReserveUGX-amount, t.DisputeUGX, "", t.Hold); err != nil {
			return nil, err
		}
		return nil, post(ctx, q, t.ID, me, entry{kind: "reserve_release", amount: amount, reason: "Reserve released"})
	})
}

// batchIn asks for a batch payout: of the teachers listed (everyone on the register when none are), by one channel.
type batchIn struct {
	Teachers       []int64 `json:"teachers"`
	Channel        string  `json:"channel"`
	SecondApprover string  `json:"second_approver"`
	Batch          string  `json:"batch"`
}

type batchAnswer struct {
	Batch        string `json:"batch"`
	Channel      string `json:"channel"`
	PaidTeachers int    `json:"paid_teachers"`
	PaidUGX      int64  `json:"paid_ugx"`
	Skipped      int    `json:"skipped"`
	// Awaiting is a batch above the limit waiting for its second approver; nothing is paid until they confirm it.
	Awaiting *AwaitingBatch `json:"awaiting,omitempty"`
}

// channelOf reads the channel the page names ("Mobile Money (MTN / Airtel)" or "Bank Transfer").
func channelOf(s string) string {
	switch {
	case strings.HasPrefix(s, channelMobileMoney):
		return channelMobileMoney
	case strings.HasPrefix(s, channelBank):
		return channelBank
	}
	return ""
}

// secondApprover checks the second approver a batch above the limit needs is another of Maple's admins.
func secondApprover(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, total int64, name string, me int64) (int64, error) {
	if total <= DualApprovalPayout {
		return 0, nil
	}
	name = strings.TrimSpace(name)
	if name == "" {
		return 0, badRequest("Choose the second approver for this batch.")
	}
	others, err := q.MapleOtherAdmins(ctx, me)
	if err != nil {
		return 0, err
	}
	if !slices.Contains(others, name) {
		return 0, badRequest("The second approver must be another of Maple's admins.")
	}
	// The approver's account, found by the name the page lists (MapleOtherAdmins), so the database can hold the
	// batch's two people apart (phase 27f).
	var id int64
	err = tx.QueryRow(ctx, `SELECT u.id FROM accounts_user u LEFT JOIN maple_officer_titles t ON t.user_id = u.id
		WHERE u.role = 'admin' AND u.is_active AND u.id <> $1
		  AND COALESCE(NULLIF(u.full_name, ''), u.email) || COALESCE(' (' || t.title || ')', '') = $2
		ORDER BY t.title IS NULL, u.id LIMIT 1`, me, name).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("the second approver's account: %w", err)
	}
	return id, nil
}

func (h *Handler) payTeacherBatch(w http.ResponseWriter, r *http.Request) {
	var in batchIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose who to pay and how.")
		return
	}
	channel := channelOf(in.Channel)
	if channel == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose how to pay: Mobile Money or Bank Transfer.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	out := batchAnswer{Batch: strings.TrimSpace(in.Batch), Channel: channel}
	status := http.StatusOK
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		ctx := r.Context()
		batch, err := openBatch(ctx, q, out.Batch)
		if err != nil {
			return err
		}
		payees, total, skipped, err := batchPayees(ctx, q, in.Teachers, channel)
		if err != nil {
			return err
		}
		out.Skipped = skipped
		approver, err := secondApprover(ctx, tx, q, total, in.SecondApprover, me)
		if err != nil {
			return err
		}
		if approver == 0 {
			return h.payBatchNow(ctx, tx, q, payees, batch.ID, me, 0, "", &out)
		}
		// Above the limit nothing is paid until the named second approver confirms the batch (phase 27f).
		status = http.StatusAccepted
		out.Awaiting, err = awaitSecondApprover(ctx, tx, batch.ID, in.Teachers, channel, total, me, strings.TrimSpace(in.SecondApprover), approver)
		return err
	})
	if err != nil {
		fail(w, "pay teacher batch", err)
		return
	}
	httpx.WriteJSON(w, status, out)
}

// openBatch is the scheduled batch named (none when ref is empty), refused when it isn't waiting to be paid.
func openBatch(ctx context.Context, q *dbgen.Queries, ref string) (dbgen.OpenTeacherPayoutBatchRow, error) {
	if ref == "" {
		return dbgen.OpenTeacherPayoutBatchRow{}, nil
	}
	b, err := q.OpenTeacherPayoutBatch(ctx, ref)
	if err != nil {
		return b, refused{http.StatusConflict, "not_open", fmt.Sprintf("Batch %s isn't waiting to be paid.", ref)}
	}
	return b, nil
}

// batchPayees locks the teachers a batch covers and keeps those who can withdraw and are paid by the channel, with
// what they are owed in all and how many others the batch skips.
func batchPayees(ctx context.Context, q *dbgen.Queries, ids []int64, channel string) ([]PayableTeacher, int64, int, error) {
	targets, err := batchTargets(ctx, q, ids)
	if err != nil {
		return nil, 0, 0, err
	}
	var payees []PayableTeacher
	var total int64
	for _, t := range targets {
		if t.WithdrawableUGX > 0 && t.Method == channel {
			payees = append(payees, t)
			total += t.WithdrawableUGX
		}
	}
	if len(payees) == 0 {
		return nil, 0, 0, conflict("nobody_payable", fmt.Sprintf("Nobody in this selection can be paid by %s: they are on hold, in dispute, below the minimum "+
			"payout or paid another way.", channel))
	}
	return payees, total, len(targets) - len(payees), nil
}

// payBatchNow pays each payee what they can withdraw, as payer, and marks the scheduled batch (if any) paid with
// its second approver (0 for a batch within the limit).
func (h *Handler) payBatchNow(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, payees []PayableTeacher, batch, payer, approver int64, approverName string, out *batchAnswer) error {
	for _, t := range payees {
		err := h.sendPayout(ctx, tx, q, t, t.WithdrawableUGX, batch, payer)
		var no refused
		if errors.As(err, &no) && no.code == codeTaxProfile {
			// A teacher whose tax profile isn't verified waits for the next batch.
			out.Skipped++
			continue
		}
		if err != nil {
			return err
		}
		out.PaidTeachers++
		out.PaidUGX += t.WithdrawableUGX
	}
	if out.PaidTeachers == 0 {
		return conflict("nobody_payable", "Nobody in this selection has a verified tax profile yet, so nobody was paid.")
	}
	if batch == 0 {
		return nil
	}
	if err := q.PayTeacherPayoutBatch(ctx, dbgen.PayTeacherPayoutBatchParams{ID: batch, PaidTeachers: int32(out.PaidTeachers), PaidUgx: out.PaidUGX,
		Channel: out.Channel, ApprovedBy: pgtype.Int8{Int64: payer, Valid: true}, SecondApprover: approverName}); err != nil {
		return err
	}
	if approver == 0 {
		return nil
	}
	_, err := tx.Exec(ctx, `UPDATE teacher_payout_batches SET second_approver_id = $2 WHERE id = $1`, batch, approver)
	return err
}

// batchTargets locks and reads the teachers a batch covers: those listed, or everyone on the register. The locks
// are taken in order of account so two batches can't wait on each other.
func batchTargets(ctx context.Context, q *dbgen.Queries, ids []int64) ([]PayableTeacher, error) {
	all, err := register(ctx, q, 0)
	if err != nil {
		return nil, err
	}
	if len(ids) == 0 {
		for _, t := range all {
			ids = append(ids, t.ID)
		}
	}
	ids = slices.Clone(ids)
	slices.Sort(ids)
	ids = slices.Compact(ids)
	for _, id := range ids {
		if err := q.LockTeacherEarnings(ctx, id); err != nil {
			return nil, err
		}
	}
	// Read again under the locks: a payout may have landed between the first read and the locks.
	if all, err = register(ctx, q, 0); err != nil {
		return nil, err
	}
	out := make([]PayableTeacher, 0, len(ids))
	for _, t := range all {
		if _, found := slices.BinarySearch(ids, t.ID); found {
			out = append(out, t)
		}
	}
	return out, nil
}

const codeTaxProfile = "tax_profile"

// disbursementRefused explains why the disbursement gate refused a payout to the teacher named.
func disbursementRefused(name string, err error) error {
	switch {
	case errors.Is(err, ledger.ErrPayoutsFrozen):
		return refused{http.StatusConflict, "payouts_frozen", "Payouts are frozen until the daily controls pass and the audit's blockers are resolved."}
	case errors.Is(err, ledger.ErrNoTaxProfile):
		return refused{http.StatusConflict, codeTaxProfile, fmt.Sprintf("%s hasn't given their tax details yet.", name)}
	case errors.Is(err, ledger.ErrTaxProfileUnverified):
		return refused{http.StatusConflict, codeTaxProfile, fmt.Sprintf("%s's tax profile is waiting to be verified.", name)}
	case errors.Is(err, ledger.ErrExemptionExpired):
		return refused{http.StatusConflict, codeTaxProfile, fmt.Sprintf("%s's URA exemption has expired.", name)}
	}
	return err
}
