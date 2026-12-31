package ledger

// The payment provider behind money in clearing (Settlements, phase 23g): each receipt or refund that moves money
// into or out of a clearing account names the provider that holds it, so a day's money is settled provider by
// provider, as the provider deposits it.

// MetaProvider is the entry metadata key that names the payment provider.
const MetaProvider = "provider"

// methodProvider is the provider each gateway payment method is taken through.
var methodProvider = map[string]string{"mtn_momo": "MTN MoMo", "airtel_money": "Airtel Money", "mpesa": "M-Pesa", "card": "Flutterwave"}

// ProviderFor names the provider a payment method is taken through, or "" for money outside the gateways.
func ProviderFor(method string) string { return methodProvider[method] }

// WithProvider is the entry with its provider kept in its metadata; the entry it was given is left as it was.
func (e Entry) WithProvider(provider string) Entry {
	if provider == "" {
		return e
	}
	meta := make(map[string]any, len(e.Metadata)+1)
	for k, v := range e.Metadata {
		meta[k] = v
	}
	meta[MetaProvider] = provider
	e.Metadata = meta
	return e
}
