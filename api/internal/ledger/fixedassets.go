package ledger

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// Maple's fixed assets (Edwin, 12 Dec 2026 18:34Z; the audit and tax spec, section 6.3). Equipment is capitalised
// from a paid bill once a second admin approves it (Dr 1600, Cr the bill's expense account), depreciated on the books
// straight-line by month from the month it came into use (Dr 5140, Cr 1605, the first run in each month, a missed
// month caught up at the next), and given wear and tear for tax on pooled reducing balance by class (s. 27).

const (
	FixedAssets             = "1600"
	AccumulatedDepreciation = "1605"
	DepreciationExpense     = "5140"

	fixedAssetSource   = "asset_capitalisation"
	assetKeyStart      = "asset:capitalise:"
	assetClassCount    = 3
	depreciationSource = "depreciation"
)

// wearAndTearRates are s. 27's rates by class since 1 July 2021: computers and data handling equipment; plant and
// machinery for farming, manufacturing and mining; everything else.
var wearAndTearRates = [assetClassCount + 1]int64{0, 4000, 3000, 2000}

// WearAndTearRateBP is a class's wear-and-tear rate in basis points, or 0 for no such class.
func WearAndTearRateBP(class int) int64 {
	if class < 1 || class > assetClassCount {
		return 0
	}
	return wearAndTearRates[class]
}

var (
	ErrAssetDecided    = errors.New("the asset has been decided already")
	ErrAssetBillUnpaid = errors.New("only a paid bill can be capitalised")
)

// PoolYear is one class's pool in one year of income.
type PoolYear struct {
	Class     int   `json:"class"`
	Opening   int64 `json:"opening_ugx"`
	Additions int64 `json:"additions_ugx"`
	Allowance int64 `json:"allowance_ugx"`
	Closing   int64 `json:"closing_ugx"`
}

// PoolYears runs a class's pool over successive years of income from its additions in each: the allowance is the
// rate of the written-down value after the year's additions.
func PoolYears(class int, additions []int64) []PoolYear {
	out := make([]PoolYear, 0, len(additions))
	var opening int64
	for _, add := range additions {
		value := opening + add
		allowance := max(ofBP(value, WearAndTearRateBP(class)), 0)
		out = append(out, PoolYear{Class: class, Opening: opening, Additions: add, Allowance: allowance, Closing: value - allowance})
		opening = value - allowance
	}
	return out
}

// FixedAssetCapitalisation moves a paid bill's cost to equipment: Dr 1600, Cr the account it was expensed to.
func FixedAssetCapitalisation(key string, date time.Time, ref, expenseAccount string, cost int64) Entry {
	return Entry{Key: key, Stream: Settlement, Date: date, Description: "Equipment capitalised from " + ref, SourceType: fixedAssetSource,
		SourceID: ref, Lines: lines(Line{Account: FixedAssets, Debit: cost}, Line{Account: expenseAccount, Credit: cost})}
}

// DepreciationEntry is a month's depreciation of equipment: Dr 5140, Cr 1605.
func DepreciationEntry(key string, date time.Time, amount int64) Entry {
	return Entry{Key: key, Stream: Settlement, Date: date, Description: "Equipment depreciation", SourceType: depreciationSource,
		Lines: lines(Line{Account: DepreciationExpense, Debit: amount}, Line{Account: AccumulatedDepreciation, Credit: amount})}
}

// CapitaliseFixedAsset approves a proposed asset: it posts the capitalisation, dated date, and makes the asset active.
// The database refuses an approver who proposed it.
func CapitaliseFixedAsset(ctx context.Context, tx pgx.Tx, id, approver int64, date time.Time) error {
	var status, ref, category, billStatus string
	var cost int64
	err := tx.QueryRow(ctx, `SELECT a.status, x.ref, x.category, x.status, a.cost_ugx FROM fixed_assets a
		JOIN maple_expenses x ON x.id = a.expense_id WHERE a.id = $1 FOR UPDATE OF a`, id).Scan(&status, &ref, &category, &billStatus, &cost)
	if err != nil {
		return fmt.Errorf("asset %d: %w", id, err)
	}
	if status != "Proposed" {
		return ErrAssetDecided
	}
	if billStatus != "paid" {
		return ErrAssetBillUnpaid
	}
	account, ok := expenseAccounts[category]
	if !ok {
		return ErrExpenseCategory
	}
	key := fmt.Sprintf("%s%d", assetKeyStart, id)
	if _, err := Post(ctx, tx, FixedAssetCapitalisation(key, date, ref, account, cost)); err != nil {
		return fmt.Errorf("capitalising asset %d: %w", id, err)
	}
	if _, err := tx.Exec(ctx, `UPDATE fixed_assets SET status = 'Active', approved_by = $2, approved_at = now(), entry_key = $3
		WHERE id = $1`, id, approver, key); err != nil {
		return fmt.Errorf("capitalising asset %d: %w", id, err)
	}
	return nil
}

type assetToDepreciate struct {
	id, cost          int64
	life, depreciated int
	inUse             time.Time
}

// DepreciateFixedAssets posts every month's depreciation due by day, each dated day, and answers how many it posted.
// Running it again the same month posts nothing.
func DepreciateFixedAssets(ctx context.Context, tx pgx.Tx, day time.Time) (int, error) {
	rows, err := tx.Query(ctx, `SELECT id, cost_ugx, book_life_months, depreciated_months, in_use_on FROM fixed_assets
		WHERE status = 'Active' AND depreciated_months < book_life_months AND in_use_on < $1::date + 1 ORDER BY id FOR UPDATE`, day)
	if err != nil {
		return 0, fmt.Errorf("the fixed assets: %w", err)
	}
	due, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (a assetToDepreciate, err error) {
		err = r.Scan(&a.id, &a.cost, &a.life, &a.depreciated, &a.inUse)
		return
	})
	if err != nil {
		return 0, fmt.Errorf("the fixed assets: %w", err)
	}
	posted := 0
	for _, a := range due {
		upTo := min(monthsSince(a.inUse, day), a.life)
		for month := a.depreciated + 1; month <= upTo; month++ {
			key := fmt.Sprintf("depr:asset:%d:%03d", a.id, month)
			if _, err := Post(ctx, tx, DepreciationEntry(key, day, share(a.cost, month, a.life))); err != nil {
				return posted, fmt.Errorf("depreciating asset %d, month %d: %w", a.id, month, err)
			}
			posted++
		}
		if upTo > a.depreciated {
			if _, err := tx.Exec(ctx, `UPDATE fixed_assets SET depreciated_months = $2 WHERE id = $1`, a.id, upTo); err != nil {
				return posted, fmt.Errorf("depreciating asset %d: %w", a.id, err)
			}
		}
	}
	return posted, nil
}

// TaxPools are each class's pool for the fiscal year starting start, counting the assets in use by through.
func TaxPools(ctx context.Context, tx pgx.Tx, start, through time.Time, only string) ([]PoolYear, error) {
	rows, err := tx.Query(ctx, `SELECT tax_class, cost_ugx, in_use_on FROM fixed_assets
		WHERE status = 'Active' AND in_use_on <= $1 AND starts_with(entry_key, $2)`, through, only)
	if err != nil {
		return nil, fmt.Errorf("the wear-and-tear pools: %w", err)
	}
	type added struct {
		class int
		cost  int64
		year  int
	}
	list, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (a added, err error) {
		var inUse time.Time
		err = r.Scan(&a.class, &a.cost, &inUse)
		a.year = fiscalStart(inUse).Year()
		return
	})
	if err != nil {
		return nil, fmt.Errorf("the wear-and-tear pools: %w", err)
	}
	first := start.Year()
	for _, a := range list {
		first = min(first, a.year)
	}
	years := start.Year() - first + 1
	var out []PoolYear
	for class := 1; class <= assetClassCount; class++ {
		additions := make([]int64, years)
		for _, a := range list {
			if a.class == class {
				additions[a.year-first] += a.cost
			}
		}
		pool := PoolYears(class, additions)
		out = append(out, pool[len(pool)-1])
	}
	return out, nil
}

// wearAndTearYTD is the year's wear and tear spread evenly over its months, to through.
func wearAndTearYTD(ctx context.Context, tx pgx.Tx, start, through time.Time, only string) (int64, error) {
	pools, err := TaxPools(ctx, tx, start, through, only)
	if err != nil {
		return 0, err
	}
	elapsed := int64(monthsBetween(start, through) + 1)
	var total int64
	for _, p := range pools {
		total += p.Allowance * elapsed / monthsInYear
	}
	return total, nil
}

// DepreciatedUGX is the depreciation of an asset's first months of its book life.
func DepreciatedUGX(cost int64, life, months int) int64 {
	var total int64
	for m := 1; m <= min(months, life); m++ {
		total += share(cost, m, life)
	}
	return total
}
