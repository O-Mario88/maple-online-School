package books

import (
	"bytes"
	"encoding/csv"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// The monthly WHT cycle (Edwin's audit and WHT spec, 12 Dec 2026, section 4.3; phase 27g): Maple's admins see each
// month's withholding, lock a past month (the API also locks it on the 1st), download URA's schedule, and record the
// PRN payment from the tax reserve bank, which puts the PRN on each teacher's statement.

const (
	whtPath      = "/api/v1/command/wht/"
	whtMonthsMax = 24
)

func (h *Handler) mountWHT(r chi.Router) {
	r.Get(whtPath, h.whtMonths)
	r.Post(whtPath+"{month}/lock/", h.lockWHTMonth)
	r.Get(whtPath+"{month}/schedule.csv", h.whtSchedule)
	r.Post(whtPath+"{month}/remit/", h.remitWHT)
}

// whtMonthParam reads the {month} in the path, YYYY-MM; false when it isn't a month.
func whtMonthParam(w http.ResponseWriter, r *http.Request) (time.Time, bool) {
	m, err := time.Parse("2006-01", chi.URLParam(r, "month"))
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That month doesn't exist.")
		return time.Time{}, false
	}
	return m, true
}

func (h *Handler) whtMonths(w http.ResponseWriter, r *http.Request) {
	var months []ledger.WHTMonth
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		months, err = ledger.WHTMonths(r.Context(), tx, whtMonthsMax)
		return err
	})
	if err != nil {
		fail(w, "wht months", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"months": months})
}

// whtRefusal answers a refused step of the cycle; false when err is not one.
func whtRefusal(w http.ResponseWriter, err error) bool {
	switch {
	case errors.Is(err, ledger.ErrWHTMonthOpen):
		httpx.WriteError(w, http.StatusConflict, "month_open", "That month isn't over and locked yet.")
	case errors.Is(err, ledger.ErrWHTMismatch):
		httpx.WriteError(w, http.StatusConflict, "mismatch", "The month's WHT rows don't match what the ledger credited to 2300 and 2305: "+err.Error())
	case errors.Is(err, ledger.ErrWHTRemitted):
		httpx.WriteError(w, http.StatusConflict, "duplicate", "That month is already remitted.")
	case errors.Is(err, ledger.ErrWHTNothing):
		httpx.WriteError(w, http.StatusConflict, "nothing", "That month has no withholding to remit.")
	case errors.Is(err, ledger.ErrWHTPRN):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter URA's payment registration number (PRN) and the day it was paid, after the month ended.")
	default:
		return false
	}
	return true
}

func (h *Handler) lockWHTMonth(w http.ResponseWriter, r *http.Request) {
	month, ok := whtMonthParam(w, r)
	if !ok {
		return
	}
	var out ledger.WHTMonth
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		out, err = ledger.LockWHTMonth(r.Context(), tx, month, h.now())
		return err
	})
	if err != nil {
		if !whtRefusal(w, err) {
			fail(w, "lock wht month", err)
		}
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"month": out})
}

func (h *Handler) whtSchedule(w http.ResponseWriter, r *http.Request) {
	month, ok := whtMonthParam(w, r)
	if !ok {
		return
	}
	var rows []ledger.WHTScheduleRow
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		rows, err = ledger.WHTSchedule(r.Context(), tx, month)
		return err
	})
	if err != nil {
		if !whtRefusal(w, err) {
			fail(w, "wht schedule", err)
		}
		return
	}
	var b bytes.Buffer
	c := csv.NewWriter(&b)
	_ = c.Write([]string{"Payee TIN", "Payee name", "Residency", "Nature of payment", "Payment date", "Base (UGX)", "Rate (%)", "WHT (UGX)"})
	for _, s := range rows {
		_ = c.Write([]string{s.TIN, s.Name, s.Residency, s.Nature, s.PaidOn.Format("2006-01-02"), strconv.FormatInt(s.Base, 10),
			fmt.Sprintf("%d.%02d", s.RateBP/100, s.RateBP%100), strconv.FormatInt(s.Amount, 10)})
	}
	c.Flush()
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="Maple_WHT_schedule_%s.csv"`, month.Format("2006-01")))
	_, _ = w.Write(b.Bytes())
}

func (h *Handler) remitWHT(w http.ResponseWriter, r *http.Request) {
	month, ok := whtMonthParam(w, r)
	if !ok {
		return
	}
	var in struct {
		PRN    string `json:"prn"`
		PaidOn string `json:"paid_on"`
	}
	_ = httpx.DecodeJSON(r, &in)
	paid, err := time.Parse("2006-01-02", in.PaidOn)
	if err != nil || paid.Before(month.AddDate(0, 1, 0)) {
		whtRefusal(w, ledger.ErrWHTPRN)
		return
	}
	var out ledger.WHTMonth
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		out, err = ledger.RemitWHT(r.Context(), tx, month, in.PRN, paid, identity.UserFrom(r.Context()).ID)
		return err
	})
	if err != nil {
		if !whtRefusal(w, err) {
			fail(w, "remit wht", err)
		}
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"month": out})
}
