package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Maple Command › Finance › Corporate General Ledger (commandCenter.platformFinance.ledger):
// stores Maple's corporate chart of accounts, opening & October journal entries with balanced lines,
// financial periods, bank reconciliation items, and brought-forward count & trend figures.

type ledgerSeed struct {
	accounts     []glAccountSeed
	entries      []glEntrySeed
	periods      []glPeriodSeed
	bankItems    []glBankItemSeed
	bankStmtUGX  int64
	journalCount int64
	trendLabels  []string
	trendRev     []float64
	trendExp     []float64
}

type glAccountSeed struct {
	code, name, accType, sub, status string
}

type glLineSeed struct {
	account string
	debit   int64
	credit  int64
}

type glEntrySeed struct {
	id, date, description, source, route, status, createdBy, postedBy string
	lines                                                             []glLineSeed
}

type glPeriodSeed struct {
	name, start, end, status, requestedBy, closedBy string
}

type glBankItemSeed struct {
	id, description string
	amount          int64
	booked          bool
}

func ledgerFromExport(raw json.RawMessage) (ledgerSeed, error) {
	var led struct {
		Accounts []struct {
			Code   string `json:"code"`
			Name   string `json:"name"`
			Type   string `json:"type"`
			Sub    string `json:"sub"`
			Status string `json:"status"`
		} `json:"accounts"`
		Entries []struct {
			ID          string `json:"id"`
			Date        string `json:"date"`
			Description string `json:"description"`
			Source      string `json:"source"`
			Route       string `json:"route"`
			Status      string `json:"status"`
			CreatedBy   string `json:"createdBy"`
			PostedBy    string `json:"postedBy"`
			Lines       []struct {
				Account string `json:"account"`
				Debit   int64  `json:"debit"`
				Credit  int64  `json:"credit"`
			} `json:"lines"`
		} `json:"entries"`
		JournalCount int64 `json:"journalCount"`
		Periods      []struct {
			Name        string `json:"name"`
			Start       string `json:"start"`
			End         string `json:"end"`
			Status      string `json:"status"`
			RequestedBy string `json:"requestedBy"`
			ClosedBy    string `json:"closedBy"`
		} `json:"periods"`
		Bank struct {
			Statement int64 `json:"statement"`
		} `json:"bank"`
		BankItems []struct {
			ID          string `json:"id"`
			Description string `json:"description"`
			Amount      int64  `json:"amount"`
			Booked      bool   `json:"booked"`
		} `json:"bankItems"`
		IncomeTrend struct {
			Labels   []string  `json:"labels"`
			Revenue  []float64 `json:"revenue"`
			Expenses []float64 `json:"expenses"`
		} `json:"incomeTrend"`
	}
	if err := json.Unmarshal(raw, &led); err != nil {
		return ledgerSeed{}, fmt.Errorf("read ledger export: %w", err)
	}
	if len(led.Accounts) == 0 || len(led.Entries) == 0 {
		return ledgerSeed{}, fmt.Errorf("ledger export has no accounts or entries")
	}
	out := ledgerSeed{
		bankStmtUGX:  led.Bank.Statement,
		journalCount: led.JournalCount,
		trendLabels:  led.IncomeTrend.Labels,
		trendRev:     led.IncomeTrend.Revenue,
		trendExp:     led.IncomeTrend.Expenses,
	}
	for _, a := range led.Accounts {
		st := a.Status
		if st == "" {
			st = "Active"
		}
		out.accounts = append(out.accounts, glAccountSeed{code: a.Code, name: a.Name, accType: a.Type, sub: a.Sub, status: st})
	}
	for _, e := range led.Entries {
		ent := glEntrySeed{
			id: e.ID, date: e.Date, description: e.Description, source: e.Source,
			route: e.Route, status: e.Status, createdBy: e.CreatedBy, postedBy: e.PostedBy,
		}
		var dr, cr int64
		for _, l := range e.Lines {
			dr += l.Debit
			cr += l.Credit
			ent.lines = append(ent.lines, glLineSeed{account: l.Account, debit: l.Debit, credit: l.Credit})
		}
		if dr != cr {
			return ledgerSeed{}, fmt.Errorf("journal %s out of balance: dr=%d cr=%d", e.ID, dr, cr)
		}
		out.entries = append(out.entries, ent)
	}
	for _, p := range led.Periods {
		out.periods = append(out.periods, glPeriodSeed{
			name: p.Name, start: p.Start, end: p.End, status: p.Status,
			requestedBy: p.RequestedBy, closedBy: p.ClosedBy,
		})
	}
	for _, bi := range led.BankItems {
		out.bankItems = append(out.bankItems, glBankItemSeed{
			id: bi.ID, description: bi.Description, amount: bi.Amount, booked: bi.Booked,
		})
	}
	return out, nil
}

// The design's Accounting tiles show each statement figure's change on the same day last
// year. The books start this year, so last year's figures are stored brought forward, chosen
// so the API's figures over this year's journals give the design's changes.
var ledgerDesignChanges = map[string]float64{"assets": 0.119, "revenue": 0.182, "expenses": 0.146, "surplus": 0.278}

// ledgerLastYear works out this year's statement figures from the posted journals, as the
// page does, and gives last year's figures that make the design's changes.
func ledgerLastYear(seed ledgerSeed) map[string]int64 {
	kind := map[string]string{}
	for _, a := range seed.accounts {
		kind[a.code] = a.accType
	}
	sums := map[string]int64{}
	for _, e := range seed.entries {
		if e.status != "Posted" && e.status != "Reversing" {
			continue
		}
		for _, l := range e.lines {
			sums[kind[l.account]] += l.debit - l.credit
		}
	}
	now := map[string]int64{"assets": sums["Asset"], "revenue": -sums["Income"], "expenses": sums["Expense"]}
	now["surplus"] = now["revenue"] - now["expenses"]
	out := map[string]int64{}
	for m, d := range ledgerDesignChanges {
		out[m] = int64(math.Round(float64(now[m]) / (1 + d)))
	}
	return out
}

func seedGeneralLedger(ctx context.Context, pool *pgxpool.Pool, pages pagesExport) (int, error) {
	var cc struct {
		PlatformFinance struct {
			Ledger json.RawMessage `json:"ledger"`
		} `json:"platformFinance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &cc); err != nil || len(cc.PlatformFinance.Ledger) == 0 {
		return 0, fmt.Errorf("the export has no commandCenter.platformFinance.ledger: %v", err)
	}
	seed, err := ledgerFromExport(cc.PlatformFinance.Ledger)
	if err != nil {
		return 0, err
	}

	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM maple_gl_bank_items`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_gl_lines`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_gl_entries`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_gl_periods`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_gl_accounts`); err != nil {
			return err
		}

		for i, a := range seed.accounts {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_gl_accounts (code, name, account_type, sub_type, status, position)
				VALUES ($1, $2, $3, $4, $5, $6)`,
				a.code, a.name, a.accType, a.sub, a.status, i); err != nil {
				return fmt.Errorf("insert gl account %s: %w", a.code, err)
			}
		}

		for _, e := range seed.entries {
			var postedAt *string
			if e.status == "Posted" {
				d := e.date
				postedAt = &d
			}
			var eid int64
			if err := tx.QueryRow(ctx, `
				INSERT INTO maple_gl_entries (journal_no, entry_date, description, source, source_route, status, created_by, posted_by, posted_at)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
				RETURNING id`,
				e.id, e.date, e.description, e.source, e.route, e.status, e.createdBy, e.postedBy, postedAt).Scan(&eid); err != nil {
				return fmt.Errorf("insert gl entry %s: %w", e.id, err)
			}
			for j, l := range e.lines {
				if _, err := tx.Exec(ctx, `
					INSERT INTO maple_gl_lines (entry_id, account_code, debit_ugx, credit_ugx, position)
					VALUES ($1, $2, $3, $4, $5)`,
					eid, l.account, l.debit, l.credit, j); err != nil {
					return fmt.Errorf("insert gl line %s/%s: %w", e.id, l.account, err)
				}
			}
		}

		for i, p := range seed.periods {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_gl_periods (name, starts_on, ends_on, status, requested_by, closed_by, position)
				VALUES ($1, $2, $3, $4, $5, $6, $7)`,
				p.name, p.start, p.end, p.status, p.requestedBy, p.closedBy, i); err != nil {
				return fmt.Errorf("insert gl period %s: %w", p.name, err)
			}
		}

		for i, bi := range seed.bankItems {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_gl_bank_items (code, description, amount_ugx, booked, position)
				VALUES ($1, $2, $3, $4, $5)`,
				bi.id, bi.description, bi.amount, bi.booked, i); err != nil {
				return fmt.Errorf("insert gl bank item %s: %w", bi.id, err)
			}
		}

		if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = 'ledger'`); err != nil {
			return err
		}
		putBF := func(measure, period string, val int64) error {
			_, err := tx.Exec(ctx, `
				INSERT INTO maple_brought_forward (page, measure, period, amount)
				VALUES ('ledger', $1, $2, $3)`, measure, period, val)
			return err
		}
		if err := putBF("journal_count", "all", seed.journalCount-int64(len(seed.entries))); err != nil {
			return err
		}
		if err := putBF("bank_statement_ugx", "all", seed.bankStmtUGX); err != nil {
			return err
		}
		for m, v := range ledgerLastYear(seed) {
			if err := putBF("previous:"+m, "all", v); err != nil {
				return err
			}
		}
		for i, lbl := range seed.trendLabels {
			period, ok := arMonthPeriod[lbl]
			if !ok || i >= len(seed.trendRev) || i >= len(seed.trendExp) {
				continue
			}
			if err := putBF("trend_revenue", period, int64(math.Round(seed.trendRev[i]))); err != nil {
				return err
			}
			if err := putBF("trend_expenses", period, int64(math.Round(seed.trendExp[i]))); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(seed.entries), nil
}
