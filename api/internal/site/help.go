package site

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// The help centre (/help): topics of short answers Maple writes, stored as site_content 'help'.

// HelpArticle is one answer; Href, when set, is the Maple page it opens.
type HelpArticle struct {
	Title  string  `json:"title"`
	Answer string  `json:"answer"`
	Href   *string `json:"href"`
}

type HelpTopic struct {
	Topic    string        `json:"topic"`
	Articles []HelpArticle `json:"articles"`
}

// ServiceStatus is how one of Maple's services is running, as Maple posts it; Working says whether it is.
type ServiceStatus struct {
	Service string `json:"service"`
	State   string `json:"state"`
	Working bool   `json:"working"`
}

// WhatsAppSupport is how support answers a request to chat on WhatsApp: how soon, and in which hours.
type WhatsAppSupport struct {
	Reply string `json:"reply"`
	Hours string `json:"hours"`
}

type Help struct {
	Topics []HelpTopic `json:"topics"`
	// Status is the service status panel; empty until Maple posts one.
	Status []ServiceStatus `json:"status"`
	// WhatsApp is nil while Maple offers no WhatsApp support, and the page then leaves its button out.
	WhatsApp *WhatsAppSupport `json:"whatsapp"`
}

// mapleHref is an app path such as /qr-login or /learn/plans: never a script or another site.
var mapleHref = regexp.MustCompile(`^/[a-z0-9][a-z0-9/_-]*$`)

// help keeps every answer and drops any link that isn't a Maple page.
func help(stored Help) Help {
	h := Help{Topics: make([]HelpTopic, 0, len(stored.Topics)), Status: append([]ServiceStatus{}, stored.Status...), WhatsApp: stored.WhatsApp}
	for _, t := range stored.Topics {
		topic := HelpTopic{Topic: t.Topic, Articles: make([]HelpArticle, 0, len(t.Articles))}
		for _, a := range t.Articles {
			if a.Href != nil && !mapleHref.MatchString(*a.Href) {
				slog.Warn("site: help article links outside Maple", "title", a.Title, "href", *a.Href)
				a.Href = nil
			}
			topic.Articles = append(topic.Articles, a)
		}
		h.Topics = append(h.Topics, topic)
	}
	return h
}

// Help is the help centre as Maple wrote it; ErrNotFound before any is stored.
func (s *PostgresStore) Help(ctx context.Context) (Help, error) {
	body, err := s.q.SiteContent(ctx, "help")
	if errors.Is(err, pgx.ErrNoRows) {
		return Help{}, ErrNotFound
	}
	if err != nil {
		return Help{}, fmt.Errorf("help content: %w", err)
	}
	var stored Help
	if err := json.Unmarshal(body, &stored); err != nil {
		return Help{}, fmt.Errorf("help content is not valid: %w", err)
	}
	return help(stored), nil
}

func (h *Handler) help(w http.ResponseWriter, r *http.Request) {
	content, err := h.store.Help(r.Context())
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, "help", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, content)
}
