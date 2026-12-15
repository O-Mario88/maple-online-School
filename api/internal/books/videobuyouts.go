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

// Work-for-hire lesson buyouts (Edwin's audit and WHT spec, 12 Dec 2026, section 4.2 D; phase 27h). One of Maple's
// admins records a buyout under its contract; it waits ("Awaiting 2nd") until another admin approves the bank
// transfer, which passes the teacher's tax gate, capitalises the cost in 1610, withholds by their verified profile
// and records the month's WHT row. The library is amortised over 36 months by ledger.AmortiseVideoLibrary.

const (
	videoBuyoutsPath    = "/api/v1/command/video-buyouts/"
	buyoutAwaiting      = "Awaiting 2nd"
	maxBuyoutTitle      = 160
	maxBuyoutContract   = 80
	maxBuyoutLessons    = 1000
	maxBankRef          = 80
	videoBuyoutsShown   = 200
	videoBuyoutKeyStart = "buyout:video:"
)

// VideoBuyout is a buyout as the register shows it, with its amortisation and book value so far.
type VideoBuyout struct {
	ID              int64      `json:"id"`
	TeacherID       int64      `json:"teacher_id"`
	Teacher         string     `json:"teacher"`
	Title           string     `json:"title"`
	Lessons         int32      `json:"lessons"`
	PricePerLesson  int64      `json:"price_per_lesson_ugx"`
	GrossUGX        int64      `json:"gross_ugx"`
	ContractRef     string     `json:"contract_ref"`
	Status          string     `json:"status"`
	RecordedBy      string     `json:"recorded_by"`
	RecordedAt      time.Time  `json:"recorded_at"`
	DecidedBy       *string    `json:"decided_by"`
	DecidedAt       *time.Time `json:"decided_at"`
	BankRef         string     `json:"bank_ref"`
	PaidOn          *string    `json:"paid_on"`
	EntryKey        *string    `json:"entry_key"`
	WHTUGX          int64      `json:"wht_ugx"`
	NetUGX          int64      `json:"net_ugx"`
	MonthsAmortised int        `json:"months_amortised"`
	AmortisedUGX    int64      `json:"amortised_ugx"`
	BookValueUGX    int64      `json:"book_value_ugx"`
}

// VideoLibraryTotals are the paid buyouts' cost, amortisation and book value.
type VideoLibraryTotals struct {
	CostUGX      int64 `json:"cost_ugx"`
	AmortisedUGX int64 `json:"amortised_ugx"`
	BookValueUGX int64 `json:"book_value_ugx"`
}

func (h *Handler) mountVideoBuyouts(r chi.Router) {
	r.Get(videoBuyoutsPath, h.videoBuyouts)
	r.Post(videoBuyoutsPath, h.recordVideoBuyout)
	r.Post(videoBuyoutsPath+"{id}/approve/", h.approveVideoBuyout)
	r.Post(videoBuyoutsPath+"{id}/reject/", h.rejectVideoBuyout)
}

const videoBuyoutSQL = `SELECT b.id, b.teacher_id, COALESCE(NULLIF(t.full_name, ''), t.email), b.title, b.lessons, b.price_per_lesson_ugx,
		b.gross_ugx, b.contract_ref, b.status, COALESCE(NULLIF(r.full_name, ''), r.email), b.recorded_at,
		COALESCE(NULLIF(d.full_name, ''), d.email), b.decided_at, b.bank_ref, to_char(b.paid_on, 'YYYY-MM-DD'), b.entry_key, b.wht_ugx,
		b.amortised_months
	FROM video_buyouts b
	JOIN accounts_user t ON t.id = b.teacher_id
	JOIN accounts_user r ON r.id = b.recorded_by
	LEFT JOIN accounts_user d ON d.id = b.decided_by`

// videoBuyoutsWhere reads the buyouts the condition picks, newest first.
func videoBuyoutsWhere(ctx context.Context, tx pgx.Tx, where string, args ...any) ([]VideoBuyout, error) {
	rows, err := tx.Query(ctx, videoBuyoutSQL+" "+where+" ORDER BY b.recorded_at DESC, b.id DESC", args...)
	if err != nil {
		return nil, fmt.Errorf("the video buyouts: %w", err)
	}
	defer rows.Close()
	out := []VideoBuyout{}
	for rows.Next() {
		var b VideoBuyout
		if err := rows.Scan(&b.ID, &b.TeacherID, &b.Teacher, &b.Title, &b.Lessons, &b.PricePerLesson, &b.GrossUGX, &b.ContractRef, &b.Status,
			&b.RecordedBy, &b.RecordedAt, &b.DecidedBy, &b.DecidedAt, &b.BankRef, &b.PaidOn, &b.EntryKey, &b.WHTUGX, &b.MonthsAmortised); err != nil {
			return nil, fmt.Errorf("the video buyouts: %w", err)
		}
		if b.Status == "Paid" {
			b.NetUGX = b.GrossUGX - b.WHTUGX
			for month := 1; month <= b.MonthsAmortised; month++ {
				b.AmortisedUGX += ledger.VideoAmortisationShare(b.GrossUGX, month)
			}
			b.BookValueUGX = b.GrossUGX - b.AmortisedUGX
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

// videoBuyout is one buyout as it now stands.
func videoBuyout(ctx context.Context, tx pgx.Tx, id int64) (VideoBuyout, error) {
	list, err := videoBuyoutsWhere(ctx, tx, "WHERE b.id = $1", id)
	if err != nil {
		return VideoBuyout{}, err
	}
	if len(list) == 0 {
		return VideoBuyout{}, refused{http.StatusNotFound, "not_found", "There is no such buyout."}
	}
	return list[0], nil
}

// videoBuyouts answers the latest buyouts and the whole library's cost, amortisation and book value.
func (h *Handler) videoBuyouts(w http.ResponseWriter, r *http.Request) {
	var list []VideoBuyout
	var totals VideoLibraryTotals
	var months []int64
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		list, err = videoBuyoutsWhere(r.Context(), tx, "WHERE b.id IN (SELECT id FROM video_buyouts ORDER BY recorded_at DESC, id DESC LIMIT $1)", videoBuyoutsShown)
		if err != nil {
			return err
		}
		rows, err := tx.Query(r.Context(), `SELECT gross_ugx, amortised_months FROM video_buyouts WHERE status = 'Paid'`)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var gross, done int64
			if err := rows.Scan(&gross, &done); err != nil {
				return err
			}
			totals.CostUGX += gross
			months = append(months, gross, done)
		}
		return rows.Err()
	})
	if err != nil {
		fail(w, "video buyouts", err)
		return
	}
	for i := 0; i+1 < len(months); i += 2 {
		for month := 1; month <= int(months[i+1]); month++ {
			totals.AmortisedUGX += ledger.VideoAmortisationShare(months[i], month)
		}
	}
	totals.BookValueUGX = totals.CostUGX - totals.AmortisedUGX
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"buyouts": list, "totals": totals})
}

// recordVideoBuyout records a buyout under its contract; it waits for a second admin to approve the transfer.
func (h *Handler) recordVideoBuyout(w http.ResponseWriter, r *http.Request) {
	var in struct {
		TeacherID      int64  `json:"teacher_id"`
		Title          string `json:"title"`
		Lessons        int32  `json:"lessons"`
		PricePerLesson int64  `json:"price_per_lesson_ugx"`
		ContractRef    string `json:"contract_ref"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter the teacher, the lessons, their price and the contract.")
		return
	}
	title, contract := strings.TrimSpace(in.Title), strings.TrimSpace(in.ContractRef)
	switch {
	case title == "" || len(title) > maxBuyoutTitle:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Name the lessons bought.")
		return
	case in.Lessons < 1 || in.Lessons > maxBuyoutLessons:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("Enter between 1 and %d lessons.", maxBuyoutLessons))
		return
	case in.PricePerLesson <= 0:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter the price of a lesson above zero.")
		return
	case contract == "" || len(contract) > maxBuyoutContract:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter the work-for-hire contract's reference.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var out VideoBuyout
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var teacher bool
		if err := tx.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM accounts_user WHERE id = $1 AND role = 'teacher')`, in.TeacherID).Scan(&teacher); err != nil {
			return err
		}
		if !teacher {
			return badRequest("Choose one of Maple's teachers.")
		}
		var id int64
		if err := tx.QueryRow(r.Context(), `INSERT INTO video_buyouts (teacher_id, title, lessons, price_per_lesson_ugx, contract_ref, recorded_by)
			VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`, in.TeacherID, title, in.Lessons, in.PricePerLesson, contract, me).Scan(&id); err != nil {
			return err
		}
		var err error
		out, err = videoBuyout(r.Context(), tx, id)
		return err
	})
	if err != nil {
		fail(w, "record video buyout", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"buyout": out})
}

// pendingBuyout is a buyout waiting for a second admin, locked for a decision.
type pendingBuyout struct {
	id, teacher, gross int64
}

// lockVideoBuyout locks a buyout waiting for a second admin, refusing the admin who recorded it.
func lockVideoBuyout(ctx context.Context, tx pgx.Tx, r *http.Request, me int64) (pendingBuyout, error) {
	var b pendingBuyout
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		return b, refused{http.StatusNotFound, "not_found", "There is no such buyout."}
	}
	var recorder int64
	var status string
	err = tx.QueryRow(ctx, `SELECT id, teacher_id, gross_ugx, recorded_by, status FROM video_buyouts WHERE id = $1 FOR UPDATE`, id).
		Scan(&b.id, &b.teacher, &b.gross, &recorder, &status)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return b, refused{http.StatusNotFound, "not_found", "There is no such buyout."}
	case err != nil:
		return b, err
	case status != buyoutAwaiting:
		return b, conflict("decided", "That buyout is already "+strings.ToLower(status)+".")
	case recorder == me:
		return b, refused{http.StatusForbidden, "own_request", "A second admin approves a buyout; you recorded this one."}
	}
	return b, nil
}

// approveVideoBuyout has a second admin approve the bank transfer for a buyout: it passes the teacher's tax gate,
// capitalises the cost and withholds by their verified profile.
func (h *Handler) approveVideoBuyout(w http.ResponseWriter, r *http.Request) {
	var in struct {
		BankRef string `json:"bank_ref"`
	}
	err := httpx.DecodeJSON(r, &in)
	bankRef := strings.TrimSpace(in.BankRef)
	if err != nil || bankRef == "" || len(bankRef) > maxBankRef {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter the bank transfer's reference.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	now := h.now()
	var out VideoBuyout
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		ctx := r.Context()
		b, err := lockVideoBuyout(ctx, tx, r, me)
		if err != nil {
			return err
		}
		if err := h.payVideoBuyout(ctx, tx, b, me, now, bankRef); err != nil {
			return err
		}
		out, err = videoBuyout(ctx, tx, b.id)
		return err
	})
	if err != nil {
		fail(w, "approve video buyout", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"buyout": out})
}

// payVideoBuyout posts an approved buyout (spec D) and its WHT ledger row, and marks it paid.
func (h *Handler) payVideoBuyout(ctx context.Context, tx pgx.Tx, b pendingBuyout, approver int64, now time.Time, bankRef string) error {
	if err := ledger.AuthorizeDisbursement(ctx, tx, b.teacher, now); err != nil {
		var name string
		_ = tx.QueryRow(ctx, `SELECT COALESCE(NULLIF(full_name, ''), email) FROM accounts_user WHERE id = $1`, b.teacher).Scan(&name)
		return disbursementRefused(name, err)
	}
	p, err := ledger.PolicyAt(ctx, tx, now)
	if err != nil {
		return fmt.Errorf("buyout rates: %w", err)
	}
	profile, err := ledger.TaxProfileOf(ctx, tx, b.teacher)
	if err != nil {
		return err
	}
	wht := p.WHTFor(profile, b.gross)
	key := videoBuyoutKeyStart + strconv.FormatInt(b.id, 10)
	if _, err := ledger.Post(ctx, tx, p.VideoBuyout(key, now, b.teacher, b.gross, ledger.OperatingBank, wht)); err != nil {
		return fmt.Errorf("ledger %s: %w", key, err)
	}
	if err := ledger.RecordWHT(ctx, tx, ledger.WHTRecord{Key: key, Teacher: b.teacher, PaidOn: now.In(eat), Profile: profile, Gross: b.gross, WHT: wht}); err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `UPDATE video_buyouts SET status = 'Paid', decided_by = $2, decided_at = $3, bank_ref = $4, paid_on = $5,
		entry_key = $6, wht_ugx = $7 WHERE id = $1`, b.id, approver, now, bankRef, h.today(), key, wht.Amount)
	return err
}

// rejectVideoBuyout has a second admin turn a buyout down; nothing is paid.
func (h *Handler) rejectVideoBuyout(w http.ResponseWriter, r *http.Request) {
	me := identity.UserFrom(r.Context()).ID
	var out VideoBuyout
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		b, err := lockVideoBuyout(r.Context(), tx, r, me)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(r.Context(), `UPDATE video_buyouts SET status = 'Rejected', decided_by = $2, decided_at = now() WHERE id = $1`, b.id, me); err != nil {
			return err
		}
		out, err = videoBuyout(r.Context(), tx, b.id)
		return err
	})
	if err != nil {
		fail(w, "reject video buyout", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"buyout": out})
}
