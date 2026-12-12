package books

// The payout runner: at each run's time it sends the transfers due through the payment provider. A transfer that
// fails is tried again later, waiting longer each time, and after its last try it waits for a person.

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// payoutRunBatch is how many due transfers one pass sends.
const payoutRunBatch = 100

// payoutMethodRail is the payment provider that sends a transfer, by the payout's method; a bank transfer is sent
// by Maple's bank and has its own reference.
var payoutMethodRail = map[string]string{"MoMo": "mtn_momo", "Mobile Money": "mtn_momo", "Stripe": "card"}

// send pays one transfer's amount (the teacher's payout net of withholding tax) and answers the payment's reference.
func (h *Handler) send(ctx context.Context, t dbgen.DuePayoutTransfersRow, amount int64) (string, error) {
	if t.Method == "Bank Transfer" {
		b := make([]byte, bankPayoutHexBytes)
		if _, err := rand.Read(b); err != nil {
			return "", fmt.Errorf("bank reference: %w", err)
		}
		return bankPayoutPrefix + strings.ToUpper(hex.EncodeToString(b)), nil
	}
	payer, ok := h.providers[payoutMethodRail[t.Method]].(finance.Payer)
	if !ok {
		return "", fmt.Errorf("%s payouts aren't connected", t.Method)
	}
	return payer.Payout(ctx, t.Destination, amount*accessMinorPerUGX, ugx)
}

// transferPayout is a transfer's payout to its teacher in Maple's ledger. A transfer without a teacher's request
// sends its whole amount and posts nothing.
func transferPayout(ctx context.Context, tx pgx.Tx, t dbgen.DuePayoutTransfersRow, at time.Time) (*teacherPayout, error) {
	if !t.RequestID.Valid {
		return nil, nil
	}
	var teacher int64
	if err := tx.QueryRow(ctx, `SELECT teacher_id FROM command_payout_requests WHERE id = $1`, t.RequestID.Int64).Scan(&teacher); err != nil {
		return nil, fmt.Errorf("the payout's teacher: %w", err)
	}
	p, err := newTeacherPayout(ctx, tx, "payout:"+t.Txn, teacher, t.AmountUgx, payoutMethodRail[t.Method], at)
	return &p, err
}

// RunDuePayouts sends every transfer due by now and answers how many went through. While the last daily treasury
// controls found a variance, payouts are frozen and nothing is sent: the transfers wait for the next run after a
// pass (docs/maple-wallet-ledger-spec.md, section 4).
func (h *Handler) RunDuePayouts(ctx context.Context, now time.Time) (int, error) {
	paid := 0
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		frozen, err := ledger.PayoutsFrozen(ctx, tx)
		if err != nil {
			return err
		}
		if frozen {
			slog.Warn("books: payouts are frozen until the treasury controls pass")
			return nil
		}
		q := dbgen.New(tx)
		due, err := q.DuePayoutTransfers(ctx, dbgen.DuePayoutTransfersParams{Now: stamp(now), Batch: payoutRunBatch})
		if err != nil {
			return fmt.Errorf("due transfers: %w", err)
		}
		for _, t := range due {
			payout, err := transferPayout(ctx, tx, t, now)
			if err != nil {
				return err
			}
			if payout != nil {
				if err := ledger.AuthorizeDisbursement(ctx, tx, payout.teacher, now); err != nil {
					if !taxGateRefusal(err) {
						return err
					}
					// The transfer stays due and goes on the first run after the teacher's profile is verified.
					slog.Warn("books: payout waits for the teacher's tax profile", "txn", t.Txn, "teacher", payout.teacher, "reason", err)
					continue
				}
			}
			amount := t.AmountUgx
			if payout != nil {
				amount = payout.net
			}
			ref, sendErr := h.send(ctx, t, amount)
			if sendErr != nil {
				slog.Warn("books: payout transfer failed", "txn", t.Txn, "err", sendErr)
				attempts := t.Attempts + 1
				status, next := transferRetrying, now.Add(retryWait(attempts))
				if attempts >= MaxPayoutAttempts {
					status, next = transferManual, now
				}
				if err := q.SetPayoutTransferRetry(ctx, dbgen.SetPayoutTransferRetryParams{ID: t.ID, Status: status, Attempts: attempts, RunAt: stamp(next)}); err != nil {
					return err
				}
				continue
			}
			if err := q.CompletePayoutTransfer(ctx, dbgen.CompletePayoutTransferParams{ID: t.ID, ProviderRef: ref, Now: stamp(now)}); err != nil {
				return err
			}
			if payout != nil {
				if err := payout.post(ctx, tx); err != nil {
					return err
				}
			}
			if t.RequestID.Valid {
				if err := q.MarkPayoutDisbursed(ctx, t.RequestID.Int64); err != nil {
					return err
				}
			}
			paid++
		}
		return nil
	})
	return paid, err
}

// RunPayouts sends the transfers due every so often until ctx ends.
func (h *Handler) RunPayouts(ctx context.Context, every time.Duration) {
	tick := time.NewTicker(every)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			if n, err := h.RunDuePayouts(ctx, h.now()); err != nil {
				slog.Error("books: payout run", "err", err)
			} else if n > 0 {
				slog.Info("books: payout run", "paid", n)
			}
		}
	}
}

// taxGateRefusal is whether the disbursement gate refused a payout for the teacher's tax profile.
func taxGateRefusal(err error) bool {
	return errors.Is(err, ledger.ErrNoTaxProfile) || errors.Is(err, ledger.ErrTaxProfileUnverified) || errors.Is(err, ledger.ErrExemptionExpired)
}
