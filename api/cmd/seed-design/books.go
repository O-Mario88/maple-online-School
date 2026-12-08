package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The design's Expenses (commandCenter.platformFinance.corporate.expenses) become the bills Maple itself pays
// (maple_expenses), each with its approval trail (maple_expense_steps), their dates moved by the days between the
// sample's today and the seed's. The sample's budget, recurring bills, totals and month bars aren't stored: the
// page counts its figures from the bills themselves.

type sampleStep struct {
	By     string
	Action string
	Note   string
	At     string
}

type sampleExpense struct {
	Ref         string
	RecordedOn  string
	Description string
	Category    string
	Vendor      string
	CostCentre  string
	AmountUGX   int64
	DueOn       string
	Receipt     bool
	Status      string
	Steps       []sampleStep
}

var sampleExpenseStatus = map[string]string{"Pending": "pending", "Approved": "approved", "Paid": "paid", "Rejected": "rejected"}

// expensesFromExport reads the sample's bills, in the API's words, with their dates moved to now.
func expensesFromExport(pages pagesExport, now time.Time) ([]sampleExpense, error) {
	var center struct {
		PlatformFinance struct {
			Corporate struct {
				Today    string `json:"TODAY"`
				Expenses []struct {
					ID          string `json:"id"`
					Date        string `json:"date"`
					Description string `json:"description"`
					Category    string `json:"category"`
					Vendor      string `json:"vendor"`
					CostCentre  string `json:"costCentre"`
					Amount      int64  `json:"amount"`
					Due         string `json:"due"`
					Receipt     bool   `json:"receipt"`
					Status      string `json:"status"`
					History     []struct {
						By     string `json:"by"`
						Action string `json:"action"`
						At     string `json:"at"`
					} `json:"history"`
				} `json:"expenses"`
			} `json:"corporate"`
		} `json:"platformFinance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return nil, fmt.Errorf("read the sample command centre: %w", err)
	}
	c := center.PlatformFinance.Corporate
	if len(c.Expenses) == 0 {
		return nil, fmt.Errorf("the sample has no expenses")
	}
	today, err := time.Parse(time.DateOnly, c.Today)
	if err != nil {
		return nil, fmt.Errorf("the sample's today %q: %w", c.Today, err)
	}
	shift := daysBetween(today, now.In(eat))
	move := func(day string) (string, error) {
		t, err := time.Parse(time.DateOnly, day)
		if err != nil {
			return "", fmt.Errorf("date %q: %w", day, err)
		}
		return t.AddDate(0, 0, shift).Format(time.DateOnly), nil
	}
	out := make([]sampleExpense, 0, len(c.Expenses))
	for _, e := range c.Expenses {
		status, ok := sampleExpenseStatus[e.Status]
		if !ok {
			return nil, fmt.Errorf("expense %s: unknown status %q", e.ID, e.Status)
		}
		x := sampleExpense{Ref: e.ID, Description: e.Description, Category: e.Category, Vendor: e.Vendor,
			CostCentre: e.CostCentre, AmountUGX: e.Amount, Receipt: e.Receipt, Status: status}
		if x.RecordedOn, err = move(e.Date); err != nil {
			return nil, fmt.Errorf("expense %s: %w", e.ID, err)
		}
		if x.DueOn, err = move(e.Due); err != nil {
			return nil, fmt.Errorf("expense %s: %w", e.ID, err)
		}
		for _, h := range e.History {
			s, err := sampleExpenseStep(h.By, h.Action)
			if err != nil {
				return nil, fmt.Errorf("expense %s: %w", e.ID, err)
			}
			if s.At, err = move(h.At); err != nil {
				return nil, fmt.Errorf("expense %s: %w", e.ID, err)
			}
			x.Steps = append(x.Steps, s)
		}
		out = append(out, x)
	}
	return out, nil
}

// sampleExpenseStep reads "Recorded", "Approved (1 of 2)", "Paid" or "Rejected: reason".
func sampleExpenseStep(by, action string) (sampleStep, error) {
	switch {
	case action == "Recorded":
		return sampleStep{By: by, Action: "recorded"}, nil
	case strings.HasPrefix(action, "Approved"):
		return sampleStep{By: by, Action: "approved"}, nil
	case action == "Paid":
		return sampleStep{By: by, Action: "paid"}, nil
	case strings.HasPrefix(action, "Rejected"):
		_, reason, _ := strings.Cut(action, ":")
		return sampleStep{By: by, Action: "rejected", Note: strings.TrimSpace(reason)}, nil
	}
	return sampleStep{}, fmt.Errorf("unknown step %q", action)
}

// seedBooks replaces the sample bills and their trails.
func seedBooks(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, now time.Time) (int, error) {
	bills, err := expensesFromExport(pages, now)
	if err != nil {
		return 0, err
	}
	refs := make([]string, len(bills))
	for i, b := range bills {
		refs[i] = b.Ref
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM maple_expenses WHERE ref = ANY($1)`, refs); err != nil {
			return fmt.Errorf("clear the sample expenses: %w", err)
		}
		for _, b := range bills {
			var id int64
			if err := tx.QueryRow(ctx, `INSERT INTO maple_expenses
				(ref, recorded_on, description, category, vendor, cost_centre, amount_ugx, due_on, receipt, status)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
				b.Ref, b.RecordedOn, b.Description, b.Category, b.Vendor, b.CostCentre, b.AmountUGX, b.DueOn, b.Receipt, b.Status).Scan(&id); err != nil {
				return fmt.Errorf("expense %s: %w", b.Ref, err)
			}
			for _, s := range b.Steps {
				if _, err := tx.Exec(ctx, `INSERT INTO maple_expense_steps (expense_id, by_name, action, note, at)
					VALUES ($1, $2, $3, $4, $5::date + time '09:00' AT TIME ZONE 'Africa/Kampala')`,
					id, s.By, s.Action, s.Note, s.At); err != nil {
					return fmt.Errorf("expense %s step %s: %w", b.Ref, s.Action, err)
				}
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(bills), nil
}
