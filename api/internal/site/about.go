package site

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// The about page (/about): Maple's words, pictures and partners, stored as site_content 'about'.
// Its figures are counted now, never stored; a button only ever opens a Maple page.

// Link is a button: its words and the Maple page it opens.
type Link struct {
	Label string `json:"label"`
	Href  string `json:"href"`
}

// Words is a titled paragraph: the mission and the vision.
type Words struct {
	Title string `json:"title"`
	Body  string `json:"body"`
}

type Value struct {
	Label string `json:"label"`
	Icon  string `json:"icon"`
}

type Values struct {
	Title string  `json:"title"`
	Items []Value `json:"items"`
}

// Reason is one card of why Maple.
type Reason struct {
	Icon  string `json:"icon"`
	Title string `json:"title"`
	Body  string `json:"body"`
}

type Reasons struct {
	Eyebrow string   `json:"eyebrow"`
	Cards   []Reason `json:"cards"`
}

type Join struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	Cta   *Link  `json:"cta"`
}

// ---- stored content; images are site_assets keys ----

type StoredImpact struct {
	Eyebrow string  `json:"eyebrow"`
	Title   string  `json:"title"`
	Body    string  `json:"body"`
	Map     *string `json:"map"`
	Link    *Link   `json:"link"`
}

// StoredPartner is one organisation Maple works with; Wordmark says its logo already spells its name.
type StoredPartner struct {
	Name     string  `json:"name"`
	Detail   string  `json:"detail"`
	Logo     *string `json:"logo"`
	Wordmark bool    `json:"wordmark"`
}

type StoredPartners struct {
	Title string          `json:"title"`
	Items []StoredPartner `json:"items"`
	Link  *Link           `json:"link"`
}

type StoredAbout struct {
	Eyebrow  string         `json:"eyebrow"`
	Headline Headline       `json:"headline"`
	Sub      string         `json:"sub"`
	Photo    *string        `json:"photo"`
	Cta      *Link          `json:"cta"`
	Second   *Link          `json:"second"`
	Stats    []StoredStat   `json:"stats"`
	Mission  Words          `json:"mission"`
	Vision   Words          `json:"vision"`
	Values   Values         `json:"values"`
	Impact   StoredImpact   `json:"impact"`
	Why      Reasons        `json:"why"`
	Partners StoredPartners `json:"partners"`
	Join     Join           `json:"join"`
}

// ---- what visitors get ----

type Impact struct {
	Eyebrow string  `json:"eyebrow"`
	Title   string  `json:"title"`
	Body    string  `json:"body"`
	MapURL  *string `json:"map_url"`
	Link    *Link   `json:"link"`
}

type Partner struct {
	Name     string  `json:"name"`
	Detail   string  `json:"detail"`
	LogoURL  *string `json:"logo_url"`
	Wordmark bool    `json:"wordmark"`
}

type Partners struct {
	Title string    `json:"title"`
	Items []Partner `json:"items"`
	Link  *Link     `json:"link"`
}

// About is the about page as a visitor gets it: images as URLs and the figures counted now.
type About struct {
	Eyebrow  string   `json:"eyebrow"`
	Headline Headline `json:"headline"`
	Sub      string   `json:"sub"`
	PhotoURL *string  `json:"photo_url"`
	Cta      *Link    `json:"cta"`
	Second   *Link    `json:"second"`
	Stats    []Stat   `json:"stats"`
	Mission  Words    `json:"mission"`
	Vision   Words    `json:"vision"`
	Values   Values   `json:"values"`
	Impact   Impact   `json:"impact"`
	Why      Reasons  `json:"why"`
	Partners Partners `json:"partners"`
	Join     Join     `json:"join"`
}

// mapleLink keeps a button that opens a Maple page and drops any other.
func mapleLink(l *Link, where string) *Link {
	if l == nil || l.Href == "" {
		return nil
	}
	if !mapleHref.MatchString(l.Href) {
		slog.Warn("site: about page button links outside Maple", "button", where, "href", l.Href)
		return nil
	}
	return &Link{Label: l.Label, Href: l.Href}
}

// about turns stored content into what visitors get, with the figures counted now.
func about(s StoredAbout, f Figures) About {
	a := About{
		Eyebrow: s.Eyebrow, Headline: s.Headline, Sub: s.Sub, PhotoURL: assetURL(s.Photo),
		Cta: mapleLink(s.Cta, "cta"), Second: mapleLink(s.Second, "second"),
		Stats:   stats(s.Stats, f, "about"),
		Mission: s.Mission, Vision: s.Vision, Values: s.Values, Why: s.Why,
		Impact: Impact{
			Eyebrow: s.Impact.Eyebrow, Title: s.Impact.Title, Body: s.Impact.Body,
			MapURL: assetURL(s.Impact.Map), Link: mapleLink(s.Impact.Link, "impact"),
		},
		Partners: Partners{Title: s.Partners.Title, Items: make([]Partner, 0, len(s.Partners.Items)), Link: mapleLink(s.Partners.Link, "partners")},
		Join:     Join{Title: s.Join.Title, Body: s.Join.Body, Cta: mapleLink(s.Join.Cta, "join")},
	}
	if a.Values.Items == nil {
		a.Values.Items = []Value{}
	}
	if a.Why.Cards == nil {
		a.Why.Cards = []Reason{}
	}
	for _, p := range s.Partners.Items {
		a.Partners.Items = append(a.Partners.Items, Partner{Name: p.Name, Detail: p.Detail, LogoURL: assetURL(p.Logo), Wordmark: p.Wordmark})
	}
	return a
}

// About is the about page with its figures counted now; ErrNotFound before any is stored.
func (s *PostgresStore) About(ctx context.Context) (About, error) {
	body, err := s.q.SiteContent(ctx, "about")
	if errors.Is(err, pgx.ErrNoRows) {
		return About{}, ErrNotFound
	}
	if err != nil {
		return About{}, fmt.Errorf("about content: %w", err)
	}
	var stored StoredAbout
	if err := json.Unmarshal(body, &stored); err != nil {
		return About{}, fmt.Errorf("about content is not valid: %w", err)
	}
	f, err := s.figures(ctx)
	if err != nil {
		return About{}, fmt.Errorf("about figures: %w", err)
	}
	return about(stored, f), nil
}

func (h *Handler) about(w http.ResponseWriter, r *http.Request) {
	content, err := h.store.About(r.Context())
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, "about page", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, content)
}
