package books

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/archive"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// The audited lock (the audit and tax spec, Tier 3; phase 27k). Once the external auditor has signed, an admin
// uploads the signed report as a PDF, which the write-once archive keeps, and proposes the lock; another admin
// confirms it, which builds the year's ISA 230 pack, keeps it in the archive until five years after the year's end
// and locks the year. Nothing is dated in a locked year again, and its row never changes.

const (
	maxReportBytes = 20 << 20
	formOverhead   = 1 << 20
	retainYears    = 5
	pdfMagic       = "%PDF-"
)

// WithArchive keeps the signed reports and sealed packs in store.
func WithArchive(store archive.Store) Option { return func(h *Handler) { h.archive = store } }

type YearLock struct {
	FiscalYear   string     `json:"fiscal_year"`
	Status       string     `json:"status"`
	ProposedBy   *string    `json:"proposed_by"`
	ProposedAt   *time.Time `json:"proposed_at"`
	ReportName   string     `json:"report_name"`
	ReportSHA256 string     `json:"report_sha256"`
	ReportURI    string     `json:"report_uri"`
	LockedBy     *string    `json:"locked_by"`
	LockedAt     *time.Time `json:"locked_at"`
	PackURI      string     `json:"pack_uri"`
	PackSHA256   string     `json:"pack_sha256"`
	RetainUntil  *string    `json:"retain_until"`
}

// yearLock answers the year's lock; a year never proposed is OPEN.
func yearLock(ctx context.Context, tx pgx.Tx, start time.Time) (YearLock, error) {
	l := YearLock{FiscalYear: ledger.FiscalYear(start), Status: "OPEN"}
	err := tx.QueryRow(ctx, `SELECT f.status, COALESCE(NULLIF(p.full_name, ''), p.email), f.lock_proposed_at, f.report_name, f.report_sha256,
			f.report_uri, COALESCE(NULLIF(k.full_name, ''), k.email), f.locked_at, f.pack_uri, f.pack_sha256, to_char(f.retain_until, 'YYYY-MM-DD')
		FROM fiscal_years f LEFT JOIN accounts_user p ON p.id = f.lock_proposed_by LEFT JOIN accounts_user k ON k.id = f.locked_by
		WHERE f.year_start = $1`, start).Scan(&l.Status, &l.ProposedBy, &l.ProposedAt, &l.ReportName, &l.ReportSHA256, &l.ReportURI,
		&l.LockedBy, &l.LockedAt, &l.PackURI, &l.PackSHA256, &l.RetainUntil)
	if errors.Is(err, pgx.ErrNoRows) {
		return l, nil
	}
	return l, err
}

// lockable refuses a year that hasn't ended or still has an adjustment waiting.
func (h *Handler) lockable(ctx context.Context, tx pgx.Tx, start time.Time) error {
	var waiting bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM year_end_adjustments WHERE year_start = $1 AND status = 'Proposed')`,
		start).Scan(&waiting); err != nil {
		return err
	}
	switch {
	case h.today().Before(start.AddDate(1, 0, 0)):
		return conflict("year_open", "That year hasn't ended.")
	case waiting:
		return conflict("adjustments_open", "Approve or reject the year's waiting adjustments first.")
	}
	return nil
}

// proposeLock takes the form's fiscal_year and the signed report as "file".
func (h *Handler) proposeLock(w http.ResponseWriter, r *http.Request) {
	if h.archive == nil {
		httpx.WriteError(w, http.StatusServiceUnavailable, "archive_unavailable", "The archive isn't set up on this server.")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxReportBytes+formOverhead)
	if err := r.ParseMultipartForm(maxReportBytes); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the fiscal year and the signed report, a PDF under 20 MB.")
		return
	}
	start, ok := ledger.FiscalYearStart(r.FormValue("fiscal_year"))
	report, name, err := formPDF(r)
	if !ok || err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the fiscal year and the auditor's signed report, a PDF under 20 MB.")
		return
	}
	digest := sha256Hex(report)
	fy := ledger.FiscalYear(start)
	me := identity.UserFrom(r.Context()).ID
	var out YearLock
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		current, err := yearLock(r.Context(), tx, start)
		switch {
		case err != nil:
			return err
		case current.Status == "AUDITED_LOCKED":
			return conflict("year_locked", "That year is audited and locked.")
		case current.Status == "LOCK_PROPOSED":
			return conflict("lock_proposed", "That year's lock is waiting for a second admin.")
		}
		if err := h.lockable(r.Context(), tx, start); err != nil {
			return err
		}
		uri, err := h.archive.Put(r.Context(), fy+"/signed-auditor-report-"+digest[:12]+".pdf", report)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(r.Context(), `INSERT INTO fiscal_years (year_start, fiscal_year, status, lock_proposed_by, lock_proposed_at,
				report_name, report_sha256, report_uri) VALUES ($1, $2, 'LOCK_PROPOSED', $3, now(), $4, $5, $6)
			ON CONFLICT (year_start) DO UPDATE SET status = 'LOCK_PROPOSED', lock_proposed_by = $3, lock_proposed_at = now(),
				report_name = $4, report_sha256 = $5, report_uri = $6`, start, fy, me, name, digest, uri); err != nil {
			return err
		}
		out, err = yearLock(r.Context(), tx, start)
		return err
	})
	if err != nil {
		fail(w, "propose the audited lock", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// formPDF reads the form's "file" and checks it is a PDF.
func formPDF(r *http.Request) ([]byte, string, error) {
	f, header, err := r.FormFile("file")
	if err != nil {
		return nil, "", err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxReportBytes+1))
	if err != nil {
		return nil, "", err
	}
	if len(data) > maxReportBytes || !bytes.HasPrefix(data, []byte(pdfMagic)) {
		return nil, "", errors.New("not a PDF under 20 MB")
	}
	return data, attachmentName(header.Filename), nil
}

// attachmentName keeps a file's name short and plain.
func attachmentName(name string) string {
	name = strings.Map(func(r rune) rune {
		if r < ' ' || r == '/' || r == '\\' || r == '"' {
			return -1
		}
		return r
	}, name)
	if len(name) > maxAssetText {
		name = name[:maxAssetText]
	}
	return name
}

func (h *Handler) lockYear(r *http.Request) (time.Time, error) {
	var in struct {
		FiscalYear string `json:"fiscal_year"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		return time.Time{}, refused{http.StatusBadRequest, "invalid", "Name the fiscal year like FY2026-27."}
	}
	start, ok := ledger.FiscalYearStart(in.FiscalYear)
	if !ok {
		return start, refused{http.StatusBadRequest, "invalid", "Name the fiscal year like FY2026-27."}
	}
	return start, nil
}

// decideLock locks the year's row, checks its lock is proposed, applies the decision and answers the lock.
func (h *Handler) decideLock(w http.ResponseWriter, r *http.Request, what string, apply func(tx pgx.Tx, start time.Time, proposer, me int64) error) {
	start, err := h.lockYear(r)
	if err != nil {
		fail(w, what, err)
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var out YearLock
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var status string
		var proposer *int64
		err := tx.QueryRow(r.Context(), `SELECT status, lock_proposed_by FROM fiscal_years WHERE year_start = $1 FOR UPDATE`, start).Scan(&status, &proposer)
		switch {
		case errors.Is(err, pgx.ErrNoRows) || err == nil && status == "OPEN":
			return conflict("not_proposed", "No one has proposed locking that year.")
		case err != nil:
			return err
		case status == "AUDITED_LOCKED":
			return conflict("year_locked", "That year is audited and locked.")
		}
		if err := apply(tx, start, *proposer, me); err != nil {
			return err
		}
		out, err = yearLock(r.Context(), tx, start)
		return err
	})
	if err != nil {
		fail(w, what, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// confirmLock has a second admin seal the year: its pack is built and archived, and the year is locked.
func (h *Handler) confirmLock(w http.ResponseWriter, r *http.Request) {
	if h.archive == nil {
		httpx.WriteError(w, http.StatusServiceUnavailable, "archive_unavailable", "The archive isn't set up on this server.")
		return
	}
	h.decideLock(w, r, "confirm the audited lock", func(tx pgx.Tx, start time.Time, proposer, me int64) error {
		if proposer == me {
			return refused{http.StatusForbidden, "own_request", "A second admin confirms the lock; you proposed it."}
		}
		if err := h.lockable(r.Context(), tx, start); err != nil {
			return err
		}
		pack, err := buildPack(r.Context(), tx, start)
		if err != nil {
			return err
		}
		digest := sha256Hex(pack)
		fy := ledger.FiscalYear(start)
		uri, err := h.archive.Put(r.Context(), fy+"/audit-pack-"+fy+"-"+digest[:12]+".zip", pack)
		if err != nil {
			return err
		}
		_, err = tx.Exec(r.Context(), `UPDATE fiscal_years SET status = 'AUDITED_LOCKED', locked_by = $2, locked_at = now(), pack_uri = $3,
			pack_sha256 = $4, retain_until = $5 WHERE year_start = $1`, start, me, uri, digest, start.AddDate(1+retainYears, 0, -1))
		return err
	})
}

// cancelLock withdraws a proposed lock; any admin may.
func (h *Handler) cancelLock(w http.ResponseWriter, r *http.Request) {
	h.decideLock(w, r, "cancel the audited lock", func(tx pgx.Tx, start time.Time, _, _ int64) error {
		_, err := tx.Exec(r.Context(), `UPDATE fiscal_years SET status = 'OPEN', lock_proposed_by = NULL, lock_proposed_at = NULL,
			report_name = '', report_sha256 = '', report_uri = '' WHERE year_start = $1`, start)
		return err
	})
}
