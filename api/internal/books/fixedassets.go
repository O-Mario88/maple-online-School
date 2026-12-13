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

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// Maple's fixed asset register (Edwin, 12 Dec 2026 18:34Z; the audit and tax spec, section 6.3). One admin proposes
// equipment from a paid bill with its tax class and book life; another approves it, which capitalises the bill's
// cost (ledger.CapitaliseFixedAsset), or rejects it. The register shows each asset's depreciation and book value,
// and the year's wear-and-tear pools.

const (
	fixedAssetsPath    = "/api/v1/command/fixed-assets/"
	maxAssetText       = 160
	minBookLifeMonths  = 12
	maxBookLifeMonths  = 600
	fixedAssetsShown   = 500
	assetDateLayoutMsg = "Give the date it came into use as YYYY-MM-DD, not after today."
)

type FixedAsset struct {
	ID                int64      `json:"id"`
	ExpenseRef        string     `json:"expense_ref"`
	Vendor            string     `json:"vendor"`
	Description       string     `json:"description"`
	TaxClass          int        `json:"tax_class"`
	CostUGX           int64      `json:"cost_ugx"`
	BookLifeMonths    int        `json:"book_life_months"`
	InUseOn           string     `json:"in_use_on"`
	Status            string     `json:"status"`
	ProposedBy        string     `json:"proposed_by"`
	ProposedAt        time.Time  `json:"proposed_at"`
	ApprovedBy        *string    `json:"approved_by"`
	ApprovedAt        *time.Time `json:"approved_at"`
	Note              string     `json:"note"`
	EntryKey          *string    `json:"entry_key"`
	DepreciatedMonths int        `json:"depreciated_months"`
	DepreciationUGX   int64      `json:"depreciation_ugx"`
	BookValueUGX      int64      `json:"book_value_ugx"`
	// Disposal is the asset's latest disposal proposed, approved or rejected, if any.
	Disposal *AssetDisposal `json:"disposal"`
}

type AssetDisposal struct {
	ID          int64      `json:"id"`
	DisposedOn  string     `json:"disposed_on"`
	ProceedsUGX int64      `json:"proceeds_ugx"`
	Reason      string     `json:"reason"`
	Status      string     `json:"status"`
	ProposedBy  string     `json:"proposed_by"`
	ProposedAt  time.Time  `json:"proposed_at"`
	DecidedBy   *string    `json:"decided_by"`
	DecidedAt   *time.Time `json:"decided_at"`
	Note        string     `json:"note"`
	EntryKey    *string    `json:"entry_key"`
}

type FixedAssetTotals struct {
	CostUGX         int64 `json:"cost_ugx"`
	DepreciationUGX int64 `json:"depreciation_ugx"`
	BookValueUGX    int64 `json:"book_value_ugx"`
}

func (h *Handler) mountFixedAssets(r chi.Router) {
	r.Get(fixedAssetsPath, h.fixedAssets)
	r.Post(fixedAssetsPath, h.proposeFixedAsset)
	r.Post(fixedAssetsPath+"{id}/approve/", h.approveFixedAsset)
	r.Post(fixedAssetsPath+"{id}/reject/", h.rejectFixedAsset)
	r.Post(fixedAssetsPath+"{id}/disposals/", h.proposeDisposal)
	r.Post(fixedAssetsPath+"disposals/{id}/approve/", h.approveDisposal)
	r.Post(fixedAssetsPath+"disposals/{id}/reject/", h.rejectDisposal)
}

const fixedAssetSQL = `SELECT a.id, x.ref, x.vendor, a.description, a.tax_class, a.cost_ugx, a.book_life_months, to_char(a.in_use_on, 'YYYY-MM-DD'),
		a.status, COALESCE(NULLIF(p.full_name, ''), p.email), a.proposed_at, COALESCE(NULLIF(d.full_name, ''), d.email), a.approved_at,
		a.decision_note, a.entry_key, a.depreciated_months,
		z.id, to_char(z.disposed_on, 'YYYY-MM-DD'), z.proceeds_ugx, z.reason, z.status, COALESCE(NULLIF(zp.full_name, ''), zp.email), z.proposed_at,
		COALESCE(NULLIF(zd.full_name, ''), zd.email), z.decided_at, z.note, z.entry_key
	FROM fixed_assets a JOIN maple_expenses x ON x.id = a.expense_id
	JOIN accounts_user p ON p.id = a.proposed_by LEFT JOIN accounts_user d ON d.id = a.approved_by
	LEFT JOIN LATERAL (SELECT * FROM asset_disposals WHERE asset_id = a.id ORDER BY id DESC LIMIT 1) z ON true
	LEFT JOIN accounts_user zp ON zp.id = z.proposed_by LEFT JOIN accounts_user zd ON zd.id = z.decided_by`

func fixedAssetsWhere(ctx context.Context, tx pgx.Tx, where string, args ...any) ([]FixedAsset, error) {
	rows, err := tx.Query(ctx, fixedAssetSQL+" "+where, args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (a FixedAsset, err error) {
		var z struct {
			id                             *int64
			disposedOn, reason, status, by *string
			proceeds                       *int64
			proposedAt                     *time.Time
			note                           *string
			d                              AssetDisposal
		}
		err = r.Scan(&a.ID, &a.ExpenseRef, &a.Vendor, &a.Description, &a.TaxClass, &a.CostUGX, &a.BookLifeMonths, &a.InUseOn, &a.Status,
			&a.ProposedBy, &a.ProposedAt, &a.ApprovedBy, &a.ApprovedAt, &a.Note, &a.EntryKey, &a.DepreciatedMonths,
			&z.id, &z.disposedOn, &z.proceeds, &z.reason, &z.status, &z.by, &z.proposedAt, &z.d.DecidedBy, &z.d.DecidedAt, &z.note, &z.d.EntryKey)
		if err != nil {
			return
		}
		if z.id != nil {
			d := z.d
			d.ID, d.DisposedOn, d.ProceedsUGX, d.Reason, d.Status, d.ProposedBy, d.ProposedAt, d.Note =
				*z.id, *z.disposedOn, *z.proceeds, *z.reason, *z.status, *z.by, *z.proposedAt, *z.note
			a.Disposal = &d
		}
		a.DepreciationUGX = ledger.DepreciatedUGX(a.CostUGX, a.BookLifeMonths, a.DepreciatedMonths)
		if a.Status == "Active" {
			a.BookValueUGX = a.CostUGX - a.DepreciationUGX
		}
		return
	})
}

func fixedAsset(ctx context.Context, tx pgx.Tx, id int64) (FixedAsset, error) {
	list, err := fixedAssetsWhere(ctx, tx, "WHERE a.id = $1", id)
	if err != nil {
		return FixedAsset{}, err
	}
	if len(list) == 0 {
		return FixedAsset{}, refused{http.StatusNotFound, "not_found", "There is no such asset."}
	}
	return list[0], nil
}

// fixedAssets answers the register, newest first, with its totals and this fiscal year's wear-and-tear pools so far.
func (h *Handler) fixedAssets(w http.ResponseWriter, r *http.Request) {
	today := h.today()
	var out struct {
		Assets []FixedAsset      `json:"assets"`
		Totals FixedAssetTotals  `json:"totals"`
		Pools  []ledger.PoolYear `json:"pools"`
		Year   string            `json:"fiscal_year"`
	}
	out.Year = ledger.FiscalYear(today)
	start, _ := ledger.FiscalYearStart(out.Year)
	through := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, 1, -1)
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		if out.Assets, err = fixedAssetsWhere(r.Context(), tx, "ORDER BY a.proposed_at DESC, a.id DESC LIMIT $1", fixedAssetsShown); err != nil {
			return err
		}
		out.Pools, err = ledger.TaxPools(r.Context(), tx, start, through, "")
		return err
	})
	if err != nil {
		fail(w, "list fixed assets", err)
		return
	}
	for _, a := range out.Assets {
		if a.Status == "Active" {
			out.Totals.CostUGX += a.CostUGX
			out.Totals.DepreciationUGX += a.DepreciationUGX
			out.Totals.BookValueUGX += a.BookValueUGX
		}
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

type assetProposal struct {
	ExpenseRef     string `json:"expense_ref"`
	Description    string `json:"description"`
	TaxClass       int    `json:"tax_class"`
	BookLifeMonths int    `json:"book_life_months"`
	InUseOn        string `json:"in_use_on"`
}

func (in assetProposal) check(today time.Time) (time.Time, string) {
	inUse, err := time.Parse(time.DateOnly, in.InUseOn)
	switch {
	case in.Description == "" || len(in.Description) > maxAssetText:
		return inUse, "Describe the equipment in under 160 characters."
	case ledger.WearAndTearRateBP(in.TaxClass) == 0:
		return inUse, "The tax class is 1 (computers), 2 (farming, manufacturing or mining machinery) or 3 (everything else)."
	case in.BookLifeMonths < minBookLifeMonths || in.BookLifeMonths > maxBookLifeMonths:
		return inUse, "Give a book life from 12 to 600 months."
	case err != nil || inUse.After(today):
		return inUse, assetDateLayoutMsg
	}
	return inUse, ""
}

// proposeFixedAsset has an admin put a paid bill's equipment on the register, waiting for a second admin.
func (h *Handler) proposeFixedAsset(w http.ResponseWriter, r *http.Request) {
	var in assetProposal
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the equipment's details.")
		return
	}
	in.ExpenseRef, in.Description = strings.TrimSpace(in.ExpenseRef), strings.TrimSpace(in.Description)
	inUse, msg := in.check(h.today())
	if msg != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", msg)
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var out FixedAsset
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var expense, amount int64
		var status string
		var registered bool
		err := tx.QueryRow(r.Context(), `SELECT x.id, x.amount_ugx, x.status, EXISTS (SELECT 1 FROM fixed_assets a WHERE a.expense_id = x.id)
			FROM maple_expenses x WHERE x.ref = $1 FOR UPDATE`, in.ExpenseRef).Scan(&expense, &amount, &status, &registered)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			return refused{http.StatusNotFound, "not_found", "There is no such bill."}
		case err != nil:
			return err
		case status != "paid":
			return conflict("bill_unpaid", "Only a paid bill's equipment goes on the register.")
		case registered:
			return conflict("registered", "That bill's equipment is on the register already.")
		}
		var id int64
		if err := tx.QueryRow(r.Context(), `INSERT INTO fixed_assets (expense_id, description, tax_class, cost_ugx, book_life_months, in_use_on, proposed_by)
			VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, expense, in.Description, in.TaxClass, amount, in.BookLifeMonths, inUse, me).Scan(&id); err != nil {
			return err
		}
		out, err = fixedAsset(r.Context(), tx, id)
		return err
	})
	if err != nil {
		fail(w, "propose a fixed asset", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

// decideFixedAsset locks a proposed asset for a decision by an admin other than its proposer, applies it and answers
// the asset.
func (h *Handler) decideFixedAsset(w http.ResponseWriter, r *http.Request, what string, apply func(tx pgx.Tx, id, me int64) error) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There is no such asset.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var out FixedAsset
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var proposer int64
		var status string
		err := tx.QueryRow(r.Context(), `SELECT proposed_by, status FROM fixed_assets WHERE id = $1 FOR UPDATE`, id).Scan(&proposer, &status)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			return refused{http.StatusNotFound, "not_found", "There is no such asset."}
		case err != nil:
			return err
		case status != "Proposed":
			return conflict("decided", "That asset is already "+strings.ToLower(status)+".")
		case proposer == me:
			return refused{http.StatusForbidden, "own_request", "A second admin decides on equipment; you proposed this one."}
		}
		if err := apply(tx, id, me); err != nil {
			return err
		}
		out, err = fixedAsset(r.Context(), tx, id)
		return err
	})
	if err != nil {
		fail(w, what, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) approveFixedAsset(w http.ResponseWriter, r *http.Request) {
	h.decideFixedAsset(w, r, "approve a fixed asset", func(tx pgx.Tx, id, me int64) error {
		err := ledger.CapitaliseFixedAsset(r.Context(), tx, id, me, h.today())
		if errors.Is(err, ledger.ErrAssetBillUnpaid) {
			return conflict("bill_unpaid", "Only a paid bill's equipment goes on the register.")
		}
		return err
	})
}

func (h *Handler) rejectFixedAsset(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Reason string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || strings.TrimSpace(in.Reason) == "" || len(in.Reason) > maxReason {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the reason in under 300 characters.")
		return
	}
	h.decideFixedAsset(w, r, "reject a fixed asset", func(tx pgx.Tx, id, me int64) error {
		_, err := tx.Exec(r.Context(), `UPDATE fixed_assets SET status = 'Rejected', approved_by = $2, approved_at = now(), decision_note = $3
			WHERE id = $1`, id, me, strings.TrimSpace(in.Reason))
		if err != nil {
			return fmt.Errorf("rejecting asset %d: %w", id, err)
		}
		return nil
	})
}

type disposalProposal struct {
	DisposedOn  string `json:"disposed_on"`
	ProceedsUGX int64  `json:"proceeds_ugx"`
	Reason      string `json:"reason"`
}

// proposeDisposal has an admin propose selling or scrapping equipment in use, waiting for a second admin.
func (h *Handler) proposeDisposal(w http.ResponseWriter, r *http.Request) {
	var in disposalProposal
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the disposal's details.")
		return
	}
	in.Reason = strings.TrimSpace(in.Reason)
	on, err := time.Parse(time.DateOnly, in.DisposedOn)
	switch {
	case err != nil || on.After(h.today()):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the date it was sold or scrapped as YYYY-MM-DD, not after today.")
		return
	case in.ProceedsUGX < 0:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the proceeds in shillings, 0 when it was scrapped.")
		return
	case in.Reason == "" || len(in.Reason) > maxReason:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the reason in under 300 characters.")
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There is no such asset.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var out FixedAsset
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var status string
		var inUse time.Time
		var life, depreciated int
		var open bool
		err := tx.QueryRow(r.Context(), `SELECT status, in_use_on, book_life_months, depreciated_months,
				EXISTS (SELECT 1 FROM asset_disposals WHERE asset_id = $1 AND status IN ('Proposed', 'Approved'))
			FROM fixed_assets WHERE id = $1 FOR UPDATE`, id).Scan(&status, &inUse, &life, &depreciated, &open)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			return refused{http.StatusNotFound, "not_found", "There is no such asset."}
		case err != nil:
			return err
		case on.Before(inUse):
			return refused{http.StatusBadRequest, "invalid", "It can't be disposed of before it came into use."}
		case open:
			return conflict("disposal_open", "That equipment's disposal is waiting or done already.")
		case status != "Active":
			return conflict("not_active", "Only equipment in use can be disposed of.")
		case min(ledger.MonthsInUse(inUse, on), life) < depreciated:
			return conflict("too_late", "It has been depreciated past that date; give a later date.")
		}
		if _, err := tx.Exec(r.Context(), `INSERT INTO asset_disposals (asset_id, disposed_on, proceeds_ugx, reason, proposed_by)
			VALUES ($1, $2, $3, $4, $5)`, id, on, in.ProceedsUGX, in.Reason, me); err != nil {
			return err
		}
		out, err = fixedAsset(r.Context(), tx, id)
		return err
	})
	if err != nil {
		fail(w, "propose a disposal", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

// decideDisposal locks a proposed disposal for a decision by an admin other than its proposer, applies it and
// answers the asset.
func (h *Handler) decideDisposal(w http.ResponseWriter, r *http.Request, what string, apply func(tx pgx.Tx, id, me int64) error) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There is no such disposal.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var out FixedAsset
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var asset, proposer int64
		var status string
		err := tx.QueryRow(r.Context(), `SELECT asset_id, proposed_by, status FROM asset_disposals WHERE id = $1 FOR UPDATE`, id).
			Scan(&asset, &proposer, &status)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			return refused{http.StatusNotFound, "not_found", "There is no such disposal."}
		case err != nil:
			return err
		case status != "Proposed":
			return conflict("decided", "That disposal is already "+strings.ToLower(status)+".")
		case proposer == me:
			return refused{http.StatusForbidden, "own_request", "A second admin decides on a disposal; you proposed this one."}
		}
		if err := apply(tx, id, me); err != nil {
			return err
		}
		out, err = fixedAsset(r.Context(), tx, asset)
		return err
	})
	if err != nil {
		fail(w, what, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) approveDisposal(w http.ResponseWriter, r *http.Request) {
	h.decideDisposal(w, r, "approve a disposal", func(tx pgx.Tx, id, me int64) error {
		err := ledger.DisposeFixedAsset(r.Context(), tx, id, me, h.today())
		switch {
		case errors.Is(err, ledger.ErrAssetNotActive):
			return conflict("not_active", "Only equipment in use can be disposed of.")
		case errors.Is(err, ledger.ErrDisposalBeforeDepreciation):
			return conflict("too_late", "It has been depreciated past the disposal's date; reject it and propose a later date.")
		}
		return err
	})
}

func (h *Handler) rejectDisposal(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Reason string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || strings.TrimSpace(in.Reason) == "" || len(in.Reason) > maxReason {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the reason in under 300 characters.")
		return
	}
	h.decideDisposal(w, r, "reject a disposal", func(tx pgx.Tx, id, me int64) error {
		_, err := tx.Exec(r.Context(), `UPDATE asset_disposals SET status = 'Rejected', decided_by = $2, decided_at = now(), note = $3
			WHERE id = $1`, id, me, strings.TrimSpace(in.Reason))
		if err != nil {
			return fmt.Errorf("rejecting disposal %d: %w", id, err)
		}
		return nil
	})
}
