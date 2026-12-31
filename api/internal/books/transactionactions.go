package books

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/signup"
)

// The Payment Transactions Centre's actions on Maple's own payments: record money received outside the gateways,
// refund through the provider that took a payment, ask a failed payment again, and email a receipt. A school's fee
// payments belong to the school's own Fees page.

const (
	txnSuccessful   = "Successful"
	txnPending      = "Pending"
	txnFailed       = "Failed"
	maxCustomerLen  = 120
	maxRefundReason = 200
	txnRefBytes     = 4
)

var (
	paymentReference = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9-]{2,39}$`)
	// manualMethods are the ways money reaches Maple outside the gateways.
	manualMethods = []string{"Bank Transfer", "Cash", "Mobile Money", "Cheque"}
	// methodProvider is how the page names a payment taken through a provider, by method.
	methodProvider = map[string]string{"mtn_momo": "Mobile Money", "airtel_money": "Airtel Money", "mpesa": "M-Pesa", "card": "Card"}
)

// newTxnReference is a reference for a payment a provider confirmed: TRX- and eight hex digits.
func newTxnReference() (string, error) {
	b := make([]byte, txnRefBytes)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("payment reference: %w", err)
	}
	return "TRX-" + strings.ToUpper(hex.EncodeToString(b)), nil
}

func paymentID(r *http.Request) (int64, error) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		return 0, refused{http.StatusNotFound, "not_found", "There is no such payment."}
	}
	return id, nil
}

// onPayment runs a change to one of Maple's payments in a transaction and answers the payment as it now stands, with
// any refund waiting for a second admin.
func (h *Handler) onPayment(w http.ResponseWriter, r *http.Request, what string, status int, apply func(tx pgx.Tx, q *dbgen.Queries, m dbgen.MaplePayment) error) {
	id, err := paymentID(r)
	if err != nil {
		fail(w, what, err)
		return
	}
	var out Transaction
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		m, err := q.LockMaplePayment(r.Context(), id)
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{http.StatusNotFound, "not_found", "There is no such payment."}
		}
		if err != nil {
			return err
		}
		if err := apply(tx, q, m); err != nil {
			return err
		}
		out, err = paymentNow(r.Context(), tx, id)
		return err
	})
	if err != nil {
		fail(w, what, err)
		return
	}
	httpx.WriteJSON(w, status, map[string]any{"transaction": out})
}

// recordPayment records money received outside the gateways, such as a bank deposit or cash at the office.
func (h *Handler) recordPayment(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Reference string `json:"reference"`
		Customer  string `json:"customer"`
		AmountUGX int64  `json:"amount_ugx"`
		Provider  string `json:"provider"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Fill in the payment's details.")
		return
	}
	ref, customer := strings.TrimSpace(in.Reference), strings.TrimSpace(in.Customer)
	problem := ""
	switch {
	case ref == "":
		problem = "Enter the payment reference."
	case !paymentReference.MatchString(ref):
		problem = "A reference is 3 to 40 letters, digits or dashes."
	case customer == "" || len(customer) > maxCustomerLen:
		problem = "Who paid?"
	case in.AmountUGX <= 0:
		problem = "Enter an amount above zero."
	case !slices.Contains(manualMethods, in.Provider):
		problem = "Choose how the money came: bank transfer, cash, mobile money or cheque."
	}
	if problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
		return
	}
	q := dbgen.New(h.pool)
	id, err := q.AddMaplePayment(r.Context(), dbgen.AddMaplePaymentParams{
		Reference: ref, At: pgtype.Timestamptz{Time: h.now(), Valid: true}, Customer: customer, CustomerKind: "Institution",
		Type: "Manual Payment", Provider: in.Provider, AmountUgx: in.AmountUGX, Status: txnSuccessful,
		RecordedBy: pgtype.Int8{Int64: identity.UserFrom(r.Context()).ID, Valid: true},
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusConflict, "duplicate", fmt.Sprintf("Reference %s is already recorded.", ref))
		return
	}
	if err != nil {
		fail(w, "record payment", err)
		return
	}
	m, err := q.LockMaplePayment(r.Context(), id)
	if err != nil {
		fail(w, "record payment", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"transaction": mapleTransaction(m)})
}

// retryTransaction asks a failed payment again through the provider for the way the payer pays; it counts once the
// provider's signed confirmation arrives.
func (h *Handler) retryTransaction(w http.ResponseWriter, r *http.Request) {
	h.onPayment(w, r, "retry payment", http.StatusAccepted, func(_ pgx.Tx, q *dbgen.Queries, m dbgen.MaplePayment) error {
		if m.Status != txnFailed {
			return refused{http.StatusConflict, "not_failed", "Only failed payments can be retried."}
		}
		provider := h.providers[m.Method]
		if provider == nil {
			return refused{http.StatusServiceUnavailable, "no_provider", "No payment provider is set up for this payment method."}
		}
		ref, err := provider.Charge(r.Context(), finance.Charge{PaymentID: m.ID, AmountMinor: m.AmountUgx * accessMinorPerUGX, Currency: ugx, Phone: m.Phone, Method: m.Method})
		if err != nil {
			return refused{http.StatusBadGateway, "provider_failed", "The payment provider didn't take the request. Try again shortly."}
		}
		return q.RetryMaplePayment(r.Context(), dbgen.RetryMaplePaymentParams{ID: m.ID, Gateway: provider.Name(), GatewayRef: pgtype.Text{String: ref, Valid: true}})
	})
}

func paymentReceipt(m dbgen.MaplePayment) signup.Message {
	return signup.Message{
		To:      m.Email,
		Subject: fmt.Sprintf("Your %s receipt %s", maple, m.Reference),
		Body: fmt.Sprintf("Dear %s,\n\n%s received %s from you on %s for %s, through %s (reference %s).\n\nThank you.\n\n%s\n",
			m.Customer, maple, money(m.AmountUgx*accessMinorPerUGX, ugx), m.At.Time.In(eat).Format("2 January 2006"),
			strings.ToLower(m.Type), m.Provider, m.Reference, maple),
	}
}

// emailReceipt emails a successful payment's receipt to the payer.
func (h *Handler) emailReceipt(w http.ResponseWriter, r *http.Request) {
	h.onPayment(w, r, "email receipt", http.StatusOK, func(_ pgx.Tx, _ *dbgen.Queries, m dbgen.MaplePayment) error {
		switch {
		case m.Status != txnSuccessful:
			return refused{http.StatusConflict, "no_receipt", "Only a successful payment has a receipt."}
		case m.Email == "":
			return refused{http.StatusConflict, "no_email", fmt.Sprintf("No email address is on file for %s.", m.Customer)}
		case h.mail == nil:
			return refused{http.StatusServiceUnavailable, "no_mail", "Email isn't set up."}
		}
		return h.mail.Send(r.Context(), paymentReceipt(m))
	})
}

// confirmPayment settles a payment asked again when its provider's signed confirmation arrives. It answers
// finance.ErrNotFound for a reference that isn't one of Maple's payments.
func (h *Handler) confirmPayment(ctx context.Context, q *dbgen.Queries, provider, ref string, ok bool, amount int64, currency, reason string) error {
	m, err := q.MaplePaymentByGateway(ctx, dbgen.MaplePaymentByGatewayParams{Gateway: provider, GatewayRef: pgtype.Text{String: ref, Valid: true}})
	if errors.Is(err, pgx.ErrNoRows) {
		return finance.ErrNotFound
	}
	if err != nil {
		return err
	}
	if m.Status != txnPending {
		return nil
	}
	if !ok {
		return q.SettleMaplePayment(ctx, dbgen.SettleMaplePaymentParams{ID: m.ID, Status: txnFailed, Reason: nonEmpty(reason, "The payment didn't go through.")})
	}
	if amount != m.AmountUgx*accessMinorPerUGX || !strings.EqualFold(currency, ugx) {
		return finance.ErrMismatch
	}
	return q.SettleMaplePayment(ctx, dbgen.SettleMaplePaymentParams{ID: m.ID, Status: txnSuccessful})
}

// recordRecovered adds a subscription's recovered payment to Maple's payments.
func recordRecovered(ctx context.Context, q *dbgen.Queries, x dbgen.LockCommandSubscriptionRow, s Subscription, p dbgen.PaymentRetryByReferenceRow, gateway, gatewayRef, email string, at time.Time) error {
	ref, err := newTxnReference()
	if err != nil {
		return err
	}
	kind := "Learner"
	if x.SchoolID.Valid {
		kind = "Institution"
	}
	_, err = q.AddMaplePayment(ctx, dbgen.AddMaplePaymentParams{
		Reference: ref, At: pgtype.Timestamptz{Time: at, Valid: true}, Customer: x.Name, CustomerKind: kind, CustomerRef: s.Reference,
		Email: email, Type: "Subscription", Provider: nonEmpty(methodProvider[x.PayMethod], "Card"), Gateway: gateway,
		GatewayRef: pgtype.Text{String: gatewayRef, Valid: true}, Method: x.PayMethod, Phone: x.PayPhone,
		AmountUgx: p.AmountMinor / accessMinorPerUGX, Status: txnSuccessful, SubscriptionID: pgtype.Int8{Int64: x.ID, Valid: true},
	})
	return err
}
