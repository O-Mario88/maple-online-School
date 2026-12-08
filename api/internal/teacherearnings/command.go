package teacherearnings

import (
	"context"
	"log/slog"
	"net/http"
	"time"
	"unicode"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	commandPayoutsPath = "/api/v1/command/teacher-payouts/"
	platformAdminRole  = "admin"
	// shownDigits is how much of a payout destination Maple's staff see: enough to tell two numbers apart.
	shownDigits = 4
	maskDots    = "••••"
)

// CommandPayouts is Maple Command's view of teacher money: what Maple owes each teacher, what waits in
// escrow, and the withdrawals teachers made. Amounts are whole shillings.
type CommandPayouts struct {
	Currency string               `json:"currency"`
	Totals   CommandPayoutTotals  `json:"totals"`
	Teachers []CommandTeacherOwed `json:"teachers"`
	Payouts  []CommandPayout      `json:"payouts"`
}

type CommandPayoutTotals struct {
	OwedMinor    int64 `json:"owed_minor"`
	EscrowMinor  int64 `json:"escrow_minor"`
	PaidOutMinor int64 `json:"paid_out_minor"`
	TeachersOwed int64 `json:"teachers_owed"`
}

// CommandTeacherOwed is one teacher with earnings: earned (released from escrow) less paid out is owed.
type CommandTeacherOwed struct {
	Teacher      int64  `json:"teacher"`
	Name         string `json:"name"`
	EarnedMinor  int64  `json:"earned_minor"`
	EscrowMinor  int64  `json:"escrow_minor"`
	PaidOutMinor int64  `json:"paid_out_minor"`
	OwedMinor    int64  `json:"owed_minor"`
}

// CommandPayout is one withdrawal. The destination shows only its last digits.
type CommandPayout struct {
	ID          int64     `json:"id"`
	Teacher     int64     `json:"teacher"`
	Name        string    `json:"name"`
	Provider    string    `json:"provider"`
	Destination string    `json:"destination"`
	AmountMinor int64     `json:"amount_minor"`
	Status      string    `json:"status"`
	Reference   string    `json:"reference"`
	CreatedAt   time.Time `json:"created_at"`
}

func (h *Handler) commandPayouts(w http.ResponseWriter, r *http.Request) {
	if identity.UserFrom(r.Context()).Role != platformAdminRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only Maple's platform admins see teacher payouts.")
		return
	}
	out, err := h.buildCommandPayouts(r.Context())
	if err != nil {
		slog.Error("teacherearnings: command payouts", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not load teacher payouts.")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) buildCommandPayouts(ctx context.Context) (CommandPayouts, error) {
	q := dbgen.New(h.pool)
	totals, err := q.CommandTeacherTotals(ctx)
	if err != nil {
		return CommandPayouts{}, err
	}
	balances, err := q.CommandTeacherBalances(ctx)
	if err != nil {
		return CommandPayouts{}, err
	}
	payouts, err := q.CommandTeacherPayouts(ctx)
	if err != nil {
		return CommandPayouts{}, err
	}
	out := CommandPayouts{
		Currency: "UGX",
		Totals:   CommandPayoutTotals(totals),
		Teachers: make([]CommandTeacherOwed, 0, len(balances)),
		Payouts:  make([]CommandPayout, 0, len(payouts)),
	}
	for _, b := range balances {
		out.Teachers = append(out.Teachers, CommandTeacherOwed{
			Teacher: b.TeacherID, Name: b.FullName, EarnedMinor: b.EarnedMinor, EscrowMinor: b.EscrowMinor,
			PaidOutMinor: b.PaidOutMinor, OwedMinor: b.EarnedMinor - b.PaidOutMinor,
		})
	}
	for _, p := range payouts {
		out.Payouts = append(out.Payouts, CommandPayout{
			ID: p.ID, Teacher: p.TeacherID, Name: p.FullName, Provider: p.Provider, Destination: maskDestination(p.Destination),
			AmountMinor: p.AmountMinor, Status: p.Status, Reference: p.Reference, CreatedAt: p.CreatedAt.Time,
		})
	}
	return out, nil
}

// maskDestination keeps the last few letters or digits of a phone or account number.
func maskDestination(dest string) string {
	var kept []rune
	for _, c := range dest {
		if unicode.IsLetter(c) || unicode.IsDigit(c) {
			kept = append(kept, c)
		}
	}
	if len(kept) <= shownDigits {
		return maskDots
	}
	return maskDots + " " + string(kept[len(kept)-shownDigits:])
}
