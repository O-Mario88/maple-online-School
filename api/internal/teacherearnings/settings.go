package teacherearnings

// A teacher's own Earnings settings (Edwin, 17 Dec 2026): the term earnings goal the page measures them against, and
// the three payout preferences. Auto-Withdraw asks Maple to pay out everything available to the primary payout
// method each Friday (Kampala time), once; the request waits for Maple's approval like any other withdrawal.

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	settingsPath = "/api/v1/teacher/earnings/settings/"
	// maxTargetMinor bounds a term goal (UGX 100 billion).
	maxTargetMinor = 100_000_000_000
	// payoutNoteKind is the inbox kind of a teacher's payout notes.
	payoutNoteKind = "teacher_payout"
)

type Settings struct {
	TermTargetMinor *int64 `json:"term_target_minor"`
	AutoWithdraw    bool   `json:"auto_withdraw"`
	PayoutAlerts    bool   `json:"payout_alerts"`
	EscrowAlerts    bool   `json:"escrow_alerts"`
}

// SettingsInput changes only what it names; a goal of 0 clears it.
type SettingsInput struct {
	TermTargetMinor *int64 `json:"term_target_minor"`
	AutoWithdraw    *bool  `json:"auto_withdraw"`
	PayoutAlerts    *bool  `json:"payout_alerts"`
	EscrowAlerts    *bool  `json:"escrow_alerts"`
}

func (h *Handler) settingsOf(ctx context.Context, teacher int64) (Settings, error) {
	s := Settings{PayoutAlerts: true, EscrowAlerts: true}
	err := h.pool.QueryRow(ctx, `SELECT term_target_minor, auto_withdraw, payout_alerts, escrow_alerts
		FROM teacher_earnings_settings WHERE teacher_id = $1`, teacher).Scan(&s.TermTargetMinor, &s.AutoWithdraw, &s.PayoutAlerts, &s.EscrowAlerts)
	if errors.Is(err, pgx.ErrNoRows) {
		return s, nil
	}
	if err != nil {
		return Settings{}, fmt.Errorf("earnings settings: %w", err)
	}
	return s, nil
}

func (h *Handler) putSettings(w http.ResponseWriter, r *http.Request) {
	var in SettingsInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the settings to change.")
		return
	}
	if t := in.TermTargetMinor; t != nil && (*t < 0 || *t > maxTargetMinor) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_target", "Enter a term goal above zero, or 0 to clear it.")
		return
	}
	user := identity.UserFrom(r.Context())
	clear := in.TermTargetMinor != nil && *in.TermTargetMinor == 0
	_, err := h.pool.Exec(r.Context(), `
		INSERT INTO teacher_earnings_settings (teacher_id, term_target_minor, auto_withdraw, payout_alerts, escrow_alerts)
		VALUES ($1, nullif($2::bigint, 0), coalesce($3, false), coalesce($4, true), coalesce($5, true))
		ON CONFLICT (teacher_id) DO UPDATE SET
		  term_target_minor = CASE WHEN $6 THEN NULL ELSE coalesce(nullif($2::bigint, 0), teacher_earnings_settings.term_target_minor) END,
		  auto_withdraw = coalesce($3, teacher_earnings_settings.auto_withdraw),
		  payout_alerts = coalesce($4, teacher_earnings_settings.payout_alerts),
		  escrow_alerts = coalesce($5, teacher_earnings_settings.escrow_alerts),
		  updated_at = now()`,
		user.ID, in.TermTargetMinor, in.AutoWithdraw, in.PayoutAlerts, in.EscrowAlerts, clear)
	if err != nil {
		slog.Error("teacherearnings: save settings", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not save your earnings settings.")
		return
	}
	s, err := h.settingsOf(r.Context(), user.ID)
	if err != nil {
		slog.Error("teacherearnings: read settings", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not read your earnings settings.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, s)
}

// AutoWithdraw asks, on a Friday in Kampala, for each teacher with Auto-Withdraw on and not yet asked for today, to
// be paid everything available to their primary payout method. A teacher with nothing available, no payout method
// or payouts on hold is passed over until next Friday.
func (h *Handler) AutoWithdraw(ctx context.Context, now time.Time) error {
	local := now.In(kampala)
	if local.Weekday() != time.Friday {
		return nil
	}
	today := local.Format(time.DateOnly)
	rows, err := h.pool.Query(ctx, `SELECT teacher_id FROM teacher_earnings_settings
		WHERE auto_withdraw AND (last_auto_withdraw_on IS NULL OR last_auto_withdraw_on < $1::date)`, today)
	if err != nil {
		return fmt.Errorf("auto-withdraw teachers: %w", err)
	}
	teachers, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return fmt.Errorf("auto-withdraw teacher: %w", err)
	}
	for _, teacher := range teachers {
		if err := h.autoWithdrawOne(ctx, teacher, today, now); err != nil {
			slog.Error("teacherearnings: auto-withdraw", "teacher", teacher, "err", err)
		}
	}
	return nil
}

func (h *Handler) autoWithdrawOne(ctx context.Context, teacher int64, today string, now time.Time) error {
	return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var alerts bool
		err := tx.QueryRow(ctx, `UPDATE teacher_earnings_settings SET last_auto_withdraw_on = $2::date
			WHERE teacher_id = $1 AND auto_withdraw AND (last_auto_withdraw_on IS NULL OR last_auto_withdraw_on < $2::date)
			RETURNING payout_alerts`, teacher, today).Scan(&alerts)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil // another pass took it
		}
		if err != nil {
			return fmt.Errorf("claim: %w", err)
		}
		q := dbgen.New(tx)
		methods, err := q.ListTeacherPayoutMethods(ctx, teacher)
		if err != nil || len(methods) == 0 {
			return err
		}
		held, err := q.TeacherPayableHoldback(ctx, teacher)
		if err != nil {
			return fmt.Errorf("held back: %w", err)
		}
		avail, err := available(ctx, q, tx, teacher, held)
		if err != nil || avail <= 0 || held.Hold != "" {
			return err
		}
		req, err := requestWithdrawal(ctx, tx, teacher, avail, methods[0].ID, now)
		var refusal withdrawRefused
		if errors.As(err, &refusal) {
			return nil
		}
		if err != nil {
			return err
		}
		if !alerts {
			return nil
		}
		return inbox.Notify(ctx, q, teacher, inbox.Note{Kind: payoutNoteKind, Title: "Friday withdrawal requested",
			Body: fmt.Sprintf("Auto-Withdraw asked Maple to pay UGX %s to %s (%s). Maple pays it once approved.",
				grouped(req.AmountMinor), methods[0].Label, req.Reference), Link: "/teach/earnings"})
	})
}

// RunAutoWithdraw runs Auto-Withdraw every so often until ctx ends.
func (h *Handler) RunAutoWithdraw(ctx context.Context, every time.Duration) {
	tick := time.NewTicker(every)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			if err := h.AutoWithdraw(ctx, time.Now()); err != nil {
				slog.Error("teacherearnings: auto-withdraw pass", "err", err)
			}
		}
	}
}

// grouped writes an amount with thousands separators (600000 → 600,000).
func grouped(n int64) string {
	s := fmt.Sprint(n)
	out := make([]byte, 0, len(s)+len(s)/3)
	for i := range len(s) {
		if i > 0 && (len(s)-i)%3 == 0 && s[i-1] != '-' {
			out = append(out, ',')
		}
		out = append(out, s[i])
	}
	return string(out)
}
