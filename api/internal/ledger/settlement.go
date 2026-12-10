package ledger

import (
	"context"
	"errors"
	"fmt"
	"math/big"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

// Month-end teacher pool settlement (Edwin's ledger spec, section 4; phase 23e). The month is locked, the exact
// balances of the async (2100) and live (2110) pools are read from the ledger as hard caps, each is shared out
// floor-pro-rata by the teachers' B2C weights, and one entry moves the shares into each teacher's payable (2120).
// The sub-shilling remainders stay in the pools and roll into the next month.

var (
	ErrAlreadySettled = errors.New("the month's teacher pools are already settled")
	ErrPoolExceeded   = errors.New("the allocation exceeds the pool's ledger balance")
)

// Weights are each teacher's share of the month's engagement, by teacher id: Async from paid students' watch minutes
// and completed past papers, Live from approved sessions times verified B2C attendees. B2B traffic is left out.
type Weights struct {
	Async map[int64]int64
	Live  map[int64]int64
}

// PoolSettlement is what a month-end settlement read and paid.
type PoolSettlement struct {
	EntryID   int64
	AsyncPool int64
	LivePool  int64
	Async     int64
	Live      int64
	// Shares is what each teacher was credited, async and live together.
	Shares map[int64]int64
}

// allocate shares pool out as floor(pool × w_i / Σw), never more than pool in all. Big integers keep a large pool
// times a large weight from overflowing.
func allocate(pool int64, weights map[int64]int64) (map[int64]int64, error) {
	total := new(big.Int)
	for teacher, w := range weights {
		if teacher <= 0 || w < 0 {
			return nil, fmt.Errorf("%w: weight %d for teacher %d", ErrInvalid, w, teacher)
		}
		total.Add(total, big.NewInt(w))
	}
	out := map[int64]int64{}
	if pool <= 0 || total.Sign() == 0 {
		return out, nil
	}
	var sum int64
	for teacher, w := range weights {
		share := new(big.Int).Mul(big.NewInt(pool), big.NewInt(w))
		share.Quo(share, total)
		out[teacher] = share.Int64()
		sum += out[teacher]
	}
	if sum > pool {
		return nil, fmt.Errorf("%w: %d of %d", ErrPoolExceeded, sum, pool)
	}
	return out, nil
}

// poolBalance is the credit balance of a pool account from entries dated before the given day, limited to keys
// starting with only (” for all).
func poolBalance(ctx context.Context, tx pgx.Tx, account string, before time.Time, only string) (int64, error) {
	var n int64
	err := tx.QueryRow(ctx, `SELECT COALESCE(sum(l.credit_minor - l.debit_minor), 0)::bigint
		FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
		WHERE l.account_code = $1 AND e.entry_date < $2 AND starts_with(e.idempotency_key, $3)`, account, before, only).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("read the %s balance: %w", account, err)
	}
	return n, nil
}

// Settle settles a month's teacher pools once, keyed only+"pools:"+yyyy-mm (only is ” outside tests). The
// allocation is dated the first of the next month, the settlement day, and the month is closed after.
func Settle(ctx context.Context, tx pgx.Tx, month time.Time, w Weights, only string) (PoolSettlement, error) {
	month = monthOf(month)
	next := month.AddDate(0, 1, 0)
	key := only + "pools:" + month.Format("2006-01")
	existing, settled, err := byKey(ctx, tx, key)
	if err != nil {
		return PoolSettlement{}, err
	}
	if locked, err := lockSettledPeriod(ctx, tx, month); err != nil {
		return PoolSettlement{}, err
	} else if settled || locked {
		return PoolSettlement{EntryID: existing}, ErrAlreadySettled
	}
	if err := SetPeriod(ctx, tx, month, PeriodClosing); err != nil {
		return PoolSettlement{}, err
	}
	s := PoolSettlement{Shares: map[int64]int64{}}
	if s.AsyncPool, err = poolBalance(ctx, tx, AsyncPool, next, only); err != nil {
		return PoolSettlement{}, err
	}
	if s.LivePool, err = poolBalance(ctx, tx, LivePool, next, only); err != nil {
		return PoolSettlement{}, err
	}
	async, err := allocate(s.AsyncPool, w.Async)
	if err != nil {
		return PoolSettlement{}, err
	}
	live, err := allocate(s.LivePool, w.Live)
	if err != nil {
		return PoolSettlement{}, err
	}
	for teacher, n := range async {
		s.Async += n
		s.Shares[teacher] += n
	}
	for teacher, n := range live {
		s.Live += n
		s.Shares[teacher] += n
	}
	if s.Async > s.AsyncPool || s.Live > s.LivePool {
		return PoolSettlement{}, ErrPoolExceeded
	}
	if s.Async+s.Live > 0 {
		posted, err := Post(ctx, tx, allocationEntry(key, next, month, s))
		if err != nil {
			return PoolSettlement{}, err
		}
		s.EntryID = posted.ID
	}
	return s, nil
}

func allocationEntry(key string, date, month time.Time, s PoolSettlement) Entry {
	teachers := make([]int64, 0, len(s.Shares))
	for teacher := range s.Shares {
		teachers = append(teachers, teacher)
	}
	slices.Sort(teachers)
	all := []Line{{Account: AsyncPool, Debit: s.Async}, {Account: LivePool, Debit: s.Live}}
	for _, teacher := range teachers {
		all = append(all, Line{Account: TeacherPayable, Credit: s.Shares[teacher], Entity: &Entity{Kind: EntityTeacher, ID: teacher}})
	}
	return Entry{Key: key, Stream: B2CMarketplace, Date: date, SourceType: "pool_settlement", SourceID: month.Format("2006-01"),
		Description: "Teacher pools for " + month.Format("January 2006"),
		Metadata:    map[string]any{"async_pool": s.AsyncPool, "live_pool": s.LivePool, "async": s.Async, "live": s.Live},
		Lines:       lines(all...)}
}

// lockSettledPeriod reports whether the month is closing or closed, locking its row. Only settlement moves a month
// out of OPEN, so a locked month has been settled.
func lockSettledPeriod(ctx context.Context, tx pgx.Tx, month time.Time) (bool, error) {
	var status PeriodStatus
	err := tx.QueryRow(ctx, `SELECT status FROM accounting_periods WHERE period_start = $1 FOR UPDATE`, month).Scan(&status)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("read the accounting period: %w", err)
	}
	return status != PeriodOpen, nil
}

// kampala is the school's time zone: months settle on the 1st at 02:00 EAT.
var kampala = time.FixedZone("EAT", 3*60*60)

// settlementHour is when, on the 1st, the month before settles.
const settlementHour = 2

// DueMonth is the latest month whose pools are due to settle at now: the month before, from 02:00 EAT on the 1st.
func DueMonth(now time.Time) time.Time {
	eat := now.In(kampala).Add(-settlementHour * time.Hour)
	return time.Date(eat.Year(), eat.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -1, 0)
}

// SettleDue settles the month due at now with the teachers' live weights, unless it is settled already. The async
// pool's weights need watch minutes Maple doesn't record yet, so it rolls forward whole until they exist.
func SettleDue(ctx context.Context, tx pgx.Tx, now time.Time) (PoolSettlement, error) {
	month := DueMonth(now)
	live, err := LiveWeights(ctx, tx, month)
	if err != nil {
		return PoolSettlement{}, err
	}
	return Settle(ctx, tx, month, Weights{Live: live}, "")
}
