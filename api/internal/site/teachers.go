package site

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// The For Teachers page (/teachers): Maple's words and pictures, stored as site_content 'teachers'.
// It carries no figures; a teacher's words show only when Maple stored them, and a button only ever
// opens a Maple page.

// Section is a titled list of cards: why teach on Maple and the steps to start.
type Section struct {
	Title string   `json:"title"`
	Items []Reason `json:"items"`
}

type StoredTestimonial struct {
	Quote    string  `json:"quote"`
	Name     string  `json:"name"`
	Role     string  `json:"role"`
	Photo    *string `json:"photo"`
	Verified bool    `json:"verified"`
}

type StoredTeachers struct {
	Eyebrow     string             `json:"eyebrow"`
	Headline    Headline           `json:"headline"`
	Sub         string             `json:"sub"`
	Photo       *string            `json:"photo"`
	Highlights  []string           `json:"highlights"`
	Cta         *Link              `json:"cta"`
	Second      *Link              `json:"second"`
	Features    []Reason           `json:"features"`
	Why         Section            `json:"why"`
	Steps       Section            `json:"steps"`
	Testimonial *StoredTestimonial `json:"testimonial"`
	Join        Join               `json:"join"`
}

type Testimonial struct {
	Quote    string  `json:"quote"`
	Name     string  `json:"name"`
	Role     string  `json:"role"`
	PhotoURL *string `json:"photo_url"`
	Verified bool    `json:"verified"`
}

// Teachers is the For Teachers page as a visitor gets it, with its pictures as URLs.
type Teachers struct {
	Eyebrow     string       `json:"eyebrow"`
	Headline    Headline     `json:"headline"`
	Sub         string       `json:"sub"`
	PhotoURL    *string      `json:"photo_url"`
	Highlights  []string     `json:"highlights"`
	Cta         *Link        `json:"cta"`
	Second      *Link        `json:"second"`
	Features    []Reason     `json:"features"`
	Why         Section      `json:"why"`
	Steps       Section      `json:"steps"`
	Testimonial *Testimonial `json:"testimonial"`
	Join        Join         `json:"join"`
}

// teachers turns stored content into what visitors get.
func teachers(s StoredTeachers) Teachers {
	t := Teachers{
		Eyebrow: s.Eyebrow, Headline: s.Headline, Sub: s.Sub, PhotoURL: assetURL(s.Photo),
		Highlights: orEmpty(s.Highlights),
		Cta:        mapleLink(s.Cta, "teachers cta"), Second: mapleLink(s.Second, "teachers second"),
		Features: orEmpty(s.Features),
		Why:      Section{Title: s.Why.Title, Items: orEmpty(s.Why.Items)},
		Steps:    Section{Title: s.Steps.Title, Items: orEmpty(s.Steps.Items)},
		Join:     Join{Title: s.Join.Title, Body: s.Join.Body, Cta: mapleLink(s.Join.Cta, "teachers join")},
	}
	if q := s.Testimonial; q != nil && q.Quote != "" {
		t.Testimonial = &Testimonial{Quote: q.Quote, Name: q.Name, Role: q.Role, PhotoURL: assetURL(q.Photo), Verified: q.Verified}
	}
	return t
}

// Teachers is the For Teachers page; ErrNotFound before any is stored.
func (s *PostgresStore) Teachers(ctx context.Context) (Teachers, error) {
	body, err := s.q.SiteContent(ctx, "teachers")
	if errors.Is(err, pgx.ErrNoRows) {
		return Teachers{}, ErrNotFound
	}
	if err != nil {
		return Teachers{}, fmt.Errorf("teachers content: %w", err)
	}
	var stored StoredTeachers
	if err := json.Unmarshal(body, &stored); err != nil {
		return Teachers{}, fmt.Errorf("teachers content is not valid: %w", err)
	}
	return teachers(stored), nil
}

func (h *Handler) teachers(w http.ResponseWriter, r *http.Request) {
	content, err := h.store.Teachers(r.Context())
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, "teachers page", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, content)
}
