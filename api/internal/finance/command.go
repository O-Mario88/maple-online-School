package finance

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	commandTransactionsPath = "/api/v1/command/transactions/"
	platformAdminRole       = "admin"
	commandCurrency         = "UGX"
)

// CommandTransactions is every school's fee payments as Maple's admins see them.
type CommandTransactions struct {
	Currency     string               `json:"currency"`
	Totals       CommandPaymentTotals `json:"totals"`
	Transactions []CommandTransaction `json:"transactions"`
}

// CommandPaymentTotals counts payments by state; CollectedMinor is in Currency only.
type CommandPaymentTotals struct {
	CollectedMinor int64 `json:"collected_minor"`
	Successful     int64 `json:"successful"`
	Pending        int64 `json:"pending"`
	Failed         int64 `json:"failed"`
	Reversed       int64 `json:"reversed"`
}

// CommandTransaction is one fee payment, without the payer's number, the learner or the provider's reference.
type CommandTransaction struct {
	ID            int64      `json:"id"`
	School        string     `json:"school"`
	Invoice       string     `json:"invoice"`
	Method        string     `json:"method"`
	Provider      string     `json:"provider"`
	AmountMinor   int64      `json:"amount_minor"`
	Currency      string     `json:"currency"`
	Status        string     `json:"status"`
	Receipt       *string    `json:"receipt"`
	FailureReason string     `json:"failure_reason"`
	CreatedAt     time.Time  `json:"created_at"`
	CompletedAt   *time.Time `json:"completed_at"`
}

// CommandTransactions reads the newest fee payments across every school.
func (s *PostgresStore) CommandTransactions(ctx context.Context) (CommandTransactions, error) {
	totals, err := s.q.CommandPaymentTotals(ctx, commandCurrency)
	if err != nil {
		return CommandTransactions{}, fmt.Errorf("payment totals: %w", err)
	}
	rows, err := s.q.CommandPayments(ctx)
	if err != nil {
		return CommandTransactions{}, fmt.Errorf("list payments: %w", err)
	}
	out := CommandTransactions{
		Currency: commandCurrency,
		Totals: CommandPaymentTotals{
			CollectedMinor: totals.CollectedMinor, Successful: totals.Successful,
			Pending: totals.Pending, Failed: totals.Failed, Reversed: totals.Reversed,
		},
		Transactions: make([]CommandTransaction, 0, len(rows)),
	}
	for _, r := range rows {
		out.Transactions = append(out.Transactions, toCommandTransaction(r))
	}
	return out, nil
}

func toCommandTransaction(r dbgen.CommandPaymentsRow) CommandTransaction {
	t := CommandTransaction{
		ID: r.ID, School: r.School, Invoice: r.Invoice, Method: r.Method, Provider: r.Provider,
		AmountMinor: r.AmountMinor, Currency: r.Currency, Status: r.Status,
		FailureReason: r.FailureReason, CreatedAt: r.CreatedAt.Time,
	}
	if r.Receipt != "" {
		receipt := r.Receipt
		t.Receipt = &receipt
	}
	if r.CompletedAt.Valid {
		done := r.CompletedAt.Time
		t.CompletedAt = &done
	}
	return t
}

func (h *Handler) commandTransactions(w http.ResponseWriter, r *http.Request) {
	if identity.UserFrom(r.Context()).Role != platformAdminRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only Maple's platform admins see every school's payments.")
		return
	}
	out, err := h.store.CommandTransactions(r.Context())
	if err != nil {
		serverError(w, "command transactions", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, http.StatusOK, out)
}
