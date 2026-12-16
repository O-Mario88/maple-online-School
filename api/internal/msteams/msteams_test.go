package msteams

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// fakeMicrosoft stands in for Microsoft's sign-in and Graph: it hands out one token and makes meetings with it.
func fakeMicrosoft(t *testing.T, tokens *int, got *map[string]any) *httptest.Server {
	t.Helper()
	mux := http.NewServeMux()
	mux.HandleFunc("POST /tenant-1/oauth2/v2.0/token", func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		if r.Form.Get("grant_type") != "client_credentials" || r.Form.Get("client_id") != "app-1" ||
			r.Form.Get("client_secret") != "shh" || r.Form.Get("scope") != "https://graph.microsoft.com/.default" {
			http.Error(w, `{"error":"invalid_client"}`, http.StatusUnauthorized)
			return
		}
		*tokens++
		_, _ = w.Write([]byte(`{"access_token":"tok","expires_in":3600}`))
	})
	mux.HandleFunc("POST /v1.0/users/live@maple.example/onlineMeetings", func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer tok" {
			http.Error(w, `{"error":{"code":"InvalidAuthenticationToken"}}`, http.StatusUnauthorized)
			return
		}
		_ = json.NewDecoder(r.Body).Decode(got)
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"id":"MSo1N2Y5","joinWebUrl":"https://teams.microsoft.com/l/meetup-join/19%3ameeting_x%40thread.v2/0"}`))
	})
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return srv
}

func TestCreateMeeting(t *testing.T) {
	var tokens int
	var got map[string]any
	srv := fakeMicrosoft(t, &tokens, &got)
	c := New(Config{TenantID: "tenant-1", ClientID: "app-1", ClientSecret: "shh", Organizer: "live@maple.example",
		LoginURL: srv.URL, GraphURL: srv.URL + "/v1.0"}, srv.Client())
	if !c.Enabled() {
		t.Fatal("a fully set client is off")
	}
	start := time.Date(2026, 12, 16, 15, 0, 0, 0, time.UTC)
	for range 2 {
		m, err := c.CreateMeeting(t.Context(), "Maths S2: Quadratics", start, start.Add(time.Hour))
		if err != nil {
			t.Fatalf("create: %v", err)
		}
		if m.ID != "MSo1N2Y5" || !strings.HasPrefix(m.JoinURL, "https://teams.microsoft.com/") {
			t.Fatalf("meeting: %+v", m)
		}
	}
	if tokens != 1 {
		t.Errorf("signed in %d times; the token should be reused", tokens)
	}
	if got["subject"] != "Maths S2: Quadratics" || got["startDateTime"] != "2026-12-16T15:00:00Z" || got["endDateTime"] != "2026-12-16T16:00:00Z" {
		t.Errorf("meeting asked for: %v", got)
	}
}

func TestCreateMeetingRefused(t *testing.T) {
	var tokens int
	var got map[string]any
	srv := fakeMicrosoft(t, &tokens, &got)
	c := New(Config{TenantID: "tenant-1", ClientID: "app-1", ClientSecret: "wrong", Organizer: "live@maple.example",
		LoginURL: srv.URL, GraphURL: srv.URL + "/v1.0"}, srv.Client())
	if _, err := c.CreateMeeting(t.Context(), "x", time.Now(), time.Now().Add(time.Hour)); err == nil || strings.Contains(err.Error(), "wrong") {
		t.Errorf("a refused sign-in gave %v (it must fail and never echo the secret)", err)
	}
}

func TestEnabled(t *testing.T) {
	if New(Config{TenantID: "t", ClientID: "c", ClientSecret: "s"}, nil).Enabled() {
		t.Error("a client without an organizer is on")
	}
	var c *Client
	if c.Enabled() {
		t.Error("a nil client is on")
	}
}
