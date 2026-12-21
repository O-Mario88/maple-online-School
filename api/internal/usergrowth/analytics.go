package usergrowth

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
)

const analyticsTimeout = 5 * time.Second

var errNoAnalytics = errors.New("usergrowth: analytics not configured")

// Analytics is Maple's Python service, which turns the counts Go reads into rates, comparisons and segments.
type Analytics struct {
	base   string
	client *http.Client
}

// NewAnalytics reaches the service at base.
func NewAnalytics(base string) *Analytics {
	return &Analytics{base: strings.TrimRight(base, "/"), client: &http.Client{Timeout: analyticsTimeout}}
}

// ask posts the counts to one of the service's rollups and reads its answer into out.
func (a *Analytics) ask(ctx context.Context, path string, counts, out any) error {
	if a == nil || a.base == "" {
		return errNoAnalytics
	}
	body, err := json.Marshal(counts)
	if err != nil {
		return fmt.Errorf("%s: %w", path, err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, a.base+path, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("%s: %w", path, err)
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := a.client.Do(req)
	if err != nil {
		return fmt.Errorf("%s: %w", path, err)
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("%s: status %d", path, res.StatusCode)
	}
	if err := json.NewDecoder(res.Body).Decode(out); err != nil {
		return fmt.Errorf("%s: %w", path, err)
	}
	return nil
}
