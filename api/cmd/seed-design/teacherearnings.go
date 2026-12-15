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
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// The teacher earnings design's ledger (teacher.earningsLedger.transactions, /teach/earnings) becomes the
// design teacher's earning records, so their earnings page and Maple Command's teacher payouts read it.
// What the sample shows from before those records is brought forward (teacher_brought_forward): the chart's
// earlier months by kind, the rest of the newest month's tiles, the earnings before the chart's months, and
// what was paid before the two payouts it lists. Its saved payout methods and those payouts are stored.
// The sample contradicts itself, so the seed follows its tiles: the newest month earns what its tiles say,
// not the chart's bar for it, and what was paid out is lifetime earnings less escrow and the available
// balance, not the 21.5M it lists. Its marketplace figure (46% of the month) already holds the resources sold,
// which the design adds a second time.

const earningsDateLayout = "2 Jan 2006"

var (
	earningSources  = map[string]string{"BYOS Class": "byos_class", "Marketplace Class": "marketplace_class", "Resource Sale": "resource_sale"}
	earningStatuses = map[string]string{"Completed": "completed", "In Escrow": "in_escrow"}
)

type earningSeed struct {
	source, description, status string
	students                    int
	amount                      int64
	earnedAt                    time.Time
}

func teacherEarningsFromExport(raw json.RawMessage) ([]earningSeed, error) {
	var ledger struct {
		Transactions []struct {
			Date        string `json:"date"`
			Type        string `json:"type"`
			Description string `json:"description"`
			Students    string `json:"students"`
			Amount      string `json:"amount"`
			Status      string `json:"status"`
		} `json:"transactions"`
	}
	if err := json.Unmarshal(raw, &ledger); err != nil {
		return nil, fmt.Errorf("read the earnings ledger: %w", err)
	}
	rows := make([]earningSeed, 0, len(ledger.Transactions))
	for _, tx := range ledger.Transactions {
		source, ok := earningSources[tx.Type]
		if !ok {
			return nil, fmt.Errorf("earning %q: unknown kind %q", tx.Description, tx.Type)
		}
		status, ok := earningStatuses[tx.Status]
		if !ok {
			return nil, fmt.Errorf("earning %q: unknown status %q", tx.Description, tx.Status)
		}
		amount, err := strconv.ParseInt(strings.ReplaceAll(tx.Amount, ",", ""), 10, 64)
		if err != nil || amount <= 0 {
			return nil, fmt.Errorf("earning %q: amount %q", tx.Description, tx.Amount)
		}
		day, err := time.ParseInLocation(earningsDateLayout, tx.Date, teacherHomeKampala)
		if err != nil {
			return nil, fmt.Errorf("earning %q: date %q: %w", tx.Description, tx.Date, err)
		}
		students, err := strconv.Atoi(tx.Students)
		if err != nil {
			students = 0 // a resource sale shows "—"
		}
		rows = append(rows, earningSeed{
			source: source, description: tx.Description, status: status, students: students, amount: amount,
			earnedAt: day.Add(12 * time.Hour),
		})
	}
	return rows, nil
}

type broughtForwardSeed struct {
	measure, period string
	amount          int64
}

type payoutMethodSeed struct {
	provider, label, detail string
	primary                 bool
}

type payoutSeed struct {
	provider, destination, reference string
	amount                           int64
	paidAt                           time.Time
}

type earningsHistory struct {
	carried []broughtForwardSeed
	methods []payoutMethodSeed
	payouts []payoutSeed
}

// ugx reads a sample amount such as "UGX 12,480,000" or "4,830,000".
func ugx(raw string) (int64, error) {
	digits := strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return r
		}
		return -1
	}, raw)
	return strconv.ParseInt(digits, 10, 64)
}

type sampleEarningsHistory struct {
	ByosEarnings        string `json:"byosEarnings"`
	MarketplaceEarnings string `json:"marketplaceEarnings"`
	UnlockedBalance     string `json:"unlockedBalance"`
	LifetimeEarnings    string `json:"lifetimeEarnings"`
	ResourcesSold       int64  `json:"resourcesSold"`
	MonthlyBars         []struct {
		Month   string  `json:"month"`
		ByosM   float64 `json:"byosM"`
		MarketM float64 `json:"marketM"`
	} `json:"monthlyBars"`
	SavedMethods []struct {
		Kind    string `json:"kind"`
		Title   string `json:"title"`
		Detail  string `json:"detail"`
		Primary bool   `json:"primary"`
	} `json:"savedMethods"`
	Payouts []struct {
		Provider    string `json:"provider"`
		Destination string `json:"destination"`
		Amount      string `json:"amount"`
		Reference   string `json:"reference"`
		PaidAt      string `json:"paidAt"`
	} `json:"payouts"`
}

// teacherEarningsHistoryFromExport works out what the sample brings forward from before its records.
func teacherEarningsHistoryFromExport(raw json.RawMessage, records []earningSeed) (earningsHistory, error) {
	var e sampleEarningsHistory
	if err := json.Unmarshal(raw, &e); err != nil {
		return earningsHistory{}, fmt.Errorf("read the earnings history: %w", err)
	}
	if len(e.MonthlyBars) == 0 {
		return earningsHistory{}, fmt.Errorf("the earnings sample has no months")
	}
	var amounts [4]int64
	for i, s := range []string{e.ByosEarnings, e.MarketplaceEarnings, e.UnlockedBalance, e.LifetimeEarnings} {
		n, err := ugx(s)
		if err != nil {
			return earningsHistory{}, fmt.Errorf("earnings amount %q: %w", s, err)
		}
		amounts[i] = n
	}
	byos, market, available, lifetime := amounts[0], amounts[1], amounts[2], amounts[3]
	newest, err := time.Parse("Jan 2006", e.MonthlyBars[len(e.MonthlyBars)-1].Month)
	if err != nil {
		return earningsHistory{}, fmt.Errorf("newest month: %w", err)
	}
	newestKey := newest.Format("2006-01")

	var h earningsHistory
	var recorded, escrow, carried int64
	newestRecorded := map[string]int64{}
	for _, r := range records {
		recorded += r.amount
		if r.status == "in_escrow" {
			escrow += r.amount
		}
		if r.earnedAt.Format("2006-01") == newestKey {
			newestRecorded[r.source] += r.amount
		}
	}
	add := func(measure, period string, amount int64) {
		if amount > 0 {
			h.carried = append(h.carried, broughtForwardSeed{measure, period, amount})
			carried += amount
		}
	}
	add("earned:byos_class", newestKey, byos-newestRecorded["byos_class"])
	// The sample's marketplace figure holds the resources sold too ("Marketplace & Resources").
	add("earned:marketplace_class", newestKey, market-newestRecorded["marketplace_class"]-newestRecorded["resource_sale"])
	for _, bar := range e.MonthlyBars[:len(e.MonthlyBars)-1] {
		m, err := time.Parse("Jan 2006", bar.Month)
		if err != nil {
			return earningsHistory{}, fmt.Errorf("month %q: %w", bar.Month, err)
		}
		add("earned:byos_class", m.Format("2006-01"), int64(math.Round(bar.ByosM*millions)))
		add("earned:marketplace_class", m.Format("2006-01"), int64(math.Round(bar.MarketM*millions)))
	}
	add("earned", "all", lifetime-recorded-carried)
	var soldRecorded int64
	for _, r := range records {
		if r.source == "resource_sale" && r.earnedAt.Format("2006-01") == newestKey {
			soldRecorded++
		}
	}
	if sold := e.ResourcesSold - soldRecorded; sold > 0 {
		h.carried = append(h.carried, broughtForwardSeed{"resources_sold", newestKey, sold})
	}

	var listed int64
	for _, p := range e.Payouts {
		amount, err := ugx(p.Amount)
		if err != nil {
			return earningsHistory{}, fmt.Errorf("payout %s: %w", p.Reference, err)
		}
		at, err := time.Parse(time.RFC3339, p.PaidAt)
		if err != nil {
			return earningsHistory{}, fmt.Errorf("payout %s: %w", p.Reference, err)
		}
		listed += amount
		h.payouts = append(h.payouts, payoutSeed{p.Provider, p.Destination, p.Reference, amount, at})
	}
	if paidBefore := lifetime - escrow - available - listed; paidBefore > 0 {
		h.carried = append(h.carried, broughtForwardSeed{"paid_out", "all", paidBefore})
	}
	for _, m := range e.SavedMethods {
		h.methods = append(h.methods, payoutMethodSeed{m.Kind, m.Title, m.Detail, m.Primary})
	}
	return h, nil
}

// seedTeacherEarnings replaces the design teacher's earning records with the sample ledger.
func seedTeacherEarnings(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, teacherEmail string) (int, error) {
	var teacher struct {
		EarningsLedger json.RawMessage `json:"earningsLedger"`
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil || len(teacher.EarningsLedger) == 0 {
		return 0, fmt.Errorf("the export has no sample earnings ledger: %v", err)
	}
	rows, err := teacherEarningsFromExport(teacher.EarningsLedger)
	if err != nil {
		return 0, err
	}
	history, err := teacherEarningsHistoryFromExport(teacher.EarningsLedger, rows)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var teacherID int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, teacherEmail).Scan(&teacherID); err != nil {
			return fmt.Errorf("find design teacher %s: %w", teacherEmail, err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM teacher_earning_records WHERE teacher_id = $1`, teacherID); err != nil {
			return fmt.Errorf("clear earnings: %w", err)
		}
		for _, r := range rows {
			if _, err := tx.Exec(ctx, `INSERT INTO teacher_earning_records
				(teacher_id, source_type, description, student_count, amount_minor, currency, status, earned_at)
				VALUES ($1, $2, $3, $4, $5, 'UGX', $6, $7)`,
				teacherID, r.source, r.description, r.students, r.amount, r.status, r.earnedAt); err != nil {
				return fmt.Errorf("store earning %q: %w", r.description, err)
			}
		}
		if err := storeEarningsHistory(ctx, tx, teacherID, history); err != nil {
			return err
		}
		return restateTeacherBroughtForward(ctx, tx, teacherID)
	})
	return len(rows), err
}

// clearEarningsHistory removes what the seed stored for the design teacher's payouts and history before.
var clearEarningsHistory = []string{
	`DELETE FROM teacher_payout_requests WHERE teacher_id = $1`,
	`DELETE FROM command_payout_requests WHERE teacher_id = $1`,
	`DELETE FROM teacher_payout_methods WHERE teacher_id = $1`,
	`DELETE FROM teacher_brought_forward WHERE teacher_id = $1 AND (measure IN ('earned', 'paid_out', 'resources_sold') OR measure LIKE 'earned:%')`,
}

func storeEarningsHistory(ctx context.Context, tx pgx.Tx, teacherID int64, h earningsHistory) error {
	for _, sql := range clearEarningsHistory {
		if _, err := tx.Exec(ctx, sql, teacherID); err != nil {
			return fmt.Errorf("clear earnings history: %w", err)
		}
	}
	for _, c := range h.carried {
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_brought_forward (teacher_id, measure, period, amount) VALUES ($1, $2, $3, $4)`,
			teacherID, c.measure, c.period, c.amount); err != nil {
			return fmt.Errorf("bring forward %s %s: %w", c.measure, c.period, err)
		}
	}
	methodIDs := map[string]int64{}
	for _, m := range h.methods {
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO teacher_payout_methods (teacher_id, provider, label, account_detail, is_primary)
			VALUES ($1, $2, $3, $4, $5) RETURNING id`, teacherID, m.provider, m.label, m.detail, m.primary).Scan(&id); err != nil {
			return fmt.Errorf("store payout method %s: %w", m.label, err)
		}
		methodIDs[m.provider] = id
	}
	for _, p := range h.payouts {
		method := pgtype.Int8{Int64: methodIDs[p.provider], Valid: methodIDs[p.provider] != 0}
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_payout_requests (teacher_id, method_id, provider, destination, amount_minor, status, reference, created_at)
			VALUES ($1, $2, $3, $4, $5, 'completed', $6, $7)`, teacherID, method, p.provider, p.destination, p.amount, p.reference, p.paidAt); err != nil {
			return fmt.Errorf("store payout %s: %w", p.reference, err)
		}
	}
	return nil
}

// restateTeacherBroughtForward posts the design teacher's balance brought forward into Maple's ledger (2120) again,
// so a reseed's history counts there too: the API brings each teacher forward only once.
func restateTeacherBroughtForward(ctx context.Context, tx pgx.Tx, teacherID int64) error {
	key := fmt.Sprintf("brought-forward:teacher:%d", teacherID)
	if _, err := tx.Exec(ctx, `SELECT set_config('maple.ledger_purge', 'on', true)`); err != nil {
		return fmt.Errorf("allow clearing the balance brought forward: %w", err)
	}
	for _, sql := range []string{
		`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE idempotency_key = $1)`,
		`DELETE FROM journal_entries WHERE idempotency_key = $1`,
	} {
		if _, err := tx.Exec(ctx, sql, key); err != nil {
			return fmt.Errorf("clear the teacher's balance brought forward: %w", err)
		}
	}
	if _, err := ledger.BringTeacherForward(ctx, tx, teacherID, time.Now()); err != nil {
		return fmt.Errorf("bring the teacher's balance forward: %w", err)
	}
	return nil
}
