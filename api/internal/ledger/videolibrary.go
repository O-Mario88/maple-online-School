package ledger

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// The video library's amortisation (Edwin's audit and WHT spec, 12 Dec 2026, Sec. 31; phase 27h). Each paid
// work-for-hire buyout in video_buyouts is amortised straight-line over 36 months, from the month it was paid: each
// month's share is posted Dr 5130, Cr 1615 at the first run in that month. A month missed (the service was down) is
// caught up at the next run, dated that day, so nothing posts into a closed month.

// videoBuyoutToAmortise is a paid buyout with months left to amortise.
type videoBuyoutToAmortise struct {
	id        int64
	gross     int64
	paidOn    time.Time
	amortised int
}

// monthsSince counts the months from paid's month to day's month, both included.
func monthsSince(paid, day time.Time) int {
	return (day.Year()-paid.Year())*12 + int(day.Month()-paid.Month()) + 1
}

// AmortiseVideoLibrary posts every share of the video library due by day (its date in East Africa), each dated day,
// and answers how many it posted. Running it again the same month posts nothing.
func AmortiseVideoLibrary(ctx context.Context, tx pgx.Tx, day time.Time) (int, error) {
	rows, err := tx.Query(ctx, `SELECT id, gross_ugx, paid_on, amortised_months FROM video_buyouts
		WHERE status = 'Paid' AND amortised_months < $1 AND paid_on < $2::date + 1 ORDER BY id FOR UPDATE`, VideoAmortisationMonths, day)
	if err != nil {
		return 0, fmt.Errorf("the video library: %w", err)
	}
	var due []videoBuyoutToAmortise
	for rows.Next() {
		var b videoBuyoutToAmortise
		if err := rows.Scan(&b.id, &b.gross, &b.paidOn, &b.amortised); err != nil {
			rows.Close()
			return 0, fmt.Errorf("the video library: %w", err)
		}
		due = append(due, b)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, fmt.Errorf("the video library: %w", err)
	}
	posted := 0
	for _, b := range due {
		upTo := min(monthsSince(b.paidOn, day), VideoAmortisationMonths)
		for month := b.amortised + 1; month <= upTo; month++ {
			key := fmt.Sprintf("amort:video:%d:%02d", b.id, month)
			if _, err := Post(ctx, tx, VideoAmortisationEntry(key, day, VideoAmortisationShare(b.gross, month))); err != nil {
				return posted, fmt.Errorf("amortising buyout %d, month %d: %w", b.id, month, err)
			}
			posted++
		}
		if upTo > b.amortised {
			if _, err := tx.Exec(ctx, `UPDATE video_buyouts SET amortised_months = $2 WHERE id = $1`, b.id, upTo); err != nil {
				return posted, fmt.Errorf("amortising buyout %d: %w", b.id, err)
			}
		}
	}
	return posted, nil
}
