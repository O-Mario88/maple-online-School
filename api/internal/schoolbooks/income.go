package schoolbooks

// A school's income other than fees (spec part H §40), and the receipt kept with each expense.
// Income is credited only to an income account and received into a cash, bank or Mobile Money account, so loans,
// internal transfers and refundable deposits never pass as income; it is posted at once and never changed.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	incomeNumberForm = "I-%04d"
	maxReference     = 80
)

var incomeSources = []string{"donation", "grant", "fundraising", "facility_rental", "transport", "uniform_sales", "book_sales", "other"}

type incomeOut struct {
	ID            int64  `json:"id"`
	Number        string `json:"number"`
	Date          string `json:"date"`
	Account       string `json:"account"`
	AccountName   string `json:"account_name"`
	Source        string `json:"source"`
	Payer         string `json:"payer"`
	Description   string `json:"description"`
	AmountMinor   int64  `json:"amount_minor"`
	Into          string `json:"into"`
	IntoName      string `json:"into_name"`
	Reference     string `json:"reference"`
	Restricted    bool   `json:"restricted"`
	RecordedAtISO string `json:"recorded_at"`
}

type incomeIn struct {
	Date        string `json:"date"`
	Account     string `json:"account"`
	Source      string `json:"source"`
	Payer       string `json:"payer"`
	Description string `json:"description"`
	AmountMinor int64  `json:"amount_minor"`
	Into        string `json:"into"`
	Reference   string `json:"reference"`
	Restricted  bool   `json:"restricted"`
}

func incomeNumber(n int32) string { return fmt.Sprintf(incomeNumberForm, n) }

func checkIncome(in *incomeIn) string {
	for _, f := range []*string{&in.Account, &in.Source, &in.Payer, &in.Description, &in.Into, &in.Reference} {
		*f = strings.TrimSpace(*f)
	}
	if _, err := time.Parse(dateLayout, in.Date); err != nil {
		return "Give the day the income was received as YYYY-MM-DD."
	}
	switch {
	case !slices.Contains(incomeSources, in.Source):
		return "Income is a donation, grant, fundraising, facility_rental, transport, uniform_sales, book_sales or other; loans, transfers and deposits are not income."
	case in.Payer == "" || len([]rune(in.Payer)) > maxPayee:
		return "Name who paid, in at most 200 characters."
	case in.AmountMinor <= 0 || in.AmountMinor > maxBillAmount:
		return "The amount must be more than nothing."
	case len([]rune(in.Description)) > maxDescription || len([]rune(in.Reference)) > maxReference:
		return "Keep the description to 500 characters and the reference to 80."
	case in.Into == "":
		return "Name the cash, bank or Mobile Money account it was received into."
	}
	return ""
}

func (h *Handler) loadIncome(ctx context.Context, school int64) ([]incomeOut, error) {
	rows, err := h.q.SchoolIncome(ctx, school)
	if err != nil {
		return nil, err
	}
	out := make([]incomeOut, 0, len(rows))
	for _, i := range rows {
		out = append(out, incomeOut{
			ID: i.ID, Number: incomeNumber(i.Number), Date: i.ReceivedOn.Time.Format(dateLayout), Account: i.Account,
			AccountName: i.AccountName, Source: i.Source, Payer: i.Payer, Description: i.Description, AmountMinor: i.AmountMinor,
			Into: i.ReceivedIn, IntoName: i.ReceivedInName, Reference: i.Reference, Restricted: i.Restricted,
			RecordedAtISO: i.CreatedAt.Time.UTC().Format(time.RFC3339),
		})
	}
	return out, nil
}

// income answers GET books/income/: the school's other income, newest first, with what is restricted and not.
func (h *Handler) income(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	list, err := h.loadIncome(r.Context(), school)
	if err != nil {
		serverError(w, "income", err)
		return
	}
	var restricted, unrestricted int64
	for _, i := range list {
		if i.Restricted {
			restricted += i.AmountMinor
		} else {
			unrestricted += i.AmountMinor
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": list, "restricted_minor": restricted, "unrestricted_minor": unrestricted})
}

// recordIncome posts income received: the receiving account debited, the income account credited, on the day received.
func (h *Handler) recordIncome(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Create)
	if !ok {
		return
	}
	var in incomeIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the income's date, account, source, payer, amount and receiving account.")
		return
	}
	if problem := checkIncome(&in); problem != "" {
		badRequest(w, problem)
		return
	}
	ctx := r.Context()
	acc, err := h.q.AccountByCode(ctx, dbgen.AccountByCodeParams{SchoolID: school, Code: in.Account})
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (acc.Kind != "income" || acc.Status != "active")) {
		badRequest(w, "Credit the income to one of the school's active income accounts.")
		return
	}
	if err != nil {
		serverError(w, "account", err)
		return
	}
	into, refusal, err := payingAccount(ctx, h.q, school, in.Into)
	if err != nil {
		serverError(w, "receiving account", err)
		return
	}
	if refusal != "" {
		badRequest(w, "Receive income into an active cash, bank or Mobile Money account.")
		return
	}
	day, _ := time.Parse(dateLayout, in.Date)
	by := actor(r)
	var id int64
	_, _, err = h.inTx(ctx, func(q *dbgen.Queries) (string, int, error) {
		if err := q.LockSchoolLedger(ctx, school); err != nil {
			return "", 0, fmt.Errorf("lock: %w", err)
		}
		journal, err := postPairOn(ctx, q, school, by, in.Reference, in.Source+" from "+in.Payer, into, acc.ID, in.AmountMinor, day)
		if err != nil {
			return "", 0, err
		}
		id, err = q.CreateIncome(ctx, dbgen.CreateIncomeParams{
			SchoolID: school, ReceivedOn: pgtype.Date{Time: day, Valid: true}, AccountID: acc.ID, Source: in.Source, Payer: in.Payer,
			Description: in.Description, AmountMinor: in.AmountMinor, ReceivedIn: into, Reference: in.Reference,
			Restricted: in.Restricted, JournalID: journal, CreatedBy: by,
		})
		return "", 0, err
	})
	if err != nil {
		serverError(w, "record income", err)
		return
	}
	h.record(r, school, "income_recorded", "income", id, in.Reference, nil, in)
	list, err := h.loadIncome(ctx, school)
	if err != nil {
		serverError(w, "income", err)
		return
	}
	for _, i := range list {
		if i.ID == id {
			httpx.WriteJSON(w, http.StatusCreated, i)
			return
		}
	}
	httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
}

// attachReceipt keeps the receipt or invoice behind an expense (a PDF or picture), replacing any kept before.
func (h *Handler) attachReceipt(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Create)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	data, name, status := readAttachment(w, r)
	switch status {
	case http.StatusRequestEntityTooLarge:
		httpx.WriteError(w, status, "too_large", "A receipt is at most 10 MB.")
		return
	case http.StatusBadRequest:
		badRequest(w, "Send the receipt as the form's \"file\".")
		return
	}
	kind := http.DetectContentType(data)
	if !slices.Contains(attachmentTypes, kind) {
		badRequest(w, "A receipt is a PDF, a JPEG or a PNG.")
		return
	}
	key, err := attachmentKey(school)
	if err != nil {
		serverError(w, "receipt key", err)
		return
	}
	ctx := r.Context()
	if err := h.blobs.Put(ctx, key, data); err != nil {
		serverError(w, "store receipt", err)
		return
	}
	n, err := h.q.SetExpenseReceipt(ctx, dbgen.SetExpenseReceiptParams{
		Name: pgtype.Text{String: name, Valid: true}, ContentType: pgtype.Text{String: kind, Valid: true}, SizeBytes: pgtype.Int4{Int32: int32(len(data)), Valid: true},
		BlobKey: pgtype.Text{String: key, Valid: true}, SchoolID: school, ID: id,
	})
	if err != nil || n == 0 {
		_ = h.blobs.Delete(ctx, key)
		if err != nil {
			serverError(w, "receipt", err)
			return
		}
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	h.record(r, school, "receipt_attached", "expense", id, name, nil, map[string]any{"name": name, "size": len(data)})
	httpx.WriteJSON(w, http.StatusCreated, attachmentOut{ID: id, Name: name, Size: int32(len(data))})
}

// receipt answers the receipt kept with an expense, as it was attached.
func (h *Handler) receipt(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	f, err := h.q.ExpenseReceipt(r.Context(), dbgen.ExpenseReceiptParams{SchoolID: school, ID: id})
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && f.BlobKey == "") {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	if err != nil {
		serverError(w, "receipt", err)
		return
	}
	data, err := h.blobs.Get(r.Context(), f.BlobKey)
	if err != nil {
		serverError(w, "read receipt", err)
		return
	}
	w.Header().Set("Content-Type", f.ContentType)
	w.Header().Set("Content-Disposition", `attachment; filename="`+f.Name+`"`)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = w.Write(data)
}
