package ledger

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// The fiscal year's end (the audit and tax spec, Tier 3; phase 27k): the wear-and-tear pools are fixed in
// tax_asset_pools, and deferred tax (IAS 12) is provided at 30% on the gap between the books' carrying amounts and the
// tax written-down values of the equipment (1600 − 1605 against the pools) and the video library (1610 − 1615 against
// cost less the Sec. 31 allowances given), moving 2320 through 6110 to the year's liability (an asset when negative).

const deferredTaxSource = "deferred_tax"

// DeferredTaxPosition is the year-end deferred tax and how it was reached.
type DeferredTaxPosition struct {
	FiscalYear        string `json:"fiscal_year"`
	EquipmentCarrying int64  `json:"equipment_carrying"`
	EquipmentTaxBase  int64  `json:"equipment_tax_base"`
	VideoCarrying     int64  `json:"video_carrying"`
	VideoTaxBase      int64  `json:"video_tax_base"`
	Liability         int64  `json:"liability"`
	Posted            int64  `json:"posted"`
	Key               string `json:"key"`
}

// ProvideDeferredTax fixes the pools of the fiscal year ending in month (its last, June) and posts the movement in
// deferred tax once, dated the year's last day. Running it again posts nothing and answers what was posted.
func ProvideDeferredTax(ctx context.Context, tx pgx.Tx, month time.Time, only string) (DeferredTaxPosition, error) {
	start := fiscalStart(month)
	end := start.AddDate(1, 0, -1)
	d := DeferredTaxPosition{FiscalYear: FiscalYear(start), Key: only + "cit:deferred:" + FiscalYear(start)}
	id, done, err := byKey(ctx, tx, d.Key)
	if err != nil {
		return d, err
	}
	if done {
		err := tx.QueryRow(ctx, `SELECT COALESCE(sum(credit_minor - debit_minor), 0)::bigint FROM journal_lines
			WHERE entry_id = $1 AND account_code = $2`, id, DeferredTax).Scan(&d.Posted)
		return d, err
	}
	pos, err := deferredPosition(ctx, tx, start, end, only)
	if err != nil {
		return d, err
	}
	pos.Key = d.Key
	return pos, postDeferred(ctx, tx, pos, Post)
}

// deferredPosition fixes the year's pools and answers the year-end deferred tax and its movement still to post.
func deferredPosition(ctx context.Context, tx pgx.Tx, start, end time.Time, only string) (DeferredTaxPosition, error) {
	d := DeferredTaxPosition{FiscalYear: FiscalYear(start)}
	pools, err := fixPools(ctx, tx, start, end, only)
	if err != nil {
		return d, err
	}
	for _, p := range pools {
		d.EquipmentTaxBase += p.Closing
	}
	var provided int64
	err = tx.QueryRow(ctx, `SELECT
			COALESCE(sum(l.debit_minor - l.credit_minor) FILTER (WHERE l.account_code IN ($3, $4)), 0)::bigint,
			COALESCE(sum(l.debit_minor - l.credit_minor) FILTER (WHERE l.account_code IN ($5, $6)), 0)::bigint,
			COALESCE(sum(l.credit_minor - l.debit_minor) FILTER (WHERE l.account_code = $7 AND e.source_type = $8), 0)::bigint
		FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id
		WHERE e.entry_date <= $2 AND starts_with(e.idempotency_key, $1)`,
		only, end, FixedAssets, AccumulatedDepreciation, VideoLibrary, VideoAmortisation, DeferredTax, deferredTaxSource).
		Scan(&d.EquipmentCarrying, &d.VideoCarrying, &provided)
	if err != nil {
		return d, fmt.Errorf("the year-end carrying amounts: %w", err)
	}
	if d.VideoTaxBase, err = videoTaxBase(ctx, tx, start, end, only); err != nil {
		return d, err
	}
	gap := d.EquipmentCarrying - d.EquipmentTaxBase + d.VideoCarrying - d.VideoTaxBase
	d.Liability = ofBP(gap, CorporateTaxRateBP)
	d.Posted = d.Liability - provided
	return d, nil
}

// taxMovement is Dr expense, Cr liability by amount (the reverse when it is negative).
func taxMovement(expense, liability string, amount int64) []Line {
	if amount < 0 {
		return lines(Line{Account: expense, Credit: -amount}, Line{Account: liability, Debit: -amount})
	}
	return lines(Line{Account: expense, Debit: amount}, Line{Account: liability, Credit: amount})
}

// postDeferred posts d's movement under d.Key with post, dated its year's last day; nothing when there is none.
func postDeferred(ctx context.Context, tx pgx.Tx, d DeferredTaxPosition, post func(context.Context, pgx.Tx, Entry) (Posted, error)) error {
	if d.Posted == 0 {
		return nil
	}
	start, _ := FiscalYearStart(d.FiscalYear)
	_, err := post(ctx, tx, Entry{Key: d.Key, Stream: Settlement, Date: start.AddDate(1, 0, -1), Description: "Deferred tax, " + d.FiscalYear,
		SourceType: deferredTaxSource, SourceID: d.FiscalYear,
		Metadata: map[string]any{"equipment_carrying": d.EquipmentCarrying, "equipment_tax_base": d.EquipmentTaxBase,
			"video_carrying": d.VideoCarrying, "video_tax_base": d.VideoTaxBase, "liability": d.Liability, "rate_bp": CorporateTaxRateBP},
		Lines: taxMovement(DeferredTaxExpense, DeferredTax, d.Posted)})
	if err != nil {
		return fmt.Errorf("post the deferred tax: %w", err)
	}
	return nil
}

// videoTaxBase is the paid video buyouts' cost less the Sec. 31 allowances given through the year starting start.
func videoTaxBase(ctx context.Context, tx pgx.Tx, start, end time.Time, only string) (int64, error) {
	rows, err := tx.Query(ctx, `SELECT gross_ugx, paid_on FROM video_buyouts WHERE status = 'Paid' AND paid_on <= $1
		AND starts_with(entry_key, $2)`, end, only)
	if err != nil {
		return 0, fmt.Errorf("the video library's tax base: %w", err)
	}
	defer rows.Close()
	var base int64
	for rows.Next() {
		var gross int64
		var paid time.Time
		if err := rows.Scan(&gross, &paid); err != nil {
			return 0, err
		}
		claimed := min(start.Year()-fiscalStart(paid).Year()+1, sec31LifeYears)
		base += gross
		for year := 1; year <= claimed; year++ {
			base -= share(gross, year, sec31LifeYears)
		}
	}
	return base, rows.Err()
}

// fixPools records the year's pools in tax_asset_pools, once, and answers them.
func fixPools(ctx context.Context, tx pgx.Tx, start, end time.Time, only string) ([]PoolYear, error) {
	pools, err := TaxPools(ctx, tx, start, end, only)
	if err != nil {
		return nil, err
	}
	for _, p := range pools {
		if _, err := tx.Exec(ctx, `INSERT INTO tax_asset_pools (year_start, fiscal_year, tax_class, opening_ugx, additions_ugx,
				disposals_ugx, allowance_ugx, balancing_charge_ugx, closing_ugx) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
			ON CONFLICT DO NOTHING`, start, FiscalYear(start), p.Class, p.Opening, p.Additions, p.Disposals, p.Allowance,
			p.BalancingCharge, p.Closing); err != nil {
			return nil, fmt.Errorf("fixing the year's pools: %w", err)
		}
	}
	return pools, nil
}

// DeferredTaxOf answers the deferred tax provided at the end of fiscal year fy, if it has been.
func DeferredTaxOf(ctx context.Context, tx pgx.Tx, fy string) (*DeferredTaxPosition, error) {
	// The latest entry for the year (the year-end's, or a true-up after an adjustment) and all the year's movements.
	d := DeferredTaxPosition{FiscalYear: fy}
	err := tx.QueryRow(ctx, `SELECT e.idempotency_key, COALESCE((e.metadata->>'equipment_carrying')::bigint, 0),
			COALESCE((e.metadata->>'equipment_tax_base')::bigint, 0), COALESCE((e.metadata->>'video_carrying')::bigint, 0),
			COALESCE((e.metadata->>'video_tax_base')::bigint, 0), COALESCE((e.metadata->>'liability')::bigint, 0),
			(SELECT COALESCE(sum(l.credit_minor - l.debit_minor), 0)::bigint FROM journal_lines l JOIN journal_entries y ON y.id = l.entry_id
				WHERE y.source_type = $2 AND y.source_id = $1 AND l.account_code = $3)
		FROM journal_entries e WHERE e.source_type = $2 AND e.source_id = $1 ORDER BY e.id DESC LIMIT 1`, fy, deferredTaxSource, DeferredTax).
		Scan(&d.Key, &d.EquipmentCarrying, &d.EquipmentTaxBase, &d.VideoCarrying, &d.VideoTaxBase, &d.Liability, &d.Posted)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("the year's deferred tax: %w", err)
	}
	return &d, nil
}

// TrueUpYearEndTax posts, after a year-end adjustment tagged tag, what moves the year's corporate tax (2310) and
// deferred tax (2320) to the adjusted year, dated its last day into the closed June. It answers both positions.
func TrueUpYearEndTax(ctx context.Context, tx pgx.Tx, yearEnd time.Time, tag string) (TaxProvision, DeferredTaxPosition, error) {
	june := time.Date(yearEnd.Year(), yearEnd.Month(), 1, 0, 0, 0, 0, time.UTC)
	p, err := CorporateTaxYTD(ctx, tx, june, "")
	if err != nil {
		return p, DeferredTaxPosition{}, err
	}
	if p.Posted != 0 {
		p.Key = "cit:trueup:" + p.FiscalYear + ":" + tag
		if _, err := PostYearEndAdjustment(ctx, tx, Entry{Key: p.Key, Stream: Settlement, Date: p.Through,
			Description: "Corporate tax trued up after a year-end adjustment, " + p.FiscalYear, SourceType: corporateTaxSource, SourceID: p.FiscalYear,
			Metadata: map[string]any{"chargeable_income": p.ChargeableIncome, "tax_ytd": p.TaxYTD, "rate_bp": CorporateTaxRateBP},
			Lines:    taxMovement(CurrentTaxExpense, CorporateTaxPayable, p.Posted)}); err != nil {
			return p, DeferredTaxPosition{}, fmt.Errorf("true up the corporate tax: %w", err)
		}
	}
	d, err := deferredPosition(ctx, tx, fiscalStart(yearEnd), yearEnd, "")
	if err != nil {
		return p, d, err
	}
	d.Key = "cit:deferred:" + d.FiscalYear + ":" + tag
	return p, d, postDeferred(ctx, tx, d, PostYearEndAdjustment)
}
