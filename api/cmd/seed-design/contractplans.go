package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
)

// The Contracts page's platform figures (commandCenter.platformFinance.commercial): the totals, lifecycle and by-type
// counts, the ten-month value trend, this year's revenue and the changes against last year. The contracts stored by
// seedContracts count some of them; the rest is brought forward (maple_brought_forward, page "contracts": "all" for
// today's figures, the year for its revenue, a month for its trend), so the page shows the sample's figures and adds
// whatever an admin changes on top. Each sample school gets a billing contact for its renewal notices.

const contractsPage = "contracts"

// sampleContractTypes maps the design's by-type labels to the API's contract types.
var sampleContractTypes = map[string]string{
	"School Subscription": "School Plan", "Enterprise / Multi-School": "Enterprise",
	"Content & Marketplace": "Content License", "Service / Implementation": "Service",
}

type contractMonthSample struct {
	Period             string
	Billed, Contracted int64
}

type contractPlans struct {
	Totals   map[string]int64
	ByType   map[string]int64
	Months   []contractMonthSample
	Year     string
	Revenue  int64
	LastYear map[string]int64
}

type exportedCommercial struct {
	ConStats []struct {
		Label string `json:"label"`
		Value string `json:"value"`
		Delta string `json:"delta"`
	} `json:"conStats"`
	ConTotals struct {
		Contracts   int64            `json:"contracts"`
		TCV         int64            `json:"tcv"`
		ACV         int64            `json:"acv"`
		Discounts   int64            `json:"discounts"`
		Commissions int64            `json:"commissions"`
		Lifecycle   map[string]int64 `json:"lifecycle"`
	} `json:"conTotals"`
	ConByType []struct {
		Label string `json:"label"`
		Value int64  `json:"value"`
	} `json:"conByType"`
	ConTrend struct {
		Labels     []string  `json:"labels"`
		Billed     []float64 `json:"billed"`
		Contracted []float64 `json:"contracted"`
	} `json:"conTrend"`
}

// statOf finds a KPI tile on the page by its label.
func statOf(c exportedCommercial, label string) (value, delta string, err error) {
	for _, s := range c.ConStats {
		if s.Label == label {
			return s.Value, s.Delta, nil
		}
	}
	return "", "", fmt.Errorf("the sample has no %q tile", label)
}

func wholeUGX(s string) (int64, error) {
	n, err := strconv.ParseInt(strings.ReplaceAll(strings.TrimPrefix(strings.TrimSpace(s), "UGX "), ",", ""), 10, 64)
	if err != nil {
		return 0, fmt.Errorf("the amount %q: %w", s, err)
	}
	return n, nil
}

func contractPlansFromExport(pages pagesExport, now time.Time) (contractPlans, error) {
	var center struct {
		PlatformFinance struct {
			Commercial exportedCommercial `json:"commercial"`
		} `json:"platformFinance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return contractPlans{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	c := center.PlatformFinance.Commercial
	t := c.ConTotals
	p := contractPlans{
		Totals: map[string]int64{
			"active": t.Contracts, "tcv": t.TCV, "acv": t.ACV, "discounts": t.Discounts, "commissions": t.Commissions,
			"draft": t.Lifecycle["Draft"], "negotiation": t.Lifecycle["Negotiation"], "renewal_due": t.Lifecycle["Renewal Due"],
			"expired": t.Lifecycle["Expired"],
		},
		ByType: map[string]int64{},
	}
	if t.Lifecycle["Active"] != t.Contracts {
		return p, fmt.Errorf("the sample counts %d active contracts and %d in its lifecycle", t.Contracts, t.Lifecycle["Active"])
	}
	for _, x := range c.ConByType {
		kind, ok := sampleContractTypes[x.Label]
		if !ok {
			return p, fmt.Errorf("the sample's contract type %q", x.Label)
		}
		p.ByType[kind] = x.Value
	}
	if err := addContractTrend(&p, c, now); err != nil {
		return p, err
	}
	return p, addContractYear(&p, c, now)
}

// addContractTrend moves the trend's months so its last, the sample's today's month, is the seed's.
func addContractTrend(p *contractPlans, c exportedCommercial, now time.Time) error {
	tr := c.ConTrend
	if len(tr.Labels) == 0 || len(tr.Billed) != len(tr.Labels) || len(tr.Contracted) != len(tr.Labels) {
		return fmt.Errorf("the contract trend: %d months, %d billed, %d contracted", len(tr.Labels), len(tr.Billed), len(tr.Contracted))
	}
	sampleToday, _ := time.Parse(time.DateOnly, commercialToday)
	today := now.In(eat)
	shift := (today.Year()-sampleToday.Year())*12 + int(today.Month()) - int(sampleToday.Month())
	for i, label := range tr.Labels {
		m, ok := monthByName[label]
		if !ok {
			return fmt.Errorf("the contract trend's month %q", label)
		}
		p.Months = append(p.Months, contractMonthSample{
			Period: time.Date(sampleToday.Year(), m, 1, 0, 0, 0, 0, time.UTC).AddDate(0, shift, 0).Format("2006-01"),
			Billed: int64(math.Round(tr.Billed[i] * million)), Contracted: int64(math.Round(tr.Contracted[i] * million)),
		})
	}
	return nil
}

// addContractYear reads this year's revenue and works out last year's figures from the tiles' changes.
func addContractYear(p *contractPlans, c exportedCommercial, now time.Time) error {
	revenue, revenueDelta, err := statOf(c, "Revenue (YTD)")
	if err != nil {
		return err
	}
	if p.Revenue, err = wholeUGX(revenue); err != nil {
		return err
	}
	p.Year = strconv.Itoa(now.In(eat).Year())
	_, activeDelta, err := statOf(c, "Active Contracts")
	if err != nil {
		return err
	}
	_, acvDelta, err := statOf(c, "Annual Contract Value (ACV)")
	if err != nil {
		return err
	}
	p.LastYear = map[string]int64{}
	for measure, x := range map[string]struct {
		now   int64
		delta string
	}{"last_year_active": {p.Totals["active"], activeDelta}, "last_year_acv": {p.Totals["acv"], acvDelta}, "last_year_revenue": {p.Revenue, revenueDelta}} {
		if p.LastYear[measure], err = lastYearsSpending(x.now, x.delta, false); err != nil {
			return err
		}
	}
	return nil
}

// contractForward is what the page brings forward, by period and measure: the sample's figures less what the stored
// contracts count.
func contractForward(p contractPlans, rec books.ContractFigures, trend []books.ContractMonth) map[string]map[string]int64 {
	counted := map[string]int64{
		"active": int64(rec.Active), "tcv": rec.TCVUGX, "acv": rec.ACVUGX, "discounts": rec.DiscountsUGX, "commissions": rec.CommissionsUGX,
		"draft": int64(rec.Lifecycle.Draft), "negotiation": int64(rec.Lifecycle.Negotiation),
		"renewal_due": int64(rec.Lifecycle.RenewalDue), "expired": int64(rec.Lifecycle.Expired),
	}
	all := map[string]int64{}
	for measure, sample := range p.Totals {
		all[measure] = sample - counted[measure]
	}
	byType := map[string]int64{}
	for _, t := range rec.ByType {
		byType[t.Type] = int64(t.Count)
	}
	for _, kind := range books.ContractTypes {
		all["type:"+strings.ReplaceAll(strings.ToLower(kind), " ", "_")] = p.ByType[kind] - byType[kind]
	}
	for measure, amount := range p.LastYear {
		all[measure] = amount
	}
	out := map[string]map[string]int64{"all": all, p.Year: {"revenue": p.Revenue}}
	contracted := map[string]int64{}
	for _, m := range trend {
		contracted[m.Period] = m.ContractedUGX
	}
	for _, m := range p.Months {
		out[m.Period] = map[string]int64{"billed": m.Billed, "contracted": m.Contracted - contracted[m.Period]}
	}
	return out
}

// contactEmail is a sample school's billing contact, e.g. accounts@hopevalleyschools.school.test.
func contactEmail(institution string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(institution) {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
		}
	}
	return "accounts@" + b.String() + ".school.test"
}

// seedContractPlans gives the sample schools their billing contacts and brings forward the page's figures. It runs
// after the contracts are stored.
func seedContractPlans(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, now time.Time) error {
	p, err := contractPlansFromExport(pages, now)
	if err != nil {
		return err
	}
	list, err := contractsFromExport(pages, now)
	if err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for _, c := range list {
			if _, err := tx.Exec(ctx, `UPDATE maple_contracts SET contact_email = $2 WHERE number = $1 AND contact_email = ''`,
				c.Number, contactEmail(c.Institution)); err != nil {
				return fmt.Errorf("contract %s's contact: %w", c.Number, err)
			}
		}
		y, m, d := now.In(eat).Date()
		rec, trend, err := books.RecordedContracts(ctx, tx, time.Date(y, m, d, 0, 0, 0, 0, time.UTC))
		if err != nil {
			return fmt.Errorf("count the stored contracts: %w", err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = $1`, contractsPage); err != nil {
			return fmt.Errorf("clear the contracts page's figures: %w", err)
		}
		for period, measures := range contractForward(p, rec, trend) {
			for measure, amount := range measures {
				if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, $2, $3, $4)`,
					contractsPage, measure, period, amount); err != nil {
					return fmt.Errorf("bring forward %s for %s: %w", measure, period, err)
				}
			}
		}
		return nil
	})
}
