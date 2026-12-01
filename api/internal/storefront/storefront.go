// Package storefront serves a teacher's public storefront (/@handle): what the teacher writes about
// themselves and the pictures they choose, with their tutoring offer, the learners they have taught,
// their rating and reviews, and their courses all read or counted from the rest of the database.
package storefront

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// validHandle matches the handles teacher_storefronts accepts; anything else can't be a storefront.
var validHandle = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{1,39}$`)

// ErrNotFound is an unknown, unpublished or inactive teacher's storefront.
var ErrNotFound = errors.New("storefront not found")

type Badge struct {
	Label string `json:"label"`
	Icon  string `json:"icon"`
}

type Credential struct {
	Title  string `json:"title"`
	Detail string `json:"detail"`
	Icon   string `json:"icon"`
}

// Tutoring is the teacher's one-to-one offer, present only when they tutor on Maple.
type Tutoring struct {
	Subject    string `json:"subject"`
	PriceMinor int64  `json:"price_minor"`
	Currency   string `json:"currency"`
	Minutes    int32  `json:"minutes"`
	Available  bool   `json:"available"`
}

// Figures are counted, never stored.
type Figures struct {
	Students int64   `json:"students"`
	Rating   float64 `json:"rating"`
	Reviews  int64   `json:"reviews"`
}

type Review struct {
	Learner string    `json:"learner"`
	Rating  int32     `json:"rating"`
	Text    string    `json:"text"`
	At      time.Time `json:"at"`
}

type Course struct {
	Slug     string  `json:"slug"`
	Kind     string  `json:"kind"`
	Title    string  `json:"title"`
	Meta     string  `json:"meta"`
	PhotoURL *string `json:"photo_url"`
	PriceUGX int64   `json:"price_ugx"`
	WasUGX   *int64  `json:"was_ugx"`
}

// Storefront is a teacher's public page as a visitor sees it.
type Storefront struct {
	Handle        string       `json:"handle"`
	Name          string       `json:"name"`
	Title         string       `json:"title"`
	BannerURL     *string      `json:"banner_url"`
	AvatarURL     *string      `json:"avatar_url"`
	IntroVideoURL *string      `json:"intro_video_url"`
	Quotes        []string     `json:"quotes"`
	Tags          []string     `json:"tags"`
	About         []string     `json:"about"`
	Highlights    []string     `json:"highlights"`
	Badges        []Badge      `json:"badges"`
	Credentials   []Credential `json:"credentials"`
	Tutoring      *Tutoring    `json:"tutoring"`
	Figures       Figures      `json:"figures"`
	Reviews       []Review     `json:"reviews"`
	Courses       []Course     `json:"courses"`
}

type Store interface {
	ByHandle(ctx context.Context, handle string) (Storefront, error)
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

func text(t pgtype.Text) *string {
	if !t.Valid || t.String == "" {
		return nil
	}
	s := t.String
	return &s
}

func orEmpty(list []string) []string {
	if list == nil {
		return []string{}
	}
	return list
}

// ByHandle is the published storefront for handle, or ErrNotFound.
func (s *PostgresStore) ByHandle(ctx context.Context, handle string) (Storefront, error) {
	if !validHandle.MatchString(handle) {
		return Storefront{}, ErrNotFound
	}
	row, err := s.q.StorefrontByHandle(ctx, handle)
	if errors.Is(err, pgx.ErrNoRows) {
		return Storefront{}, ErrNotFound
	}
	if err != nil {
		return Storefront{}, fmt.Errorf("storefront %s: %w", handle, err)
	}
	out := Storefront{
		Handle: row.Handle, Name: row.FullName, Title: row.Title,
		BannerURL: assetURL(row.BannerAsset), AvatarURL: assetURL(row.AvatarAsset), IntroVideoURL: text(row.IntroVideoUrl),
		Quotes: orEmpty(row.Quotes), Tags: orEmpty(row.Tags), About: orEmpty(row.About), Highlights: orEmpty(row.Highlights),
		Badges: []Badge{}, Credentials: []Credential{},
	}
	if err := json.Unmarshal(row.Badges, &out.Badges); err != nil {
		return Storefront{}, fmt.Errorf("storefront %s badges: %w", handle, err)
	}
	if err := json.Unmarshal(row.Credentials, &out.Credentials); err != nil {
		return Storefront{}, fmt.Errorf("storefront %s credentials: %w", handle, err)
	}
	if row.TutorPriceMinor.Valid {
		out.Tutoring = &Tutoring{
			Subject: row.TutorSubject.String, PriceMinor: row.TutorPriceMinor.Int64, Currency: row.TutorCurrency.String,
			Minutes: row.TutorMinutes.Int32, Available: row.TutorAvailable,
		}
	}
	if out.Figures, out.Reviews, err = s.counted(ctx, row.UserID); err != nil {
		return Storefront{}, err
	}
	if out.Courses, err = s.courses(ctx, row.UserID); err != nil {
		return Storefront{}, err
	}
	return out, nil
}

// counted are the teacher's figures and latest reviews with words.
func (s *PostgresStore) counted(ctx context.Context, teacher int64) (Figures, []Review, error) {
	fig, err := s.q.StorefrontFigures(ctx, teacher)
	if err != nil {
		return Figures{}, nil, fmt.Errorf("storefront figures: %w", err)
	}
	rows, err := s.q.StorefrontReviews(ctx, teacher)
	if err != nil {
		return Figures{}, nil, fmt.Errorf("storefront reviews: %w", err)
	}
	reviews := make([]Review, 0, len(rows))
	for _, r := range rows {
		reviews = append(reviews, Review{Learner: r.Learner, Rating: r.Rating, Text: r.Comment, At: r.CreatedAt.Time})
	}
	return Figures{Students: fig.Students, Rating: fig.Rating, Reviews: fig.Reviews}, reviews, nil
}

func (s *PostgresStore) courses(ctx context.Context, teacher int64) ([]Course, error) {
	rows, err := s.q.StorefrontCourses(ctx, pgtype.Int8{Int64: teacher, Valid: true})
	if err != nil {
		return nil, fmt.Errorf("storefront courses: %w", err)
	}
	out := make([]Course, 0, len(rows))
	for _, r := range rows {
		c := Course{Slug: r.Slug, Kind: r.Kind, Title: r.Title, Meta: r.Meta, PhotoURL: assetURL(r.PhotoAsset), PriceUGX: r.PriceUgx}
		if r.WasUgx.Valid {
			was := r.WasUgx.Int64
			c.WasUGX = &was
		}
		out = append(out, c)
	}
	return out, nil
}

// Handler serves storefronts; reading one needs no sign-in.
type Handler struct{ store Store }

func NewHandler(store Store) *Handler { return &Handler{store: store} }

func (h *Handler) Mount(r chi.Router) {
	r.Get("/api/v1/storefronts/{handle}/", h.get)
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	s, err := h.store.ByHandle(r.Context(), chi.URLParam(r, "handle"))
	if errors.Is(err, ErrNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "We couldn't find that teacher.")
		return
	}
	if err != nil {
		slog.Error("storefront: get", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, s)
}
