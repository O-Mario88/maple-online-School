package books

// An integration's credential (Financial Integrations): sealed with AES-256-GCM under the API's integrations key, a
// random nonce in front of each sealed value, and shown only as a masked hint: the key's own prefix (such as sk_live_)
// and its last four characters.

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"errors"
	"fmt"
	"net/http"
	"regexp"
)

const (
	secretsKeyLength = 32
	hintVisible      = 4
	minSecretLength  = 12
	maxSecretLength  = 300
)

var (
	errNoSecretsKey = refused{http.StatusServiceUnavailable, "no_secrets_key", "Credential storage isn't set up on this server, so nothing can be connected yet."}
	secretPrefix    = regexp.MustCompile(`(?i)^[a-z]+_[a-z]+_`)
)

// WithSecretsKey is the 32-byte key integrations' credentials are sealed with; without it none can be stored.
func WithSecretsKey(key []byte) Option {
	return func(h *Handler) {
		if len(key) == secretsKeyLength {
			h.secretsKey = key
		}
	}
}

func (h *Handler) aead() (cipher.AEAD, error) {
	if h.secretsKey == nil {
		return nil, errNoSecretsKey
	}
	block, err := aes.NewCipher(h.secretsKey)
	if err != nil {
		return nil, fmt.Errorf("the integrations key: %w", err)
	}
	return cipher.NewGCM(block)
}

func (h *Handler) seal(secret string) ([]byte, error) {
	g, err := h.aead()
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, g.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, fmt.Errorf("a nonce: %w", err)
	}
	return g.Seal(nonce, nonce, []byte(secret), nil), nil
}

// IntegrationSecret opens the credential of the integration named, for the code that calls its provider.
func (h *Handler) IntegrationSecret(ctx context.Context, name string) (string, error) {
	g, err := h.aead()
	if err != nil {
		return "", err
	}
	var sealed []byte
	if err := h.pool.QueryRow(ctx, `SELECT secret_cipher FROM maple_integrations WHERE name = $1`, name).Scan(&sealed); err != nil {
		return "", fmt.Errorf("the credential of %s: %w", name, err)
	}
	if len(sealed) < g.NonceSize() {
		return "", errors.New("no credential is stored for " + name)
	}
	plain, err := g.Open(nil, sealed[:g.NonceSize()], sealed[g.NonceSize():], nil)
	if err != nil {
		return "", fmt.Errorf("open the credential of %s: %w", name, err)
	}
	return string(plain), nil
}

// maskSecret is the hint a credential is shown by.
func maskSecret(secret string) string {
	if len(secret) <= hintVisible*2 {
		return "••••"
	}
	return secretPrefix.FindString(secret) + "••••••••" + secret[len(secret)-hintVisible:]
}
