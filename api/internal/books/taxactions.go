package books

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/archive"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// The Tax page's actions: Maple's VAT certificate is recorded by one admin and verified by another, a month's VAT is
// paid with URA's PRN, the month's sales are sent to eFRIS (or one sale again), and a compliance document is
// downloaded from the archive. Each is noted on the tax audit trail.

const vatFormInvalid = "Send Maple's 10-digit TIN, the date VAT starts (YYYY-MM-DD) and URA's certificate as a PDF."

func (h *Handler) registerVAT(w http.ResponseWriter, r *http.Request) {
	if h.archive == nil {
		httpx.WriteError(w, http.StatusServiceUnavailable, "archive_unavailable", "The archive isn't set up on this server.")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxReportBytes+formOverhead)
	if err := r.ParseMultipartForm(maxReportBytes); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", vatFormInvalid)
		return
	}
	from, ferr := time.Parse(time.DateOnly, r.FormValue("effective_from"))
	certificate, _, perr := formPDF(r)
	if ferr != nil || perr != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", vatFormInvalid)
		return
	}
	digest := sha256Hex(certificate)
	uri, err := h.archive.Put(r.Context(), "tax/vat-registration/"+digest[:12]+".pdf", certificate)
	if err != nil {
		fail(w, "keep the VAT certificate", err)
		return
	}
	me := identity.UserFrom(r.Context()).ID
	tin := strings.TrimSpace(r.FormValue("tin"))
	var out *vatRegistrationView
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		reg := ledger.VATRegistration{TIN: tin, EffectiveFrom: from, CertificateURI: uri, CertificateSHA256: digest, RecordedBy: me}
		if err := ledger.RecordVATRegistration(r.Context(), tx, reg, h.today()); err != nil {
			return err
		}
		if err := taxNote(r.Context(), tx, me, "recorded Maple's VAT registration (TIN "+tin+", from "+from.Format("2 January 2006")+")"); err != nil {
			return err
		}
		var err error
		out, err = registrationView(r.Context(), tx)
		return err
	})
	switch {
	case errors.Is(err, ledger.ErrVATRegistration):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "A VAT registration needs Maple's 10-digit TIN and a start date from today on.")
	case errors.Is(err, ledger.ErrVATRegistrationVerified):
		httpx.WriteError(w, http.StatusConflict, "verified", err.Error())
	case err != nil:
		fail(w, "record the VAT registration", err)
	default:
		httpx.WriteJSON(w, http.StatusCreated, map[string]any{"registration": out})
	}
}

func (h *Handler) verifyVAT(w http.ResponseWriter, r *http.Request) {
	me := identity.UserFrom(r.Context()).ID
	var out *vatRegistrationView
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if err := ledger.VerifyVATRegistration(r.Context(), tx, me, h.today()); err != nil {
			return err
		}
		if err := taxNote(r.Context(), tx, me, "verified Maple's VAT registration"); err != nil {
			return err
		}
		var err error
		out, err = registrationView(r.Context(), tx)
		return err
	})
	switch {
	case errors.Is(err, ledger.ErrVATRegistrationNone):
		httpx.WriteError(w, http.StatusNotFound, "not_found", err.Error())
	case errors.Is(err, ledger.ErrVATRegistrationOwn):
		httpx.WriteError(w, http.StatusConflict, "own_request", err.Error())
	case errors.Is(err, ledger.ErrVATRegistrationVerified):
		httpx.WriteError(w, http.StatusConflict, "duplicate", err.Error())
	case errors.Is(err, ledger.ErrVATRegistrationLate):
		httpx.WriteError(w, http.StatusConflict, "late", err.Error())
	case err != nil:
		fail(w, "verify the VAT registration", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"registration": out})
	}
}

// payVAT pays a month's VAT from the tax reserve bank with URA's PRN, on a day after the month and not after today.
func (h *Handler) payVAT(w http.ResponseWriter, r *http.Request) {
	month, err := time.Parse("2006-01", chi.URLParam(r, "month"))
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That month doesn't exist.")
		return
	}
	var in struct {
		PRN    string `json:"prn"`
		PaidOn string `json:"paid_on"`
	}
	_ = httpx.DecodeJSON(r, &in)
	paid, err := time.Parse(time.DateOnly, in.PaidOn)
	if err != nil || paid.After(h.today()) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the day it was paid, not after today, and URA's PRN.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var amount int64
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		if amount, err = ledger.RemitVAT(r.Context(), tx, month, in.PRN, paid, me); err != nil {
			return err
		}
		if err := ledger.RefreshObligations(r.Context(), tx, h.today()); err != nil {
			return err
		}
		return taxNote(r.Context(), tx, me, fmt.Sprintf("paid %s VAT of %s with PRN %s", month.Format("January 2006"), money(amount, ugx), strings.TrimSpace(in.PRN)))
	})
	switch {
	case errors.Is(err, ledger.ErrVATMonthOpen), errors.Is(err, ledger.ErrVATPRN):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
	case errors.Is(err, ledger.ErrVATRemitted):
		httpx.WriteError(w, http.StatusConflict, "duplicate", err.Error())
	case errors.Is(err, ledger.ErrVATNothing):
		httpx.WriteError(w, http.StatusConflict, "nothing_owed", err.Error())
	case err != nil:
		fail(w, "pay the month's VAT", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"month": month.Format("2006-01"), "amount_ugx": amount})
	}
}

// syncEFRIS sends the month's sales that eFRIS hasn't accepted.
func (h *Handler) syncEFRIS(w http.ResponseWriter, r *http.Request) {
	if h.efris == nil {
		httpx.WriteError(w, http.StatusServiceUnavailable, "efris_unavailable", "eFRIS isn't connected on this server.")
		return
	}
	var in struct {
		Month string `json:"month"`
	}
	_ = httpx.DecodeJSON(r, &in)
	month, err := time.Parse("2006-01", in.Month)
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Name the month like 2026-10.")
		return
	}
	var keys []string
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if err := ensureReceipts(r.Context(), tx, month); err != nil {
			return err
		}
		rows, err := tx.Query(r.Context(), `SELECT r.entry_key FROM maple_efris_receipts r JOIN journal_entries e ON e.idempotency_key = r.entry_key
			WHERE e.entry_date >= $1 AND e.entry_date < $2 AND r.status <> $3 ORDER BY e.entry_date, e.id`, month, month.AddDate(0, 1, 0), receiptDone)
		if err != nil {
			return err
		}
		keys, err = pgx.CollectRows(rows, pgx.RowTo[string])
		return err
	})
	if err != nil {
		fail(w, "list the sales for eFRIS", err)
		return
	}
	submitted, failed := 0, 0
	for _, key := range keys {
		status, err := h.issueReceipt(r.Context(), key)
		var no refused
		switch {
		case errors.As(err, &no):
			continue // another admin's sync took it
		case status == receiptDone:
			submitted++
		case status == receiptFailed:
			failed++
		case err != nil:
			fail(w, "send a sale to eFRIS", err)
			return
		}
	}
	line := fmt.Sprintf("synced %s with eFRIS: %d accepted, %d failed", month.Format("January 2006"), submitted, failed)
	if err := h.noteAlone(r.Context(), line); err != nil {
		fail(w, "note the eFRIS sync", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"submitted": submitted, "failed": failed})
}

// resendEFRIS sends one sale to eFRIS again.
func (h *Handler) resendEFRIS(w http.ResponseWriter, r *http.Request) {
	if h.efris == nil {
		httpx.WriteError(w, http.StatusServiceUnavailable, "efris_unavailable", "eFRIS isn't connected on this server.")
		return
	}
	reference := chi.URLParam(r, "reference")
	var key string
	err := h.pool.QueryRow(r.Context(), `SELECT entry_key FROM maple_efris_receipts WHERE reference = $1`, reference).Scan(&key)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There is no such sale.")
		return
	}
	if err != nil {
		fail(w, "find the sale", err)
		return
	}
	status, err := h.issueReceipt(r.Context(), key)
	var no refused
	if err != nil && (errors.As(err, &no) || status == "") {
		fail(w, "resend a sale to eFRIS", err)
		return
	}
	line := "resent " + reference + " to eFRIS: accepted"
	if status == receiptFailed {
		line = "resent " + reference + " to eFRIS: refused (" + clip(err.Error(), maxEFRISError) + ")"
	}
	if nerr := h.noteAlone(r.Context(), line); nerr != nil {
		fail(w, "note the eFRIS resend", nerr)
		return
	}
	if status == receiptFailed {
		httpx.WriteError(w, http.StatusBadGateway, "efris_refused", "eFRIS didn't accept "+reference+": "+clip(err.Error(), maxEFRISError))
		return
	}
	var fdn *string
	_ = h.pool.QueryRow(r.Context(), `SELECT fdn FROM maple_efris_receipts WHERE entry_key = $1`, key).Scan(&fdn)
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"reference": reference, "status": status, "efris_receipt": fdn})
}

// noteAlone notes a line on the tax audit trail in its own transaction, as the signed-in admin.
func (h *Handler) noteAlone(ctx context.Context, line string) error {
	me := identity.UserFrom(ctx).ID
	return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error { return taxNote(ctx, tx, me, line) })
}

// taxDocument downloads a compliance document from the archive: the VAT certificate or a filed return's receipt.
func (h *Handler) taxDocument(w http.ResponseWriter, r *http.Request) {
	reader, ok := h.archive.(archive.Reader)
	if !ok {
		httpx.WriteError(w, http.StatusServiceUnavailable, "archive_unavailable", "The archive can't be read on this server.")
		return
	}
	id := chi.URLParam(r, "id")
	var uri, name string
	var err error
	switch {
	case id == docVAT:
		name = "VAT Registration Certificate.pdf"
		err = h.pool.QueryRow(r.Context(), `SELECT certificate_uri FROM maple_vat_registration`).Scan(&uri)
	case strings.HasPrefix(id, docReturn):
		n, perr := strconv.ParseInt(strings.TrimPrefix(id, docReturn), 10, 64)
		if perr != nil {
			err = pgx.ErrNoRows
			break
		}
		var kind, period string
		err = h.pool.QueryRow(r.Context(), `SELECT receipt_uri, obligation_type, period FROM tax_obligations WHERE id = $1 AND receipt_uri <> ''`, n).
			Scan(&uri, &kind, &period)
		name = obligationTitle(kind, period) + " – Acknowledgement.pdf"
	default:
		err = pgx.ErrNoRows
	}
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There is no such document.")
		return
	}
	if err != nil {
		fail(w, "find the document", err)
		return
	}
	data, err := reader.Get(r.Context(), uri)
	if err != nil {
		fail(w, "read the document from the archive", err)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", attachmentName(name)))
	_, _ = w.Write(data)
}
