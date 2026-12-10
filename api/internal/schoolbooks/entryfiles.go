package schoolbooks

// The Journal Entries page's files: an entry downloaded as a printable PDF, and a spreadsheet of entries imported as
// drafts, all or none.

import (
	"errors"
	"fmt"
	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"net/http"
	"strconv"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
)

const (
	colAccount, colDebit, colCredit = pdfdoc.MarginX + 20, 370, 470
	labelWidth                      = 90
	titleSize, bodySize, smallSize  = 18, 10, 9
	sectionGap                      = 26
)

// entryPDF answers one journal entry as an A4 PDF: its details, its lines with the accounts' names, and its totals.
func (h *Handler) entryPDF(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	e, err := h.entryByID(r.Context(), school, id)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	if err != nil {
		serverError(w, "entry", err)
		return
	}
	accounts, err := h.q.ChartAccounts(r.Context(), dbgen.ChartAccountsParams{SchoolID: school})
	if err != nil {
		serverError(w, "accounts", err)
		return
	}
	names := make(map[string]string, len(accounts))
	for _, a := range accounts {
		names[a.Code] = a.Name
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", `attachment; filename="`+e.Number+`.pdf"`)
	_, _ = w.Write(entryDocument(e, names))
}

// entryDocument lays out one entry.
func entryDocument(e entryOut, names map[string]string) []byte {
	p := pdfdoc.New()
	p.Text(pdfdoc.MarginX, "Journal Entry "+e.Number, true, titleSize)
	p.Next(sectionGap)
	status := "Draft"
	switch {
	case e.Reverses != nil:
		status = "Reversing (reverses " + *e.Reverses + ")"
	case e.Status == "posted":
		status = "Posted"
	}
	details := [][2]string{{"Date", e.Date}, {"Description", e.Description}, {"Status", status}, {"Created by", e.CreatedBy + ", " + e.CreatedAt.Format("2 Jan 2006, 15:04")}}
	if e.PostedAt != nil {
		details = append(details, [2]string{"Posted by", e.PostedBy + ", " + e.PostedAt.Format("2 Jan 2006, 15:04")})
	}
	if e.ReversedBy != nil {
		details = append(details, [2]string{"Reversed by", *e.ReversedBy})
	}
	if e.Notes != "" && e.Notes != e.Description {
		details = append(details, [2]string{"Notes", e.Notes})
	}
	for _, d := range details {
		p.Text(pdfdoc.MarginX, d[0], true, bodySize)
		p.Text(pdfdoc.MarginX+labelWidth, d[1], false, bodySize)
		p.Next(pdfdoc.LineGap)
	}
	p.Next(sectionGap / 2)
	p.Text(pdfdoc.MarginX, "#", true, bodySize)
	p.Text(colAccount, "Account", true, bodySize)
	p.Text(colDebit, "Debit ("+currency+")", true, bodySize)
	p.Text(colCredit, "Credit ("+currency+")", true, bodySize)
	p.Next(pdfdoc.LineGap)
	p.Rule()
	var debit, credit int64
	for i, l := range e.Lines {
		p.Text(pdfdoc.MarginX, strconv.Itoa(i+1), false, bodySize)
		p.Text(colAccount, l.Account+" - "+names[l.Account], false, bodySize)
		p.Text(colDebit, amount(l.DebitMinor), false, bodySize)
		p.Text(colCredit, amount(l.CreditMinor), false, bodySize)
		debit += l.DebitMinor
		credit += l.CreditMinor
		p.Next(pdfdoc.LineGap)
	}
	p.Rule()
	p.Text(colAccount, "Total", true, bodySize)
	p.Text(colDebit, pdfdoc.Grouped(debit), true, bodySize)
	p.Text(colCredit, pdfdoc.Grouped(credit), true, bodySize)
	p.Next(sectionGap)
	p.Text(pdfdoc.MarginX, "Amounts in Uganda shillings. Debits equal credits once an entry is posted to the general ledger.", false, smallSize)
	return p.Bytes()
}

// amount is a line's side: the shillings, or a dash where the line has none.
func amount(minor int64) string {
	if minor == 0 {
		return "-"
	}
	return pdfdoc.Grouped(minor)
}

// importEntries adds a spreadsheet's entries as drafts, all or none, numbered in order. A refusal names every entry
// that is wrong; drafts need not balance until they are posted.
func (h *Handler) importEntries(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Create)
	if !ok {
		return
	}
	var in struct {
		Entries []entryIn `json:"entries"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || len(in.Entries) == 0 || len(in.Entries) > maxImport {
		badRequest(w, "Send between 1 and 500 entries, each with a date, description and lines.")
		return
	}
	var problems []rowError
	var added []string
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if err := q.LockSchoolLedger(r.Context(), school); err != nil {
			return fmt.Errorf("lock: %w", err)
		}
		for i := range in.Entries {
			n, msg, err := importOne(r, q, school, &in.Entries[i])
			if err != nil {
				return err
			}
			if msg != "" {
				problems = append(problems, rowError{Row: i + 1, Code: in.Entries[i].Description, Problem: msg})
				continue
			}
			added = append(added, n)
		}
		if len(problems) > 0 {
			return errRollback
		}
		return nil
	})
	if errors.Is(err, errRollback) {
		httpx.WriteJSON(w, http.StatusBadRequest, map[string]any{
			"code": "invalid", "detail": fmt.Sprintf("%d of the %d entries can't be added, so nothing was imported.", len(problems), len(in.Entries)), "rows": problems,
		})
		return
	}
	if err != nil {
		serverError(w, "import entries", err)
		return
	}
	h.record(r, school, "entries_imported", "entry", 0, "", nil, map[string]any{"numbers": added})
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"added": len(added), "numbers": added})
}

// importOne adds one draft, answering its number, or the reason it can't be added. A refused draft's own rows are
// rolled back with the rest of the import.
func importOne(r *http.Request, q *dbgen.Queries, school int64, in *entryIn) (string, string, error) {
	day, msg := checkEntry(in)
	if msg != "" {
		return "", msg, nil
	}
	n, err := q.NextEntryNumber(r.Context(), school)
	if err != nil {
		return "", "", fmt.Errorf("number: %w", err)
	}
	id, err := q.CreateManualEntry(r.Context(), dbgen.CreateManualEntryParams{
		SchoolID: school, Number: n, EntryDate: day, Description: in.Description, Notes: in.Notes, Recurring: in.Recurring, CreatedBy: actor(r),
	})
	if err != nil {
		return "", "", fmt.Errorf("create entry: %w", err)
	}
	refusal, err := writeLines(r.Context(), q, school, id, in.Lines)
	return number(n), refusal, err
}
