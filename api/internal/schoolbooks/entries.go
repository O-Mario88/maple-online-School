package schoolbooks

import (
	"context"
	"errors"
	"fmt"
	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	// currency is the school's book currency; Maple's schools keep their books in shillings.
	currency       = "UGX"
	maxLines       = 50
	maxNotes       = 1000
	maxLineMinor   = 1_000_000_000_000_000
	entryPrefix    = "JE-"
	dateLayout     = "2006-01-02"
	journalKindAdj = "adjustment"
)

type lineIn struct {
	Account     string `json:"account"`
	DebitMinor  int64  `json:"debit_minor"`
	CreditMinor int64  `json:"credit_minor"`
}

type entryIn struct {
	Date        string   `json:"date"`
	Description string   `json:"description"`
	Notes       string   `json:"notes"`
	Recurring   bool     `json:"recurring"`
	Lines       []lineIn `json:"lines"`
}

type lineOut struct {
	Account     string `json:"account"`
	DebitMinor  int64  `json:"debit_minor"`
	CreditMinor int64  `json:"credit_minor"`
}

type entryOut struct {
	ID          int64           `json:"id"`
	Number      string          `json:"number"`
	Date        string          `json:"date"`
	Description string          `json:"description"`
	Notes       string          `json:"notes"`
	Status      string          `json:"status"`
	Recurring   bool            `json:"recurring"`
	Reverses    *string         `json:"reverses"`
	ReversedBy  *string         `json:"reversed_by"`
	CreatedBy   string          `json:"created_by"`
	CreatedAt   time.Time       `json:"created_at"`
	PostedBy    string          `json:"posted_by"`
	PostedAt    *time.Time      `json:"posted_at"`
	Lines       []lineOut       `json:"lines"`
	Attachments []attachmentOut `json:"attachments"`
	Approval    approvalOut     `json:"approval"`
}

func number(n int32) string { return entryPrefix + strconv.Itoa(int(n)) }

func optionalNumber(n int32) *string {
	if n == 0 {
		return nil
	}
	s := number(n)
	return &s
}

// entries lists a term's journal entries, newest first, with the counts the page's tabs show: the term's records plus
// what the school brought forward from before Maple kept its books, and last term's counts for the change. The term
// is the one asked for, or the one under way; a school with no terms sees every entry.
func (h *Handler) entries(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	ctx := r.Context()
	term, found, err := h.term(r, school)
	if err != nil {
		serverError(w, "term", err)
		return
	}
	if !found {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "The school has no such term.")
		return
	}
	list, err := h.loadEntries(ctx, school)
	if err != nil {
		serverError(w, "entries", err)
		return
	}
	shown := inTerm(list, term)
	counts, err := h.termCounts(ctx, school, term, shown)
	if err != nil {
		serverError(w, "counts", err)
		return
	}
	next, err := h.q.NextEntryNumber(ctx, school)
	if err != nil {
		serverError(w, "next number", err)
		return
	}
	out := map[string]any{"results": shown, "counts": counts, "term": nil, "previous": nil, "next": number(next)}
	if term == nil {
		httpx.WriteJSON(w, http.StatusOK, out)
		return
	}
	out["term"] = term.ID
	before, err := h.q.BooksTermBefore(ctx, dbgen.BooksTermBeforeParams{SchoolID: school, Before: term.StartDate})
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		serverError(w, "last term", err)
		return
	}
	if err == nil {
		prev := dbgen.BooksTermRow(before)
		if out["previous"], err = h.termCounts(ctx, school, &prev, inTerm(list, &prev)); err != nil {
			serverError(w, "last term's counts", err)
			return
		}
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// term finds the term asked for (?term=), or the one the books open on. A nil term means the school has none.
func (h *Handler) term(r *http.Request, school int64) (*dbgen.BooksTermRow, bool, error) {
	ctx := r.Context()
	if asked := r.URL.Query().Get("term"); asked != "" {
		id, err := strconv.ParseInt(asked, 10, 64)
		if err != nil {
			return nil, false, nil
		}
		t, err := h.q.BooksTerm(ctx, dbgen.BooksTermParams{SchoolID: school, ID: id})
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, false, nil
		}
		if err != nil {
			return nil, false, fmt.Errorf("term: %w", err)
		}
		return &t, true, nil
	}
	t, err := h.q.BooksOpenTerm(ctx, school)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, true, nil
	}
	if err != nil {
		return nil, false, fmt.Errorf("open term: %w", err)
	}
	open := dbgen.BooksTermRow(t)
	return &open, true, nil
}

func inTerm(list []entryOut, term *dbgen.BooksTermRow) []entryOut {
	if term == nil {
		return list
	}
	from, to := term.StartDate.Time.Format(dateLayout), term.EndDate.Time.Format(dateLayout)
	out := make([]entryOut, 0, len(list))
	for _, e := range list {
		if e.Date >= from && e.Date <= to {
			out = append(out, e)
		}
	}
	return out
}

// termCounts counts the tabs: all, draft, posted, reversing (entries that reverse another) and recurring.
func (h *Handler) termCounts(ctx context.Context, school int64, term *dbgen.BooksTermRow, list []entryOut) (map[string]int64, error) {
	counts := map[string]int64{"all": int64(len(list)), "draft": 0, "posted": 0, "recurring": 0, "reversing": 0}
	for _, e := range list {
		// Draft, posted and reversing are the page's three statuses: an entry that reverses another counts there.
		if e.Reverses != nil {
			counts["reversing"]++
		} else {
			counts[e.Status]++
		}
		if e.Recurring {
			counts["recurring"]++
		}
	}
	if term == nil {
		return counts, nil
	}
	carried, err := h.q.JournalsBroughtForward(ctx, dbgen.JournalsBroughtForwardParams{SchoolID: school, TermID: term.ID})
	if err != nil {
		return nil, fmt.Errorf("brought forward: %w", err)
	}
	for _, c := range carried {
		if _, known := counts[c.Measure]; known {
			counts[c.Measure] += c.Amount
		}
	}
	return counts, nil
}

func (h *Handler) loadEntries(ctx context.Context, school int64) ([]entryOut, error) {
	rows, err := h.q.ManualEntries(ctx, school)
	if err != nil {
		return nil, fmt.Errorf("entries: %w", err)
	}
	lines, err := h.q.SchoolManualLines(ctx, school)
	if err != nil {
		return nil, fmt.Errorf("entry lines: %w", err)
	}
	files, err := h.entryAttachments(ctx, school)
	if err != nil {
		return nil, err
	}
	limit, set, err := threshold(ctx, h.q, school)
	if err != nil {
		return nil, err
	}
	byEntry := map[int64][]lineOut{}
	debits := map[int64]int64{}
	for _, l := range lines {
		byEntry[l.EntryID] = append(byEntry[l.EntryID], lineOut{Account: l.Code, DebitMinor: l.DebitMinor, CreditMinor: l.CreditMinor})
		debits[l.EntryID] += l.DebitMinor
	}
	out := make([]entryOut, 0, len(rows))
	for _, e := range rows {
		item := entryOut{
			ID: e.ID, Number: number(e.Number), Date: e.EntryDate.Time.Format(dateLayout), Description: e.Description,
			Notes: e.Notes, Status: e.Status, Recurring: e.Recurring, Reverses: optionalNumber(e.Reverses),
			ReversedBy: optionalNumber(e.ReversedBy), CreatedBy: e.CreatedBy, CreatedAt: e.CreatedAt.Time,
			PostedBy: e.PostedBy, Lines: byEntry[e.ID], Attachments: files[e.ID],
			Approval: approvalOut{
				Needed:     e.Status == "draft" && above(debits[e.ID], limit, set),
				ApprovedBy: e.ApprovedBy, RejectedBy: e.RejectedBy, Rejection: e.Rejection,
			},
		}
		if e.ApprovedAt.Valid {
			at := e.ApprovedAt.Time
			item.Approval.ApprovedAt = &at
		}
		if item.Attachments == nil {
			item.Attachments = []attachmentOut{}
		}
		if item.Lines == nil {
			item.Lines = []lineOut{}
		}
		if e.PostedAt.Valid {
			at := e.PostedAt.Time
			item.PostedAt = &at
		}
		out = append(out, item)
	}
	return out, nil
}

func (h *Handler) entryByID(ctx context.Context, school, id int64) (entryOut, error) {
	list, err := h.loadEntries(ctx, school)
	if err != nil {
		return entryOut{}, err
	}
	for _, e := range list {
		if e.ID == id {
			return e, nil
		}
	}
	return entryOut{}, pgx.ErrNoRows
}

// checkEntry validates what a draft may hold. A draft need not balance; posting checks that.
func checkEntry(in *entryIn) (pgtype.Date, string) {
	in.Description, in.Notes = strings.TrimSpace(in.Description), strings.TrimSpace(in.Notes)
	day, err := time.Parse(dateLayout, in.Date)
	switch {
	case err != nil:
		return pgtype.Date{}, "Give the entry's date as YYYY-MM-DD."
	case in.Description == "" || len(in.Description) > maxName:
		return pgtype.Date{}, "Describe the entry in up to 120 characters."
	case len(in.Notes) > maxNotes:
		return pgtype.Date{}, "Keep the notes to 1,000 characters."
	case len(in.Lines) < 2 || len(in.Lines) > maxLines:
		return pgtype.Date{}, "An entry has between 2 and 50 lines."
	}
	for _, l := range in.Lines {
		if l.DebitMinor < 0 || l.CreditMinor < 0 || l.DebitMinor > maxLineMinor || l.CreditMinor > maxLineMinor || (l.DebitMinor == 0) == (l.CreditMinor == 0) {
			return pgtype.Date{}, "Each line is a debit or a credit of more than zero, not both."
		}
	}
	return pgtype.Date{Time: day, Valid: true}, ""
}

// writeLines replaces a draft's lines; every account must be one of the school's active accounts.
func writeLines(ctx context.Context, q *dbgen.Queries, school, entry int64, lines []lineIn) (string, error) {
	if err := q.ClearManualLines(ctx, entry); err != nil {
		return "", fmt.Errorf("clear lines: %w", err)
	}
	for _, l := range lines {
		a, err := q.AccountByCode(ctx, dbgen.AccountByCodeParams{SchoolID: school, Code: strings.TrimSpace(l.Account)})
		if errors.Is(err, pgx.ErrNoRows) {
			return "The school has no account " + l.Account + ".", nil
		}
		if err != nil {
			return "", fmt.Errorf("account: %w", err)
		}
		if a.Status != "active" {
			return l.Account + " is inactive and takes no new entries.", nil
		}
		if err := q.AddManualLine(ctx, dbgen.AddManualLineParams{EntryID: entry, AccountID: a.ID, DebitMinor: l.DebitMinor, CreditMinor: l.CreditMinor}); err != nil {
			return "", fmt.Errorf("add line: %w", err)
		}
	}
	return "", nil
}

// inTx runs fn in a transaction. fn answers a refusal for the person, which rolls the transaction back.
func (h *Handler) inTx(ctx context.Context, fn func(q *dbgen.Queries) (string, int, error)) (string, int, error) {
	var refusal string
	var status int
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var err error
		refusal, status, err = fn(dbgen.New(tx))
		if err == nil && refusal != "" {
			return errRollback
		}
		return err
	})
	if errors.Is(err, errRollback) {
		return refusal, status, nil
	}
	return refusal, status, err
}

var errRollback = errors.New("rollback")

func (h *Handler) refuse(w http.ResponseWriter, refusal string, status int) {
	if status == 0 {
		status = http.StatusBadRequest
	}
	httpx.WriteError(w, status, "invalid", refusal)
}

func (h *Handler) createEntry(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Create)
	if !ok {
		return
	}
	var in entryIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the entry's date, description and lines.")
		return
	}
	day, msg := checkEntry(&in)
	if msg != "" {
		badRequest(w, msg)
		return
	}
	var id int64
	refusal, status, err := h.inTx(r.Context(), func(q *dbgen.Queries) (string, int, error) {
		if err := q.LockSchoolLedger(r.Context(), school); err != nil {
			return "", 0, fmt.Errorf("lock: %w", err)
		}
		n, err := q.NextEntryNumber(r.Context(), school)
		if err != nil {
			return "", 0, fmt.Errorf("number: %w", err)
		}
		id, err = q.CreateManualEntry(r.Context(), dbgen.CreateManualEntryParams{
			SchoolID: school, Number: n, EntryDate: day, Description: in.Description, Notes: in.Notes,
			Recurring: in.Recurring, CreatedBy: actor(r),
		})
		if err != nil {
			return "", 0, fmt.Errorf("create entry: %w", err)
		}
		refusal, err := writeLines(r.Context(), q, school, id, in.Lines)
		return refusal, 0, err
	})
	h.answer(w, r, school, id, http.StatusCreated, refusal, status, err, "entry_created", nil)
}

// entrySnap is what the audit trail keeps of an entry.
type entrySnap struct {
	Date        string    `json:"date"`
	Description string    `json:"description"`
	Notes       string    `json:"notes"`
	Status      string    `json:"status"`
	Lines       []lineOut `json:"lines"`
}

func snapOf(e entryOut) entrySnap {
	return entrySnap{Date: e.Date, Description: e.Description, Notes: e.Notes, Status: e.Status, Lines: e.Lines}
}

// answer writes the entry once its change is kept, and adds the change to the audit trail (action, with the entry
// as it was before, if any).
func (h *Handler) answer(w http.ResponseWriter, r *http.Request, school, id int64, ok int, refusal string, status int, err error, action string, before *entrySnap) {
	if err != nil {
		serverError(w, "entry", err)
		return
	}
	if refusal != "" {
		h.refuse(w, refusal, status)
		return
	}
	e, err := h.entryByID(r.Context(), school, id)
	if err != nil {
		serverError(w, "entry", err)
		return
	}
	if action != "" {
		var was any
		if before != nil {
			was = before
		}
		h.record(r, school, action, "entry", id, e.Number, was, snapOf(e))
	}
	httpx.WriteJSON(w, ok, e)
}

func (h *Handler) editEntry(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Edit)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	var in entryIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the entry's date, description and lines.")
		return
	}
	day, msg := checkEntry(&in)
	if msg != "" {
		badRequest(w, msg)
		return
	}
	var before *entrySnap
	if e, err := h.entryByID(r.Context(), school, id); err == nil {
		was := snapOf(e)
		before = &was
	}
	refusal, status, err := h.inTx(r.Context(), func(q *dbgen.Queries) (string, int, error) {
		e, err := q.LockManualEntry(r.Context(), dbgen.LockManualEntryParams{SchoolID: school, ID: id})
		if errors.Is(err, pgx.ErrNoRows) {
			return "Not found.", http.StatusNotFound, nil
		}
		if err != nil {
			return "", 0, fmt.Errorf("lock entry: %w", err)
		}
		if e.Status != "draft" {
			return number(e.Number) + " is posted and locked. Reverse it to correct it.", http.StatusConflict, nil
		}
		if err := q.UpdateManualEntry(r.Context(), dbgen.UpdateManualEntryParams{ID: id, EntryDate: day, Description: in.Description, Notes: in.Notes, Recurring: in.Recurring}); err != nil {
			return "", 0, fmt.Errorf("update entry: %w", err)
		}
		refusal, err := writeLines(r.Context(), q, school, id, in.Lines)
		return refusal, 0, err
	})
	h.answer(w, r, school, id, http.StatusOK, refusal, status, err, "entry_edited", before)
}

// post writes a draft's lines to the ledger as one balanced journal dated on the entry's day, and locks the draft.
// A reversal undoes history, so it posts even to an account made inactive since.
func post(ctx context.Context, q *dbgen.Queries, school int64, e dbgen.LockManualEntryRow, by pgtype.Int8, reversal bool) (string, int, error) {
	lines, err := q.ManualEntryLines(ctx, e.ID)
	if err != nil {
		return "", 0, fmt.Errorf("lines: %w", err)
	}
	var debit, credit int64
	for _, l := range lines {
		if l.Status != "active" && !reversal {
			return l.Code + " is inactive and takes no new entries.", http.StatusBadRequest, nil
		}
		debit += l.DebitMinor
		credit += l.CreditMinor
	}
	if len(lines) < 2 || debit != credit {
		return fmt.Sprintf("%s doesn't balance: debits %d, credits %d.", number(e.Number), debit, credit), http.StatusBadRequest, nil
	}
	journal, err := q.CreateJournal(ctx, dbgen.CreateJournalParams{
		SchoolID: school, Kind: journalKindAdj, Reference: number(e.Number), Memo: e.Description, CreatedBy: by,
		CreatedAt: pgtype.Timestamptz{Time: e.EntryDate.Time, Valid: true},
	})
	if err != nil {
		return "", 0, fmt.Errorf("journal: %w", err)
	}
	for _, l := range lines {
		if err := q.AddEntry(ctx, dbgen.AddEntryParams{JournalID: journal, AccountID: l.AccountID, Currency: currency, DebitMinor: l.DebitMinor, CreditMinor: l.CreditMinor}); err != nil {
			return "", 0, fmt.Errorf("ledger entry: %w", err)
		}
	}
	if err := q.MarkEntryPosted(ctx, dbgen.MarkEntryPostedParams{ID: e.ID, PostedBy: by, JournalID: pgtype.Int8{Int64: journal, Valid: true}}); err != nil {
		return "", 0, fmt.Errorf("mark posted: %w", err)
	}
	return "", 0, nil
}

func (h *Handler) postEntry(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Post)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	refusal, status, err := h.inTx(r.Context(), func(q *dbgen.Queries) (string, int, error) {
		e, err := q.LockManualEntry(r.Context(), dbgen.LockManualEntryParams{SchoolID: school, ID: id})
		if errors.Is(err, pgx.ErrNoRows) {
			return "Not found.", http.StatusNotFound, nil
		}
		if err != nil {
			return "", 0, fmt.Errorf("lock entry: %w", err)
		}
		if e.Status != "draft" {
			return number(e.Number) + " is already posted.", http.StatusConflict, nil
		}
		if refusal, err := needsApproval(r.Context(), q, school, e); err != nil || refusal != "" {
			return refusal, http.StatusConflict, err
		}
		return post(r.Context(), q, school, e, actor(r), false)
	})
	h.answer(w, r, school, id, http.StatusOK, refusal, status, err, "entry_posted", nil)
}

// reversalOf describes a reversal within the description's limit.
func reversalOf(n, description string) string {
	d := "Reversal of " + n + ": " + description
	for len(d) > maxName {
		_, size := utf8.DecodeLastRuneInString(d)
		d = d[:len(d)-size]
	}
	return d
}

// reverseEntry posts a new entry with the original's debits and credits swapped, once per posted entry.
func (h *Handler) reverseEntry(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Post)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	var in struct {
		Date   string `json:"date"`
		Reason string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the reversal's date.")
		return
	}
	if in.Reason = strings.TrimSpace(in.Reason); len(in.Reason) > maxNotes {
		badRequest(w, "Keep the reason to 1,000 characters.")
		return
	}
	day, err := time.Parse(dateLayout, in.Date)
	if err != nil {
		badRequest(w, "Give the reversal's date as YYYY-MM-DD.")
		return
	}
	var rev int64
	refusal, status, err := h.inTx(r.Context(), func(q *dbgen.Queries) (string, int, error) {
		ctx := r.Context()
		if err := q.LockSchoolLedger(ctx, school); err != nil {
			return "", 0, fmt.Errorf("lock: %w", err)
		}
		e, err := q.LockManualEntry(ctx, dbgen.LockManualEntryParams{SchoolID: school, ID: id})
		if errors.Is(err, pgx.ErrNoRows) {
			return "Not found.", http.StatusNotFound, nil
		}
		if err != nil {
			return "", 0, fmt.Errorf("lock entry: %w", err)
		}
		if e.Status != "posted" {
			return number(e.Number) + " is a draft: edit it instead.", http.StatusConflict, nil
		}
		reversed, err := q.ManualEntryReversed(ctx, pgtype.Int8{Int64: id, Valid: true})
		if err != nil {
			return "", 0, fmt.Errorf("reversed: %w", err)
		}
		if reversed {
			return number(e.Number) + " has already been reversed.", http.StatusConflict, nil
		}
		lines, err := q.ManualEntryLines(ctx, id)
		if err != nil {
			return "", 0, fmt.Errorf("lines: %w", err)
		}
		n, err := q.NextEntryNumber(ctx, school)
		if err != nil {
			return "", 0, fmt.Errorf("number: %w", err)
		}
		rev, err = q.CreateManualEntry(ctx, dbgen.CreateManualEntryParams{
			SchoolID: school, Number: n, EntryDate: pgtype.Date{Time: day, Valid: true},
			Description: reversalOf(number(e.Number), e.Description), Notes: in.Reason, ReversesID: pgtype.Int8{Int64: id, Valid: true},
			CreatedBy: actor(r),
		})
		if err != nil {
			return "", 0, fmt.Errorf("create reversal: %w", err)
		}
		for _, l := range lines {
			if err := q.AddManualLine(ctx, dbgen.AddManualLineParams{EntryID: rev, AccountID: l.AccountID, DebitMinor: l.CreditMinor, CreditMinor: l.DebitMinor}); err != nil {
				return "", 0, fmt.Errorf("reversal line: %w", err)
			}
		}
		locked, err := q.LockManualEntry(ctx, dbgen.LockManualEntryParams{SchoolID: school, ID: rev})
		if err != nil {
			return "", 0, fmt.Errorf("lock reversal: %w", err)
		}
		return post(ctx, q, school, locked, actor(r), true)
	})
	h.answer(w, r, school, rev, http.StatusCreated, refusal, status, err, "entry_reversed", nil)
}
