package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// The design's help centre (publicPages.help, /help), stored as site content "help"
// (internal/site/help.go) so the real page draws the sample's topics and answers.

// helpFromExport reads the sample's topics; every topic must have an answer.
func helpFromExport(raw json.RawMessage) (site.Help, error) {
	var topics []site.HelpTopic
	if err := json.Unmarshal(raw, &topics); err != nil {
		return site.Help{}, fmt.Errorf("read the sample help: %w", err)
	}
	if len(topics) == 0 {
		return site.Help{}, errors.New("the sample help has no topics")
	}
	for _, t := range topics {
		if len(t.Articles) == 0 {
			return site.Help{}, fmt.Errorf("the sample help topic %q has no answers", t.Topic)
		}
	}
	return site.Help{Topics: topics}, nil
}

// statusFromExport reads the sample's service status; a service is working when the design says "Working".
func statusFromExport(raw json.RawMessage) ([]site.ServiceStatus, error) {
	var rows []struct {
		Service string `json:"service"`
		State   string `json:"state"`
	}
	if err := json.Unmarshal(raw, &rows); err != nil {
		return nil, fmt.Errorf("read the sample service status: %w", err)
	}
	out := make([]site.ServiceStatus, 0, len(rows))
	for _, r := range rows {
		if r.Service == "" || r.State == "" {
			return nil, fmt.Errorf("a sample service status needs its service and state: %+v", r)
		}
		out = append(out, site.ServiceStatus{Service: r.Service, State: r.State, Working: r.State == "Working"})
	}
	return out, nil
}

// seedHelp stores the sample's help centre; it returns how many answers it holds.
func seedHelp(ctx context.Context, pool *pgxpool.Pool, pages pagesExport) (int, error) {
	var public struct {
		Help     json.RawMessage       `json:"help"`
		Status   json.RawMessage       `json:"status"`
		WhatsApp *site.WhatsAppSupport `json:"whatsappSupport"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil || len(public.Help) == 0 {
		return 0, fmt.Errorf("the export has no sample help: %v", err)
	}
	h, err := helpFromExport(public.Help)
	if err != nil {
		return 0, err
	}
	if h.Status, err = statusFromExport(public.Status); err != nil {
		return 0, err
	}
	if public.WhatsApp == nil || public.WhatsApp.Reply == "" || public.WhatsApp.Hours == "" {
		return 0, fmt.Errorf("the export has no sample WhatsApp support")
	}
	h.WhatsApp = public.WhatsApp
	body, err := json.Marshal(h)
	if err != nil {
		return 0, fmt.Errorf("help content: %w", err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('help', $1)
		ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, updated_at = now()`, body); err != nil {
		return 0, fmt.Errorf("help content: %w", err)
	}
	answers := 0
	for _, t := range h.Topics {
		answers += len(t.Articles)
	}
	return answers, nil
}
