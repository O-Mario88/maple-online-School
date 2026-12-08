package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The teacher earnings design's ledger (teacher.earningsLedger.transactions, /teach/earnings) becomes the
// design teacher's earning records, so their earnings page and Maple Command's teacher payouts read it.
// The sample's two payouts are not stored: they are older than the ledger and would pay out more than
// it holds.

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
		return nil
	})
	return len(rows), err
}
