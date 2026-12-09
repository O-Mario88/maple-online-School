package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The design's Contracts (commandCenter.platformFinance.commercial.contracts) become Maple's contracts with schools
// (maple_contracts), their dates moved by the days between the sample's today and the seed's. The sample keeps no today
// of its own: its page counts days from 31 October 2026 (ContractsViews.tsx), so that is the day the dates move from.
// The sample's platform totals, by-type counts and value trend aren't stored: the page counts from the contracts.

const commercialToday = "2026-10-31"

var (
	sampleContractNumber = regexp.MustCompile(`^CON-[0-9]{4}-[0-9]{4}$`)
	contractTypes        = []string{"Enterprise", "School Plan", "Content License", "Service"}
	billingModes         = []string{"Annual", "Termly", "Milestone"}
	contractStages       = []string{"Draft", "Negotiation", "Signed"}
)

type sampleContract struct {
	Number, Reference, Institution, Type string
	ValueUGX                             int64
	DiscountPct, CommissionPct           int16
	StartsOn, EndsOn, Billing, Stage     string
	Milestone, MilestoneOn               string
}

type exportedContract struct {
	ID             string `json:"id"`
	Ref            string `json:"ref"`
	Institution    string `json:"institution"`
	Type           string `json:"type"`
	Value          int64  `json:"value"`
	Discount       int16  `json:"discount"`
	CommissionRate int16  `json:"commissionRate"`
	Start          string `json:"start"`
	End            string `json:"end"`
	Billing        string `json:"billing"`
	Stage          string `json:"stage"`
	Milestone      string `json:"milestone"`
	MilestoneDate  string `json:"milestoneDate"`
}

func contractsFromExport(pages pagesExport, now time.Time) ([]sampleContract, error) {
	var center struct {
		PlatformFinance struct {
			Commercial struct {
				Contracts []exportedContract `json:"contracts"`
			} `json:"commercial"`
		} `json:"platformFinance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return nil, fmt.Errorf("read the sample command centre: %w", err)
	}
	list := center.PlatformFinance.Commercial.Contracts
	if len(list) == 0 {
		return nil, errors.New("the sample has no contracts")
	}
	from, _ := time.Parse(time.DateOnly, commercialToday)
	shift := daysBetween(from, now.In(eat))
	out := make([]sampleContract, 0, len(list))
	for _, e := range list {
		x, err := sampleContractOf(e, shift)
		if err != nil {
			return nil, fmt.Errorf("contract %s: %w", e.ID, err)
		}
		out = append(out, x)
	}
	return out, nil
}

func sampleContractOf(e exportedContract, shift int) (sampleContract, error) {
	move := func(day string) (string, error) {
		t, err := time.Parse(time.DateOnly, day)
		if err != nil {
			return "", fmt.Errorf("the date %q: %w", day, err)
		}
		return t.AddDate(0, 0, shift).Format(time.DateOnly), nil
	}
	switch {
	case !sampleContractNumber.MatchString(e.ID) || e.Institution == "":
		return sampleContract{}, errors.New("no number or institution")
	case !slices.Contains(contractTypes, e.Type) || !slices.Contains(billingModes, e.Billing) || !slices.Contains(contractStages, e.Stage):
		return sampleContract{}, fmt.Errorf("type %q, billing %q or stage %q", e.Type, e.Billing, e.Stage)
	case e.Value <= 0 || e.Discount < 0 || e.Discount > 15 || e.CommissionRate < 0 || e.CommissionRate > 10:
		// Above 15% a discount needs a named approver, and the sample names none.
		return sampleContract{}, fmt.Errorf("value %d, discount %d%% or commission %d%%", e.Value, e.Discount, e.CommissionRate)
	case e.End <= e.Start:
		return sampleContract{}, errors.New("it ends before it starts")
	}
	x := sampleContract{
		Number: e.ID, Reference: e.Ref, Institution: e.Institution, Type: e.Type, ValueUGX: e.Value, DiscountPct: e.Discount,
		CommissionPct: e.CommissionRate, Billing: e.Billing, Stage: e.Stage, Milestone: e.Milestone,
	}
	var err error
	if x.StartsOn, err = move(e.Start); err != nil {
		return x, err
	}
	if x.EndsOn, err = move(e.End); err != nil {
		return x, err
	}
	if e.MilestoneDate != "" {
		if x.MilestoneOn, err = move(e.MilestoneDate); err != nil {
			return x, err
		}
	}
	return x, nil
}

// seedContracts replaces the sample contracts no admin has touched, and stores the sample's again.
func seedContracts(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, now time.Time) (int, error) {
	list, err := contractsFromExport(pages, now)
	if err != nil {
		return 0, err
	}
	numbers := make([]string, len(list))
	for i, x := range list {
		numbers[i] = x.Number
	}
	stored := 0
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM maple_contracts c WHERE c.number = ANY($1) AND NOT EXISTS (
			SELECT 1 FROM maple_contract_events e WHERE e.contract_id = c.id AND e.by_user_id IS NOT NULL)`, numbers); err != nil {
			return fmt.Errorf("clear the sample contracts: %w", err)
		}
		for _, x := range list {
			tag, err := tx.Exec(ctx, `INSERT INTO maple_contracts
				(number, institution, reference, type, value_ugx, discount_pct, commission_pct, starts_on, ends_on, billing, stage,
				 milestone, milestone_on)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NULLIF($13, '')::date)
				ON CONFLICT (number) DO NOTHING`,
				x.Number, x.Institution, x.Reference, x.Type, x.ValueUGX, x.DiscountPct, x.CommissionPct, x.StartsOn, x.EndsOn,
				x.Billing, x.Stage, x.Milestone, x.MilestoneOn)
			if err != nil {
				return fmt.Errorf("contract %s: %w", x.Number, err)
			}
			stored += int(tag.RowsAffected())
		}
		return nil
	})
	return stored, err
}
