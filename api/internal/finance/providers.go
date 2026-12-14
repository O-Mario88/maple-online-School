package finance

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"strings"
)

// Charge asks a provider to collect money, for example a mobile money
// prompt on the payer's phone.
type Charge struct {
	PaymentID   int64
	AmountMinor int64
	Currency    string
	Phone       string
	Method      string
}

// Provider collects money and later confirms it through a signed webhook.
type Provider interface {
	// Name identifies the provider in webhook paths and payment records.
	Name() string
	// Charge starts a collection and returns the provider's reference.
	Charge(ctx context.Context, c Charge) (string, error)
}

// Payments configures money collection. Providers maps a payment method
// (mtn_momo, airtel_money, card) to whoever collects it; a method with no
// provider is refused rather than faked.
type Payments struct {
	WebhookSecret []byte
	Providers     map[string]Provider
	// Others settle payments the same providers took for something other than school fees (Maple's own
	// invoices), when a webhook's reference isn't a school payment.
	Others []Confirmer
	// Deliveries counts each signed provider delivery for Maple's Financial Integrations: the provider, the event,
	// whether it failed, how long it took and, for a failure, what went wrong. Nil counts nothing.
	Deliveries func(ctx context.Context, source, event string, failed bool, ms int64, issue string)
}

// Confirmer settles a provider's confirmation for payments it started. It answers ErrNotFound for a
// reference that isn't its own.
type Confirmer interface {
	Confirm(ctx context.Context, provider, ref string, ok bool, amountMinor int64, currency, reason string) error
}

// Refunder is a provider that can send part or all of a payment it took back to the payer.
type Refunder interface {
	// Refund returns amountMinor of the payment with the provider's reference ref, and answers the refund's reference.
	Refund(ctx context.Context, ref string, amountMinor int64, currency string) (string, error)
}

// Sandbox is a provider for development and tests: it never moves money,
// and payments only complete when a correctly signed webhook confirms them.
type Sandbox struct{}

func (Sandbox) Name() string { return "sandbox" }

func (Sandbox) Charge(_ context.Context, _ Charge) (string, error) {
	return sandboxReference("sbx_")
}

// Refund accepts every refund without moving money.
func (Sandbox) Refund(_ context.Context, _ string, _ int64, _ string) (string, error) {
	return sandboxReference("sbx_rf_")
}

// Payer is a provider that can send money out, such as a teacher's payout to their mobile money number.
type Payer interface {
	// Payout sends amountMinor to destination and answers the payout's reference.
	Payout(ctx context.Context, destination string, amountMinor int64, currency string) (string, error)
}

// Payout accepts every payout without moving money.
func (Sandbox) Payout(_ context.Context, _ string, _ int64, _ string) (string, error) {
	return sandboxReference("sbx_po_")
}

func sandboxReference(prefix string) (string, error) {
	b := make([]byte, 12)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("sandbox reference: %w", err)
	}
	return prefix + hex.EncodeToString(b), nil
}

// signatureHeader carries "sha256=<hex HMAC of the raw body>".
const signatureHeader = "X-Maple-Signature"

// validSignature checks a webhook body against its signature in constant time.
func validSignature(secret, body []byte, header string) bool {
	if len(secret) == 0 {
		return false
	}
	got, ok := strings.CutPrefix(header, "sha256=")
	if !ok {
		return false
	}
	mac := hmac.New(sha256.New, secret)
	mac.Write(body)
	return hmac.Equal([]byte(got), []byte(hex.EncodeToString(mac.Sum(nil))))
}
