package schoolbooks

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Maker-checker (spec part O §63): with an approval threshold set, an entry at or above it is posted only once
// someone other than its writer approves it, and no one approves a bill they raised. A reversal undoes an entry
// that was already checked, so it posts without a second approval.

const (
	minRejection = 5
	maxRejection = 300
	// maxThresholdMinor keeps the threshold within what one line may hold.
	maxThresholdMinor = maxLineMinor
)

type approvalOut struct {
	// Needed is true while the entry is a draft at or above the school's threshold.
	Needed     bool       `json:"needed"`
	ApprovedBy string     `json:"approved_by"`
	ApprovedAt *time.Time `json:"approved_at"`
	RejectedBy string     `json:"rejected_by"`
	Rejection  string     `json:"rejection"`
}

// threshold answers the school's approval threshold, if it has one.
func threshold(ctx context.Context, q *dbgen.Queries, school int64) (int64, bool, error) {
	t, err := q.FinanceSettings(ctx, school)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, false, nil
	}
	if err != nil {
		return 0, false, fmt.Errorf("finance settings: %w", err)
	}
	return t.Int64, t.Valid, nil
}

// above reports whether an amount needs approval under the school's threshold.
func above(amount, limit int64, set bool) bool { return set && amount >= limit }

// entryDebits totals a draft's debits, the amount its approval is judged on.
func entryDebits(ctx context.Context, q *dbgen.Queries, id int64) (int64, error) {
	lines, err := q.ManualEntryLines(ctx, id)
	if err != nil {
		return 0, fmt.Errorf("lines: %w", err)
	}
	var total int64
	for _, l := range lines {
		total += l.DebitMinor
	}
	return total, nil
}

// needsApproval answers the refusal for posting an entry that still needs approving, if it does.
func needsApproval(ctx context.Context, q *dbgen.Queries, school int64, e dbgen.LockManualEntryRow) (string, error) {
	limit, set, err := threshold(ctx, q, school)
	if err != nil || !set || e.ApprovedBy.Valid {
		return "", err
	}
	total, err := entryDebits(ctx, q, e.ID)
	if err != nil || !above(total, limit, set) {
		return "", err
	}
	return number(e.Number) + " is at or above the school's approval threshold and needs approving before it is posted.", nil
}

func (h *Handler) settings(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	h.writeSettings(w, r, school)
}

func (h *Handler) writeSettings(w http.ResponseWriter, r *http.Request, school int64) {
	limit, set, err := threshold(r.Context(), h.q, school)
	if err != nil {
		serverError(w, "settings", err)
		return
	}
	var out *int64
	if set {
		out = &limit
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"approval_threshold_minor": out})
}

// setSettings sets or clears the approval threshold.
func (h *Handler) setSettings(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Policies)
	if !ok {
		return
	}
	var in struct {
		Threshold *int64 `json:"approval_threshold_minor"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the approval threshold, or null to turn approvals off.")
		return
	}
	limit := pgtype.Int8{}
	if in.Threshold != nil {
		if *in.Threshold <= 0 || *in.Threshold > maxThresholdMinor {
			badRequest(w, "The approval threshold is an amount above zero.")
			return
		}
		limit = pgtype.Int8{Int64: *in.Threshold, Valid: true}
	}
	was, wasSet, err := threshold(r.Context(), h.q, school)
	if err != nil {
		serverError(w, "settings", err)
		return
	}
	if err := h.q.SetFinanceSettings(r.Context(), dbgen.SetFinanceSettingsParams{SchoolID: school, ApprovalThresholdMinor: limit, UpdatedBy: actor(r)}); err != nil {
		serverError(w, "set settings", err)
		return
	}
	before := map[string]any{"approval_threshold_minor": nil}
	if wasSet {
		before["approval_threshold_minor"] = was
	}
	h.record(r, school, "settings_changed", "settings", 0, "", before, map[string]any{"approval_threshold_minor": in.Threshold})
	h.writeSettings(w, r, school)
}

// checkEntry runs one approval step on a draft the signed-in person didn't write.
func (h *Handler) checkStep(w http.ResponseWriter, r *http.Request, action string, step func(q *dbgen.Queries, e dbgen.LockManualEntryRow) error) {
	school, ok := h.finance(w, r, finaccess.Approve)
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
		if e.CreatedBy == actor(r) {
			return "Someone other than the entry's writer approves it.", http.StatusForbidden, nil
		}
		return "", 0, step(q, e)
	})
	h.answer(w, r, school, id, http.StatusOK, refusal, status, err, action, nil)
}

func (h *Handler) approveEntry(w http.ResponseWriter, r *http.Request) {
	h.checkStep(w, r, "entry_approved", func(q *dbgen.Queries, e dbgen.LockManualEntryRow) error {
		return q.ApproveManualEntry(r.Context(), dbgen.ApproveManualEntryParams{By: actor(r), ID: e.ID})
	})
}

func (h *Handler) rejectEntry(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Reason string `json:"reason"`
	}
	_ = httpx.DecodeJSON(r, &in)
	reason := strings.TrimSpace(in.Reason)
	if n := len([]rune(reason)); n < minRejection || n > maxRejection {
		badRequest(w, "Say why the entry is sent back, in 5 to 300 characters.")
		return
	}
	h.checkStep(w, r, "entry_rejected", func(q *dbgen.Queries, e dbgen.LockManualEntryRow) error {
		return q.RejectManualEntry(r.Context(), dbgen.RejectManualEntryParams{By: actor(r), Reason: reason, ID: e.ID})
	})
}
