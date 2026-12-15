package library

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// A reader's own highlights in a book they can see: the words they marked on a page, in one of Maple's
// highlight colours, with where those words sit on the page so the reader can draw them again at any zoom.
// Nobody else sees or removes them; they go with the book or the person.

const (
	highlightsPrefix = prefix + "highlights/"
	// maxQuoteChars is the most words a highlight may keep (the database checks it too).
	maxQuoteChars = 1000
	// maxRects is the most boxes one highlight may cover (one per line of text it runs over).
	maxRects = 50
	// maxHighlights is the most one person keeps in one book.
	maxHighlights = 2000
)

// highlightColors are the colours a reader may highlight in.
var highlightColors = map[string]bool{"yellow": true, "green": true, "blue": true}

// Rect is one box of a highlight on its page: [x, y, width, height], each a fraction of the page's width or
// height measured from its top left corner.
type Rect [4]float64

// Highlight is words a reader marked on a page of a book.
type Highlight struct {
	ID        string    `json:"id"`
	Page      int32     `json:"page"`
	Quote     string    `json:"quote"`
	Color     string    `json:"color"`
	Rects     []Rect    `json:"rects"`
	CreatedAt time.Time `json:"created_at"`
}

func (h *Handler) mountHighlights(r chi.Router) {
	r.Get(itemsPrefix+"{id}/highlights/", h.highlights)
	r.Post(itemsPrefix+"{id}/highlights/", h.addHighlight)
	r.Delete(highlightsPrefix+"{highlight}/", h.deleteHighlight)
}

// onPage says whether a box lies on its page, with some size.
func onPage(b Rect) bool {
	x, y, w, ht := b[0], b[1], b[2], b[3]
	return x >= 0 && y >= 0 && w > 0 && ht > 0 && x+w <= 1 && y+ht <= 1
}

// highlightIn is a highlight as sent, or false when any part of it isn't one.
func highlightIn(r *http.Request) (Highlight, bool) {
	var in struct {
		Page  *int64            `json:"page"`
		Quote string            `json:"quote"`
		Color string            `json:"color"`
		Rects []json.RawMessage `json:"rects"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Page == nil || !validPage(*in.Page) || !highlightColors[in.Color] {
		return Highlight{}, false
	}
	quote := strings.TrimSpace(in.Quote)
	if quote == "" || !utf8.ValidString(quote) || utf8.RuneCountInString(quote) > maxQuoteChars {
		return Highlight{}, false
	}
	if len(in.Rects) == 0 || len(in.Rects) > maxRects {
		return Highlight{}, false
	}
	rects := make([]Rect, 0, len(in.Rects))
	for _, raw := range in.Rects {
		var nums []float64
		if json.Unmarshal(raw, &nums) != nil || len(nums) != len(Rect{}) {
			return Highlight{}, false
		}
		b := Rect{nums[0], nums[1], nums[2], nums[3]}
		if !onPage(b) {
			return Highlight{}, false
		}
		rects = append(rects, b)
	}
	return Highlight{Page: int32(*in.Page), Quote: quote, Color: in.Color, Rects: rects}, true
}

func (h *Handler) highlights(w http.ResponseWriter, r *http.Request) {
	v, itemID, ok := h.book(w, r)
	if !ok {
		return
	}
	rows, err := h.store.Highlights(r.Context(), v.UserID, itemID)
	if err != nil {
		serverError(w, "list highlights", err)
		return
	}
	writeList(w, rows)
}

func (h *Handler) addHighlight(w http.ResponseWriter, r *http.Request) {
	v, itemID, ok := h.book(w, r)
	if !ok {
		return
	}
	in, ok := highlightIn(r)
	if !ok {
		badRequest(w, fmt.Sprintf("Send the page, the words (up to %d characters), a colour (yellow, green or blue) and up to %d boxes on the page.", maxQuoteChars, maxRects))
		return
	}
	made, err := h.store.AddHighlight(r.Context(), v.UserID, itemID, in)
	switch {
	case errors.Is(err, ErrFull):
		httpx.WriteError(w, http.StatusConflict, "full", fmt.Sprintf("A book holds up to %d highlights. Remove one to add another.", maxHighlights))
	case err != nil:
		serverError(w, "add highlight", err)
	default:
		httpx.WriteJSON(w, http.StatusCreated, made)
	}
}

func (h *Handler) deleteHighlight(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(chi.URLParam(r, "highlight"))
	if err != nil {
		notFound(w)
		return
	}
	switch err := h.store.DeleteHighlight(r.Context(), identity.UserFrom(r.Context()).ID, id); {
	case errors.Is(err, ErrNotFound):
		notFound(w)
	case err != nil:
		serverError(w, "delete highlight", err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

// ---- store --------------------------------------------------------------------

func toHighlight(id pgtype.UUID, page int32, quote, color string, rects []byte, created pgtype.Timestamptz) (Highlight, error) {
	var boxes []Rect
	if err := json.Unmarshal(rects, &boxes); err != nil {
		return Highlight{}, fmt.Errorf("read highlight boxes: %w", err)
	}
	return Highlight{ID: uuidString(id), Page: page, Quote: quote, Color: color, Rects: boxes, CreatedAt: created.Time}, nil
}

func (s *PostgresStore) Highlights(ctx context.Context, user int64, item pgtype.UUID) ([]Highlight, error) {
	rows, err := s.q.LibraryHighlights(ctx, dbgen.LibraryHighlightsParams{UserID: user, ItemID: item, MaxRows: maxHighlights})
	if err != nil {
		return nil, fmt.Errorf("list highlights: %w", err)
	}
	out := make([]Highlight, 0, len(rows))
	for _, row := range rows {
		one, err := toHighlight(row.ID, row.Page, row.Quote, row.Color, row.Rects, row.CreatedAt)
		if err != nil {
			return nil, err
		}
		out = append(out, one)
	}
	return out, nil
}

func (s *PostgresStore) AddHighlight(ctx context.Context, user int64, item pgtype.UUID, in Highlight) (Highlight, error) {
	rects, err := json.Marshal(in.Rects)
	if err != nil {
		return Highlight{}, fmt.Errorf("write highlight boxes: %w", err)
	}
	row, err := s.q.AddLibraryHighlight(ctx, dbgen.AddLibraryHighlightParams{ItemID: item, UserID: user, Page: in.Page, Quote: in.Quote, Color: in.Color, Rects: rects, MaxHighlights: maxHighlights})
	if errors.Is(err, pgx.ErrNoRows) {
		return Highlight{}, ErrFull
	}
	if err != nil {
		return Highlight{}, fmt.Errorf("add highlight: %w", err)
	}
	return toHighlight(row.ID, row.Page, row.Quote, row.Color, row.Rects, row.CreatedAt)
}

func (s *PostgresStore) DeleteHighlight(ctx context.Context, user int64, highlight pgtype.UUID) error {
	gone, err := s.q.DeleteLibraryHighlight(ctx, dbgen.DeleteLibraryHighlightParams{ID: highlight, UserID: user})
	if err != nil {
		return fmt.Errorf("delete highlight: %w", err)
	}
	if gone == 0 {
		return ErrNotFound
	}
	return nil
}
