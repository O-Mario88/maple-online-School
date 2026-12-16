package finance

import (
	"context"
	"errors"
	"fmt"
	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Bursary is a scholarship or bursary a school runs: a share of tuition (or all fees) it waives, up to a budget.
type Bursary struct {
	ID           int64     `json:"id"`
	School       int64     `json:"school"`
	Name         string    `json:"name"`
	Percent      int       `json:"percent"`
	AppliesTo    string    `json:"applies_to"`
	BudgetMinor  int64     `json:"budget_minor"`
	Currency     string    `json:"currency"`
	AwardedMinor int64     `json:"awarded_minor"`
	Learners     int       `json:"learners"`
	CreatedAt    time.Time `json:"created_at"`
}

// Award is one bursary applied to one invoice.
type Award struct {
	ID          int64     `json:"id"`
	Bursary     int64     `json:"bursary"`
	Invoice     int64     `json:"invoice"`
	Student     int64     `json:"student"`
	AmountMinor int64     `json:"amount_minor"`
	Currency    string    `json:"currency"`
	CreatedAt   time.Time `json:"created_at"`
}

// NewBursary is a checked bursary to create.
type NewBursary struct {
	School      int64
	Name        string
	Percent     int
	AppliesTo   string
	BudgetMinor int64
	Currency    string
	By          int64
}

var (
	errAlreadyAwarded = errors.New("already awarded")
	errNothingToWaive = errors.New("nothing to waive")
	// errOverBudget carries what the bursary has left.
	errOverBudget = errors.New("over budget")
)

type overBudget struct{ left int64 }

func (o overBudget) Error() string   { return errOverBudget.Error() }
func (o overBudget) Is(t error) bool { return t == errOverBudget }

const maxBursaryName = 80

// CreateBursary adds a bursary.
func (s *PostgresStore) CreateBursary(ctx context.Context, b NewBursary) (int64, error) {
	bursary, err := s.q.CreateBursary(ctx, dbgen.CreateBursaryParams{
		SchoolID: b.School, Name: b.Name, Percent: int32(b.Percent), AppliesTo: b.AppliesTo,
		BudgetMinor: b.BudgetMinor, Currency: b.Currency, CreatedBy: person(b.By),
	})
	if err != nil {
		return 0, fmt.Errorf("create bursary: %w", err)
	}
	return bursary, nil
}

// Bursaries lists a school's bursaries with what each has awarded.
func (s *PostgresStore) Bursaries(ctx context.Context, school int64) ([]Bursary, error) {
	rows, err := s.q.SchoolBursaries(ctx, school)
	if err != nil {
		return nil, fmt.Errorf("list bursaries: %w", err)
	}
	out := make([]Bursary, 0, len(rows))
	for _, r := range rows {
		out = append(out, Bursary{
			ID: r.ID, School: r.SchoolID, Name: r.Name, Percent: int(r.Percent), AppliesTo: r.AppliesTo,
			BudgetMinor: r.BudgetMinor, Currency: r.Currency, AwardedMinor: r.AwardedMinor, Learners: int(r.Learners),
			CreatedAt: r.CreatedAt.Time,
		})
	}
	return out, nil
}

// AwardBursary waives the bursary's share of an invoice: its percent of the invoice's tuition (or
// of the whole invoice), never more than the invoice still owes or the bursary has left. It posts a
// bursary journal (expense against the learner's receivable) and tells the family.
func (s *PostgresStore) AwardBursary(ctx context.Context, bursaryID int64, inv Invoice, by int64) (Award, error) {
	var out Award
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		if err := q.LockSchoolLedger(ctx, inv.School); err != nil {
			return fmt.Errorf("lock ledger: %w", err)
		}
		b, err := q.LockBursary(ctx, bursaryID)
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && b.SchoolID != inv.School) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("lock bursary: %w", err)
		}
		done, err := q.BursaryAwardExists(ctx, dbgen.BursaryAwardExistsParams{BursaryID: b.ID, InvoiceID: inv.ID})
		if err != nil {
			return fmt.Errorf("check award: %w", err)
		}
		if done {
			return errAlreadyAwarded
		}
		amount, err := awardAmount(ctx, q, b, inv)
		if err != nil {
			return err
		}
		if left := b.BudgetMinor - b.AwardedMinor; amount > left {
			return overBudget{left: left}
		}
		out, err = postAward(ctx, q, b, inv, amount, by)
		return err
	})
	return out, err
}

// awardAmount is the bursary's share of the invoice, capped at what the invoice still owes.
func awardAmount(ctx context.Context, q *dbgen.Queries, b dbgen.LockBursaryRow, inv Invoice) (int64, error) {
	base := inv.TotalMinor
	if b.AppliesTo == "tuition" {
		tuition, err := q.InvoiceTuitionMinor(ctx, inv.ID)
		if err != nil {
			return 0, fmt.Errorf("invoice tuition: %w", err)
		}
		base = tuition
	}
	amount := min(base*int64(b.Percent)/wholePlan, inv.BalanceMinor)
	if amount <= 0 {
		return 0, errNothingToWaive
	}
	return amount, nil
}

func postAward(ctx context.Context, q *dbgen.Queries, b dbgen.LockBursaryRow, inv Invoice, amount, by int64) (Award, error) {
	accts, err := ledgerAccounts(ctx, q, inv.School)
	if err != nil {
		return Award{}, err
	}
	count, err := q.CountSchoolBursaryAwards(ctx, inv.School)
	if err != nil {
		return Award{}, fmt.Errorf("number award: %w", err)
	}
	ref := fmt.Sprintf("BUR-%06d", count+1)
	journal, err := q.CreateJournal(ctx, dbgen.CreateJournalParams{
		SchoolID: inv.School, Kind: "adjustment", Reference: ref, Memo: b.Name + " (" + inv.Number + ")", CreatedBy: person(by),
	})
	if err != nil {
		return Award{}, fmt.Errorf("open journal: %w", err)
	}
	if err := post(ctx, q, journal, accts[acctBursary], inv.Student, inv.Currency, amount, 0); err != nil {
		return Award{}, err
	}
	if err := post(ctx, q, journal, accts[acctReceivable], inv.Student, inv.Currency, 0, amount); err != nil {
		return Award{}, err
	}
	row, err := q.CreateBursaryAward(ctx, dbgen.CreateBursaryAwardParams{
		BursaryID: b.ID, InvoiceID: inv.ID, StudentID: inv.Student, AmountMinor: amount, JournalID: journal, AwardedBy: person(by),
	})
	if err != nil {
		return Award{}, fmt.Errorf("record award: %w", err)
	}
	reloaded, err := q.GetInvoice(ctx, inv.ID)
	if err != nil {
		return Award{}, fmt.Errorf("reload invoice: %w", err)
	}
	if err := settleStatus(ctx, q, reloaded); err != nil {
		return Award{}, err
	}
	note := inbox.Note{
		Kind: "bursary", Title: b.Name,
		Body: money(amount, inv.Currency) + " of " + inv.Number + " is covered by the " + b.Name + ". " +
			money(inv.BalanceMinor-amount, inv.Currency) + " is left to pay.",
		Link: "/fees",
	}
	if err := inbox.NotifyFamily(ctx, q, inv.Student, note); err != nil {
		return Award{}, err
	}
	return Award{ID: row.ID, Bursary: b.ID, Invoice: inv.ID, Student: inv.Student, AmountMinor: amount, Currency: inv.Currency, CreatedAt: row.CreatedAt.Time}, nil
}

// ---- HTTP ---------------------------------------------------------------------------------------

func (h *Handler) listBursaries(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	school, ok := h.schoolParam(w, r, v)
	if !ok {
		return
	}
	list, err := h.store.Bursaries(r.Context(), school)
	if err != nil {
		serverError(w, "list bursaries", err)
		return
	}
	writeAll(w, list, len(list))
}

func (h *Handler) createBursary(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	var in struct {
		School      int64  `json:"school"`
		Name        string `json:"name"`
		Percent     int    `json:"percent"`
		AppliesTo   string `json:"applies_to"`
		BudgetMinor int64  `json:"budget_minor"`
		Currency    string `json:"currency"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.School <= 0 {
		badRequest(w, "Send the school, a name, the percent, what it covers (tuition or all) and the budget.")
		return
	}
	if !v.can(in.School, finaccess.Create) {
		forbidden(w, "Only the school's finance staff run its bursaries.")
		return
	}
	name := strings.TrimSpace(in.Name)
	switch {
	case name == "" || len(name) > maxBursaryName:
		badRequest(w, "Give the bursary a name, for example Bright Futures Bursary.")
		return
	case in.Percent < 1 || in.Percent > wholePlan:
		badRequest(w, "A bursary covers from 1% to 100%.")
		return
	case in.AppliesTo != "tuition" && in.AppliesTo != "all":
		badRequest(w, "A bursary covers tuition or all fees.")
		return
	case !validAmount(in.BudgetMinor):
		badRequest(w, "Set the bursary's budget in whole shillings.")
		return
	}
	currency := strings.ToUpper(strings.TrimSpace(in.Currency))
	if currency == "" {
		currency = "UGX"
	}
	id, err := h.store.CreateBursary(r.Context(), NewBursary{School: in.School, Name: name, Percent: in.Percent, AppliesTo: in.AppliesTo, BudgetMinor: in.BudgetMinor, Currency: currency, By: v.UserID})
	if err != nil {
		serverError(w, "create bursary", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id})
}

func (h *Handler) awardBursary(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	var in struct {
		Invoice int64 `json:"invoice"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Invoice <= 0 {
		badRequest(w, "Send the invoice to apply the bursary to.")
		return
	}
	inv, ok := h.visibleInvoice(w, r, v, in.Invoice)
	if !ok {
		return
	}
	if !v.can(inv.School, finaccess.Create) {
		forbidden(w, "Only the school's finance staff award bursaries.")
		return
	}
	if inv.Status == "void" {
		badRequest(w, "That invoice was cancelled.")
		return
	}
	award, err := h.store.AwardBursary(r.Context(), pathID(r), inv, v.UserID)
	var short overBudget
	switch {
	case errors.Is(err, ErrNotFound):
		notFound(w)
	case errors.Is(err, errAlreadyAwarded):
		httpx.WriteError(w, http.StatusConflict, "already_awarded", "This bursary already covers that invoice.")
	case errors.Is(err, errNothingToWaive):
		badRequest(w, "That invoice has nothing left for this bursary to cover.")
	case errors.As(err, &short):
		badRequest(w, "The bursary has only "+money(short.left, inv.Currency)+" left in its budget.")
	case err != nil:
		serverError(w, "award bursary", err)
	default:
		httpx.WriteJSON(w, http.StatusCreated, award)
	}
}
