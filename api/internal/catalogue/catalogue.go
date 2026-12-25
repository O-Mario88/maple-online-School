// Package catalogue serves the public catalogue Explore lists: what Maple offers (subjects, live
// classes, past papers, bootcamps and short lessons) with the pictures, prices and ranking Maple sets,
// and ratings and review counts counted from learners' reviews.
package catalogue

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/academic"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// Item is a catalogue entry as a visitor sees it.
type Item struct {
	ID              int64   `json:"id"`
	Slug            string  `json:"slug"`
	Kind            string  `json:"kind"`
	Title           string  `json:"title"`
	Board           string  `json:"board"`
	Country         string  `json:"country"`
	Level           string  `json:"level"`
	Subject         string  `json:"subject"`
	Teacher         string  `json:"teacher"`
	TeacherPhotoURL *string `json:"teacher_photo_url"`
	PhotoURL        *string `json:"photo_url"`
	Meta            string  `json:"meta"`
	Tint            string  `json:"tint"`
	PriceUGX        int64   `json:"price_ugx"`
	WasUGX          *int64  `json:"was_ugx"`
	Popularity      int32   `json:"popularity"`
	// Counted from reviews: the mean to one decimal (0 with none) and how many there are.
	Rating  float64 `json:"rating"`
	Reviews int64   `json:"reviews"`
	// Whether the item has a course page to open; cards for the rest don't open.
	HasPage bool `json:"has_page"`
	// The curriculum the item is tied to by its board, by name; empty for one for any curriculum or none.
	Curriculum string `json:"curriculum"`
}

type Store interface {
	Items(ctx context.Context) ([]Item, error)
	// BroughtForward is, for each kind, how many items Maple had before its records began.
	BroughtForward(ctx context.Context) (map[string]int64, error)
	LearnerItems(ctx context.Context, learner int64, requested string) (LearnerCatalogue, error)
	Course(ctx context.Context, slug string) (Course, error)
}

type PostgresStore struct{ q *dbgen.Queries }

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore { return &PostgresStore{q: dbgen.New(pool)} }

func assetURL(key pgtype.Text) *string {
	if !key.Valid || key.String == "" {
		return nil
	}
	u := site.AssetURL(key.String)
	return &u
}

// Items are the published catalogue, most popular first.
func (s *PostgresStore) Items(ctx context.Context) ([]Item, error) {
	return s.items(ctx, pgtype.Int8{})
}

// BroughtForward is, for each kind, how many items Maple had before its records began; empty when none is stored.
func (s *PostgresStore) BroughtForward(ctx context.Context) (map[string]int64, error) {
	rows, err := s.q.CatalogueBroughtForward(ctx)
	if err != nil {
		return nil, fmt.Errorf("catalogue brought forward: %w", err)
	}
	out := make(map[string]int64, len(rows))
	for _, r := range rows {
		out[r.Kind] = r.Amount
	}
	return out, nil
}

func (s *PostgresStore) items(ctx context.Context, track pgtype.Int8) ([]Item, error) {
	rows, err := s.q.CatalogueItems(ctx, track)
	if err != nil {
		return nil, fmt.Errorf("catalogue: %w", err)
	}
	out := make([]Item, 0, len(rows))
	for _, r := range rows {
		it := Item{
			ID: r.ID, Slug: r.Slug, Kind: r.Kind, Title: r.Title, Board: r.Board, Country: r.Country, Level: r.Level,
			Subject: r.Subject, Teacher: r.TeacherName, TeacherPhotoURL: assetURL(r.TeacherPhotoAsset), PhotoURL: assetURL(r.PhotoAsset),
			Meta: r.Meta, Tint: r.Tint, PriceUGX: r.PriceUgx, Popularity: r.Popularity, Rating: r.Rating, Reviews: r.Reviews,
			HasPage: r.HasPage, Curriculum: r.Curriculum,
		}
		if r.WasUgx.Valid {
			was := r.WasUgx.Int64
			it.WasUGX = &was
		}
		out = append(out, it)
	}
	return out, nil
}

// Handler serves the catalogue; browsing it needs no sign-in.
type Handler struct{ store Store }

func NewHandler(store Store) *Handler { return &Handler{store: store} }

func (h *Handler) Mount(r chi.Router) {
	r.Get("/api/v1/catalogue/", h.list)
	r.Get("/api/v1/catalogue/{slug}/", h.course)
}

// MountLearner serves a signed-in learner's own catalogue, tied to their curriculum.
func (h *Handler) MountLearner(r chi.Router, requireUser func(http.Handler) http.Handler) {
	r.With(requireUser).Get("/api/v1/learner/catalogue/", h.learner)
}

func (h *Handler) learner(w http.ResponseWriter, r *http.Request) {
	out, err := h.store.LearnerItems(r.Context(), identity.UserFrom(r.Context()).ID, academic.Requested(r))
	if err != nil {
		academic.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	items, err := h.store.Items(r.Context())
	if err != nil {
		slog.Error("catalogue: list", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
		return
	}
	forward, err := h.store.BroughtForward(r.Context())
	if err != nil {
		slog.Error("catalogue: list", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(items), "next": nil, "previous": nil, "results": items, "brought_forward": forward})
}
