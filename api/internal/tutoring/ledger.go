package tutoring

import (
	"context"
	"fmt"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Tutoring in Maple's ledger (phase 23c, Flow D): a payment is held in escrow when it arrives, split between the
// tutor's payable and Maple's commission once the session has been delivered, or returned from escrow when it is
// refunded. Maple acts as the tutor's agent, so only its commission is revenue.

const (
	ledgerSource    = "tutoring_booking"
	deliveryBatch   = 200
	ledgerCurrency  = "UGX"
	ledgerKeyPrefix = "tutoring:"
)

// tutoringMoney is a succeeded tutoring payment as the ledger sees it.
type tutoringMoney struct {
	payment, booking int64
	method           string
	gross            int64
	settled          time.Time
}

func (m tutoringMoney) key() string { return ledgerKeyPrefix + strconv.FormatInt(m.payment, 10) }

// receipt is the payment's gross, the provider's fee under the rates in force when it was paid, and the account
// the money landed in.
func (m tutoringMoney) receipt(ctx context.Context, tx pgx.Tx) (ledger.Policy, ledger.Receipt, error) {
	clearing, ok := ledger.ClearingFor(m.method)
	if !ok {
		return ledger.Policy{}, ledger.Receipt{}, fmt.Errorf("tutoring payment %d: unknown method %q", m.payment, m.method)
	}
	p, err := ledger.PolicyAt(ctx, tx, m.settled)
	if err != nil {
		return ledger.Policy{}, ledger.Receipt{}, err
	}
	return p, ledger.Receipt{Gross: m.gross, Fee: p.GatewayFee(m.gross, clearing), Clearing: clearing}, nil
}

func (m tutoringMoney) post(ctx context.Context, tx pgx.Tx, e ledger.Entry) (bool, error) {
	e.SourceType, e.SourceID = ledgerSource, strconv.FormatInt(m.booking, 10)
	e = e.WithProvider(ledger.ProviderFor(m.method))
	posted, err := ledger.Post(ctx, tx, e)
	if err != nil {
		return false, fmt.Errorf("ledger %s: %w", e.Key, err)
	}
	return posted.Created, nil
}

// postPaid holds a payment in escrow. Posting it again changes nothing.
func postPaid(ctx context.Context, tx pgx.Tx, m tutoringMoney) error {
	p, r, err := m.receipt(ctx, tx)
	if err != nil {
		return err
	}
	_, err = m.post(ctx, tx, p.TutoringPaid(m.key(), m.settled, r))
	return err
}

// postRefunded returns a refunded payment from escrow; the provider's fee stays Maple's expense.
func postRefunded(ctx context.Context, tx pgx.Tx, m tutoringMoney, at time.Time) error {
	if err := postPaid(ctx, tx, m); err != nil {
		return err
	}
	p, r, err := m.receipt(ctx, tx)
	if err != nil {
		return err
	}
	_, err = m.post(ctx, tx, p.TutoringRefunded(m.key(), at, r))
	return err
}

// PostDelivered records in Maple's ledger every paid session that has ended by now: the net leaves escrow, the
// tutor's share goes to their payable and Maple's commission to revenue. It answers how many it recorded; running
// it again records nothing twice.
func (s *PostgresStore) PostDelivered(ctx context.Context, now time.Time) (int, error) {
	delivered := 0
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		due, err := q.DeliveredUnpostedTutoring(ctx, dbgen.DeliveredUnpostedTutoringParams{
			Now: pgtype.Timestamptz{Time: now, Valid: true}, Batch: deliveryBatch})
		if err != nil {
			return fmt.Errorf("delivered tutoring: %w", err)
		}
		for _, d := range due {
			m := tutoringMoney{payment: d.ID, booking: d.BookingID, method: d.Method, gross: d.AmountMinor, settled: d.SettledAt.Time}
			if err := postPaid(ctx, tx, m); err != nil {
				return err
			}
			p, r, err := m.receipt(ctx, tx)
			if err != nil {
				return err
			}
			created, err := m.post(ctx, tx, p.TutoringDelivered(m.key(), now, r, d.TutorID))
			if err != nil {
				return err
			}
			if !created {
				continue
			}
			delivered++
			if err := noteEscrowReleased(ctx, tx, d.TutorID, d.AmountMinor); err != nil {
				return err
			}
		}
		return nil
	})
	return delivered, err
}

// noteEscrowReleased tells a tutor a session's payment left escrow, unless they switched escrow alerts off on their
// Earnings page.
func noteEscrowReleased(ctx context.Context, tx pgx.Tx, tutor, gross int64) error {
	_, err := tx.Exec(ctx, `INSERT INTO inbox_notifications (user_id, kind, title, body, link)
		SELECT $1, 'teacher_escrow', 'Escrow released', $2, '/teach/earnings'
		WHERE coalesce((SELECT s.escrow_alerts FROM teacher_earnings_settings s WHERE s.teacher_id = $1), true)`,
		tutor, fmt.Sprintf("A tutoring session's payment of UGX %d left escrow; your share is now in your earnings.", gross))
	if err != nil {
		return fmt.Errorf("escrow note: %w", err)
	}
	return nil
}
