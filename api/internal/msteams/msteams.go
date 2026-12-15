// Package msteams makes Microsoft Teams meetings for Maple's live classes through Microsoft Graph
// (docs/live-classes-teams.md, TM2). It signs in as Maple's app registration with client credentials and
// makes each meeting for one organizer account that a Teams application access policy lets the app act for.
package msteams

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

const (
	defaultLoginURL = "https://login.microsoftonline.com"
	defaultGraphURL = "https://graph.microsoft.com/v1.0"
	graphScope      = "https://graph.microsoft.com/.default"
	// tokenMargin renews a token a little before Microsoft says it expires.
	tokenMargin = time.Minute
	// maxBody caps how much of Microsoft's answer is read.
	maxBody = 1 << 20
)

var errNotConfigured = errors.New("microsoft teams isn't configured")

// Config is Maple's app registration and organizer (MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET,
// MS_TEAMS_ORGANIZER). LoginURL and GraphURL are left empty except in tests.
type Config struct {
	TenantID, ClientID, ClientSecret, Organizer string
	LoginURL, GraphURL                          string
}

// Meeting is a Teams meeting Maple made: Graph's id for it and the link people join with.
type Meeting struct {
	ID, JoinURL string
}

// Client makes Teams meetings. A nil Client, or one missing a setting, is off.
type Client struct {
	cfg  Config
	http *http.Client
	// download has no overall timeout: an hour's recording takes a while. Its context bounds it.
	download *http.Client

	mu      sync.Mutex
	token   string
	expires time.Time
}

// New returns a client for cfg; a nil httpClient uses one with a 20-second timeout.
func New(cfg Config, httpClient *http.Client) *Client {
	if cfg.LoginURL == "" {
		cfg.LoginURL = defaultLoginURL
	}
	if cfg.GraphURL == "" {
		cfg.GraphURL = defaultGraphURL
	}
	download := httpClient
	if httpClient == nil {
		httpClient = &http.Client{Timeout: 20 * time.Second}
		download = &http.Client{}
	}
	return &Client{cfg: cfg, http: httpClient, download: download}
}

// Enabled says whether every setting is there.
func (c *Client) Enabled() bool {
	return c != nil && c.cfg.TenantID != "" && c.cfg.ClientID != "" && c.cfg.ClientSecret != "" && c.cfg.Organizer != ""
}

// CreateMeeting makes a Teams meeting for subject from start to end.
func (c *Client) CreateMeeting(ctx context.Context, subject string, start, end time.Time) (Meeting, error) {
	if !c.Enabled() {
		return Meeting{}, errNotConfigured
	}
	token, err := c.accessToken(ctx)
	if err != nil {
		return Meeting{}, err
	}
	// Every live class is recorded (Edwin, 15 Dec 2026); the recording becomes the lesson's recorded lesson.
	body, err := json.Marshal(map[string]any{
		"subject":             subject,
		"startDateTime":       start.UTC().Format(time.RFC3339),
		"endDateTime":         end.UTC().Format(time.RFC3339),
		"recordAutomatically": true,
	})
	if err != nil {
		return Meeting{}, fmt.Errorf("teams meeting body: %w", err)
	}
	endpoint := c.cfg.GraphURL + "/users/" + url.PathEscape(c.cfg.Organizer) + "/onlineMeetings"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return Meeting{}, fmt.Errorf("teams meeting request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	var out struct {
		ID         string `json:"id"`
		JoinWebURL string `json:"joinWebUrl"`
	}
	if err := c.do(req, http.StatusCreated, &out); err != nil {
		return Meeting{}, fmt.Errorf("make teams meeting: %w", err)
	}
	if out.ID == "" || out.JoinWebURL == "" {
		return Meeting{}, errors.New("make teams meeting: microsoft returned no meeting link")
	}
	return Meeting{ID: out.ID, JoinURL: out.JoinWebURL}, nil
}

// accessToken signs in with client credentials, reusing the token until shortly before it expires.
func (c *Client) accessToken(ctx context.Context) (string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.token != "" && time.Now().Before(c.expires) {
		return c.token, nil
	}
	form := url.Values{
		"grant_type": {"client_credentials"}, "client_id": {c.cfg.ClientID},
		"client_secret": {c.cfg.ClientSecret}, "scope": {graphScope},
	}
	endpoint := c.cfg.LoginURL + "/" + url.PathEscape(c.cfg.TenantID) + "/oauth2/v2.0/token"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return "", fmt.Errorf("microsoft sign-in request: %w", err)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	var out struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
	}
	if err := c.do(req, http.StatusOK, &out); err != nil {
		return "", fmt.Errorf("microsoft sign-in: %w", err)
	}
	if out.AccessToken == "" {
		return "", errors.New("microsoft sign-in: no token returned")
	}
	c.token = out.AccessToken
	c.expires = time.Now().Add(time.Duration(out.ExpiresIn)*time.Second - tokenMargin)
	return c.token, nil
}

// do sends req and decodes a want answer into out. Other answers become an error with Microsoft's code only.
func (c *Client) do(req *http.Request, want int, out any) error {
	res, err := c.http.Do(req)
	if err != nil {
		return fmt.Errorf("reach microsoft: %w", err)
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, maxBody))
	if err != nil {
		return fmt.Errorf("read microsoft's answer: %w", err)
	}
	if res.StatusCode != want {
		return fmt.Errorf("microsoft answered %d %s", res.StatusCode, errorCode(raw))
	}
	if err := json.Unmarshal(raw, out); err != nil {
		return fmt.Errorf("decode microsoft's answer: %w", err)
	}
	return nil
}

// errorCode picks the error code out of a sign-in or Graph error, never the rest of the body.
func errorCode(raw []byte) string {
	var body struct {
		Error any `json:"error"`
	}
	if json.Unmarshal(raw, &body) != nil {
		return ""
	}
	switch e := body.Error.(type) {
	case string:
		return e
	case map[string]any:
		if code, ok := e["code"].(string); ok {
			return code
		}
	}
	return ""
}
