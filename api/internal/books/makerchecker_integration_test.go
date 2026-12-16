package books_test

import (
	"context"
	"fmt"
	"testing"
	"time"
)

// Maker-checker in the database (Edwin's audit and WHT spec, 12 Dec 2026, section 3; phase 27f): whatever the app
// does, the database refuses an admin approving the expense they recorded and a teacher approving their own payout.
func TestTheDatabaseKeepsTheMakerAndTheCheckerApart(t *testing.T) {
	w, _, _ := payWorld(t)
	ctx := t.Context()
	admin, other := w.Person("admin", "", 0), w.Person("admin", "", 0)
	stamp := time.Now().UnixNano() % 100_000

	var expense int64
	if err := w.Pool.QueryRow(ctx, `INSERT INTO maple_expenses (ref, recorded_on, description, category, vendor, cost_centre, amount_ugx, due_on)
		VALUES ($1, current_date, 'Maker-checker test', 'Cloud & Infra', 'Test vendor', 'Engineering', 1000, current_date) RETURNING id`,
		fmt.Sprintf("EXP-2099-%05d", stamp)).Scan(&expense); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_expenses WHERE id = $1`, expense) })
	if _, err := w.Pool.Exec(ctx, `INSERT INTO maple_expense_steps (expense_id, by_user_id, by_name, action) VALUES ($1, $2, 'Maker', 'recorded')`, expense, admin); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO maple_expense_steps (expense_id, by_user_id, by_name, action) VALUES ($1, $2, 'Maker', 'approved')`, expense, admin); err == nil {
		t.Error("the database lets an admin approve the expense they recorded")
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO maple_expense_steps (expense_id, by_user_id, by_name, action) VALUES ($1, $2, 'Checker', 'approved')`, expense, other); err != nil {
		t.Errorf("another admin approves it: %v", err)
	}

	teacher := w.Person("teacher", "", 0)
	var request int64
	if err := w.Pool.QueryRow(ctx, `INSERT INTO command_payout_requests (reference, teacher_id, amount_ugx, method, risk)
		VALUES ($1, $2, 1000, 'MoMo', 'Low') RETURNING id`, fmt.Sprintf("PO-99%05d", stamp), teacher).Scan(&request); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO command_payout_approvals (request_id, by_user_id, by_name) VALUES ($1, $2, 'Self')`, request, teacher); err == nil {
		t.Error("the database lets a teacher approve their own payout")
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO command_payout_approvals (request_id, by_user_id, by_name) VALUES ($1, $2, 'Checker')`, request, other); err != nil {
		t.Errorf("an admin approves it: %v", err)
	}
}
