package ledger

import (
	"context"
	"errors"
	"fmt"
	"strconv"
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
	DisposalGainLoss        = "4910"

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
	ErrDisposalDecided = errors.New("the disposal has been decided already")
	ErrAssetNotActive  = errors.New("only equipment in use can be disposed of")
	// ErrDisposalBeforeDepreciation is a disposal dated before months the asset has already been depreciated for.
	ErrDisposalBeforeDepreciation = errors.New("the equipment has been depreciated past that date")
)

// PoolYear is one class's pool in one year of income.
type PoolYear struct {
	Class           int   `json:"class"`
	Opening         int64 `json:"opening_ugx"`
	Additions       int64 `json:"additions_ugx"`
	Disposals       int64 `json:"disposals_ugx"`
	Allowance       int64 `json:"allowance_ugx"`
	BalancingCharge int64 `json:"balancing_charge_ugx"`
	Closing         int64 `json:"closing_ugx"`
}

// PoolYears runs a class's pool over successive years of income from its additions and disposal proceeds in each
// (the two slices are the same length): the allowance is the rate of the written-down value after the year's
// additions less its proceeds; a value below zero is a balancing charge, and the pool starts again from nothing.
func PoolYears(class int, additions, disposals []int64) []PoolYear {
	return poolYearsFrom(class, 0, additions, disposals)
}

// poolYearsFrom is PoolYears from a pool already holding opening.
func poolYearsFrom(class int, opening int64, additions, disposals []int64) []PoolYear {
	out := make([]PoolYear, 0, len(additions))
	for i, add := range additions {
		y := PoolYear{Class: class, Opening: opening, Additions: add, Disposals: disposals[i]}
		value := opening + add - y.Disposals
		if value < 0 {
			y.BalancingCharge = -value
		} else {
			y.Allowance = ofBP(value, WearAndTearRateBP(class))
			y.Closing = value - y.Allowance
		}
		out = append(out, y)
		opening = y.Closing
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

// DisposalEntry takes equipment off the books: Dr 1605 its depreciation, Dr 1000 the proceeds, Cr 1600 its cost, the
// difference to 4910 (a loss is a debit).
func DisposalEntry(key string, date time.Time, assetID string, cost, depreciated, proceeds int64) Entry {
	result := proceeds - (cost - depreciated)
	gain, loss := max(result, 0), max(-result, 0)
	return Entry{Key: key, Stream: Settlement, Date: date, Description: "Equipment disposed of", SourceType: "asset_disposal", SourceID: assetID,
		Lines: lines(Line{Account: AccumulatedDepreciation, Debit: depreciated}, Line{Account: OperatingBank, Debit: proceeds},
			Line{Account: DisposalGainLoss, Debit: loss}, Line{Account: FixedAssets, Credit: cost}, Line{Account: DisposalGainLoss, Credit: gain})}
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
		n, err := depreciateAsset(ctx, tx, a, min(monthsSince(a.inUse, day), a.life), day)
		posted += n
		if err != nil {
			return posted, err
		}
	}
	return posted, nil
}

// depreciateAsset posts an asset's depreciation for its months after those done, up to upTo, each dated day.
func depreciateAsset(ctx context.Context, tx pgx.Tx, a assetToDepreciate, upTo int, day time.Time) (int, error) {
	posted := 0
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
	return posted, nil
}

// DisposeFixedAsset approves a proposed disposal, dated date: it depreciates the asset to its month of disposal,
// takes it off the books and marks it disposed. The database refuses an approver who proposed it.
func DisposeFixedAsset(ctx context.Context, tx pgx.Tx, disposalID, approver int64, date time.Time) error {
	var status, assetStatus string
	var disposedOn time.Time
	var proceeds int64
	var a assetToDepreciate
	err := tx.QueryRow(ctx, `SELECT d.status, d.disposed_on, d.proceeds_ugx, a.status, a.id, a.cost_ugx, a.book_life_months,
			a.depreciated_months, a.in_use_on
		FROM asset_disposals d JOIN fixed_assets a ON a.id = d.asset_id WHERE d.id = $1 FOR UPDATE`, disposalID).
		Scan(&status, &disposedOn, &proceeds, &assetStatus, &a.id, &a.cost, &a.life, &a.depreciated, &a.inUse)
	if err != nil {
		return fmt.Errorf("disposal %d: %w", disposalID, err)
	}
	upTo := min(max(monthsSince(a.inUse, disposedOn), 0), a.life)
	switch {
	case status != "Proposed":
		return ErrDisposalDecided
	case assetStatus != "Active":
		return ErrAssetNotActive
	case upTo < a.depreciated:
		return ErrDisposalBeforeDepreciation
	}
	if _, err := depreciateAsset(ctx, tx, a, upTo, date); err != nil {
		return err
	}
	key := fmt.Sprintf("asset:dispose:%d", a.id)
	e := DisposalEntry(key, date, strconv.FormatInt(a.id, 10), a.cost, DepreciatedUGX(a.cost, a.life, upTo), proceeds)
	if _, err := Post(ctx, tx, e); err != nil {
		return fmt.Errorf("disposing of asset %d: %w", a.id, err)
	}
	if _, err := tx.Exec(ctx, `UPDATE fixed_assets SET status = 'Disposed' WHERE id = $1`, a.id); err != nil {
		return fmt.Errorf("disposing of asset %d: %w", a.id, err)
	}
	if _, err := tx.Exec(ctx, `UPDATE asset_disposals SET status = 'Approved', decided_by = $2, decided_at = now(), entry_key = $3
		WHERE id = $1`, disposalID, approver, key); err != nil {
		return fmt.Errorf("disposing of asset %d: %w", a.id, err)
	}
	return nil
}

// TaxPools are each class's pool for the fiscal year starting start, counting the assets in use by through.
// A year whose pools were fixed at its end answers them; later years run on from the latest fixed year's closing
// values, counting only what came into use or was disposed of after it. (Fixed pools are Maple's own: they don't
// take the test key prefix only.)
func TaxPools(ctx context.Context, tx pgx.Tx, start, through time.Time, only string) ([]PoolYear, error) {
	fixedYear, closing, fixedNow, err := fixedPools(ctx, tx, start)
	if err != nil || fixedNow != nil {
		return fixedNow, err
	}
	rows, err := tx.Query(ctx, `SELECT tax_class, cost_ugx, in_use_on FROM fixed_assets
			WHERE status IN ('Active', 'Disposed') AND in_use_on <= $1 AND in_use_on >= $3 AND starts_with(entry_key, $2)
		UNION ALL
		SELECT a.tax_class, -d.proceeds_ugx, d.disposed_on FROM asset_disposals d JOIN fixed_assets a ON a.id = d.asset_id
			WHERE d.status = 'Approved' AND d.disposed_on <= $1 AND d.disposed_on >= $3 AND starts_with(a.entry_key, $2)`,
		through, only, fixedYear.AddDate(1, 0, 0))
	if err != nil {
		return nil, fmt.Errorf("the wear-and-tear pools: %w", err)
	}
	type added struct { // a negative cost is disposal proceeds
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
	if !fixedYear.IsZero() {
		first = fixedYear.Year() + 1
	}
	for _, a := range list {
		first = min(first, a.year)
	}
	years := start.Year() - first + 1
	var out []PoolYear
	for class := 1; class <= assetClassCount; class++ {
		additions, disposals := make([]int64, years), make([]int64, years)
		for _, a := range list {
			switch {
			case a.class != class:
			case a.cost < 0:
				disposals[a.year-first] -= a.cost
			default:
				additions[a.year-first] += a.cost
			}
		}
		pool := poolYearsFrom(class, closing[class], additions, disposals)
		out = append(out, pool[len(pool)-1])
	}
	return out, nil
}

// fixedPools answers the pools fixed for the year starting start, if any; otherwise the latest year fixed before it
// and its closing values by class (a zero year when none is).
func fixedPools(ctx context.Context, tx pgx.Tx, start time.Time) (time.Time, [assetClassCount + 1]int64, []PoolYear, error) {
	var closing [assetClassCount + 1]int64
	var year time.Time
	rows, err := tx.Query(ctx, `SELECT year_start, tax_class, opening_ugx, additions_ugx, disposals_ugx, allowance_ugx,
			balancing_charge_ugx, closing_ugx FROM tax_asset_pools
		WHERE year_start = (SELECT max(year_start) FROM tax_asset_pools WHERE year_start <= $1) ORDER BY tax_class`, start)
	if err != nil {
		return year, closing, nil, fmt.Errorf("the fixed pools: %w", err)
	}
	var pools []PoolYear
	for rows.Next() {
		var p PoolYear
		if err := rows.Scan(&year, &p.Class, &p.Opening, &p.Additions, &p.Disposals, &p.Allowance, &p.BalancingCharge, &p.Closing); err != nil {
			rows.Close()
			return year, closing, nil, fmt.Errorf("the fixed pools: %w", err)
		}
		pools = append(pools, p)
		closing[p.Class] = p.Closing
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return year, closing, nil, fmt.Errorf("the fixed pools: %w", err)
	}
	if len(pools) > 0 && year.Equal(start) {
		return year, closing, pools, nil
	}
	return year, closing, nil, nil
}

// wearAndTearYTD is the year's wear and tear and balancing charges, each spread evenly over its months, to through.
func wearAndTearYTD(ctx context.Context, tx pgx.Tx, start, through time.Time, only string) (allowance, charge int64, err error) {
	pools, err := TaxPools(ctx, tx, start, through, only)
	if err != nil {
		return 0, 0, err
	}
	elapsed := int64(monthsBetween(start, through) + 1)
	for _, p := range pools {
		allowance += p.Allowance * elapsed / monthsInYear
		charge += p.BalancingCharge * elapsed / monthsInYear
	}
	return allowance, charge, nil
}

// DepreciatedUGX is the depreciation of an asset's first months of its book life.
func DepreciatedUGX(cost int64, life, months int) int64 {
	var total int64
	for m := 1; m <= min(months, life); m++ {
		total += share(cost, m, life)
	}
	return total
}

// MonthsInUse counts the calendar months from inUse's month to day's, both included (0 when day is earlier).
func MonthsInUse(inUse, day time.Time) int { return max(monthsSince(inUse, day), 0) }
