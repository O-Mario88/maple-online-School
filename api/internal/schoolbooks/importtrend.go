package schoolbooks

import (
	"errors"
	"fmt"
	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

const (
	maxImport  = 500
	oldestYear = 2000
)

type rowError struct {
	Row     int    `json:"row"`
	Code    string `json:"code"`
	Problem string `json:"problem"`
}

// importAccounts adds a list of accounts, from a spreadsheet, all or none. Rows are added in order, so a row may name
// an earlier row as its parent. A refusal lists every row that is wrong.
func (h *Handler) importAccounts(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Post)
	if !ok {
		return
	}
	var in struct {
		Accounts []accountRequest `json:"accounts"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || len(in.Accounts) == 0 || len(in.Accounts) > maxImport {
		badRequest(w, "Send between 1 and 500 accounts, each with a code, name, type and sub-category.")
		return
	}
	var problems []rowError
	var added []string
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		for i := range in.Accounts {
			row := in.Accounts[i]
			parent, msg := checkNew(r.Context(), q, school, &row)
			if msg == "" {
				_, ok, err := insertAccount(r.Context(), q, school, row, parent, actor(r))
				if err != nil {
					return err
				}
				if !ok {
					msg = "The school already has an account " + row.Code + "."
				}
			}
			if msg != "" {
				problems = append(problems, rowError{Row: i + 1, Code: row.Code, Problem: msg})
				continue
			}
			added = append(added, row.Code)
		}
		if len(problems) > 0 {
			return errRollback
		}
		return nil
	})
	if errors.Is(err, errRollback) {
		httpx.WriteJSON(w, http.StatusBadRequest, map[string]any{
			"code": "invalid", "detail": fmt.Sprintf("%d of the %d rows can't be added, so nothing was imported.", len(problems), len(in.Accounts)), "rows": problems,
		})
		return
	}
	if err != nil {
		serverError(w, "import", err)
		return
	}
	h.logChange(r, school, 0, fmt.Sprintf("imported %d accounts", len(added)))
	h.record(r, school, "accounts_imported", "account", 0, "", nil, map[string]any{"codes": added})
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"added": len(added), "codes": added})
}

// trend answers the account's balance at the end of each month of a year.
func (h *Handler) trend(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	year, err := strconv.Atoi(r.URL.Query().Get("year"))
	if err != nil || year < oldestYear || year > schoolday.Now().Year()+1 {
		badRequest(w, "Give the year, such as 2026.")
		return
	}
	a, err := h.q.SchoolAccount(r.Context(), dbgen.SchoolAccountParams{SchoolID: school, ID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	if err != nil {
		serverError(w, "account", err)
		return
	}
	months, err := h.q.AccountMonthEnds(r.Context(), dbgen.AccountMonthEndsParams{AccountID: id, Year: int32(year)})
	if err != nil {
		serverError(w, "trend", err)
		return
	}
	labels := make([]string, 0, len(months))
	values := make([]int64, 0, len(months))
	for _, m := range months {
		labels = append(labels, time.Month(m.Month).String()[:3])
		values = append(values, balance(a.Kind, a.OpeningMinor, m.DebitMinor, m.CreditMinor))
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"year": year, "labels": labels, "values": values})
}
