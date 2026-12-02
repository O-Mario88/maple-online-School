package catalogue

// A catalogue item's public page (/courses/:slug): the item, what Maple wrote about it (when it has a page),
// its teacher from their account and storefront, and its rating bars, reviews and related items counted
// from learners' reviews and the rest of the catalogue.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// ErrNotFound is an item that doesn't exist or isn't published.
var ErrNotFound = errors.New("not found")

type Totals struct {
	Modules int `json:"modules"`
	Lessons int `json:"lessons"`
	Hours   int `json:"hours"`
}

// Page is what Maple wrote about a course; the JSON parts are passed through as stored.
type Page struct {
	Badge      string          `json:"badge"`
	Sub        string          `json:"sub"`
	Tags       []string        `json:"tags"`
	Hours      int32           `json:"hours"`
	TrailerURL *string         `json:"trailer_url"`
	VideoURL   *string         `json:"video_url"`
	Includes   []string        `json:"includes"`
	Features   json.RawMessage `json:"features"`
	Outcomes   json.RawMessage `json:"outcomes"`
	Outline    json.RawMessage `json:"outline"`
	Sample     json.RawMessage `json:"sample"`
	Plans      json.RawMessage `json:"plans"`
	Totals     Totals          `json:"totals"`
}

type Teacher struct {
	Name     string  `json:"name"`
	Handle   string  `json:"handle"`
	Title    string  `json:"title"`
	PhotoURL *string `json:"photo_url"`
	Verified bool    `json:"verified"`
	Bio      string  `json:"bio"`
	Students int64   `json:"students"`
	Rating   float64 `json:"rating"`
}

type Review struct {
	Learner string `json:"learner"`
	Stars   int32  `json:"stars"`
	Text    string `json:"text"`
	At      string `json:"at"`
}

type Related struct {
	ID       int64   `json:"id"`
	Slug     string  `json:"slug"`
	Kind     string  `json:"kind"`
	Title    string  `json:"title"`
	Meta     string  `json:"meta"`
	PhotoURL *string `json:"photo_url"`
	PriceUGX int64   `json:"price_ugx"`
	WasUGX   *int64  `json:"was_ugx"`
	Rating   float64 `json:"rating"`
	Reviews  int64   `json:"reviews"`
}

// Course is the course page: the item, its page and teacher when it has them, and what is counted.
type Course struct {
	Item       Item      `json:"item"`
	Page       *Page     `json:"page"`
	Teacher    *Teacher  `json:"teacher"`
	RatingBars []float64 `json:"rating_bars"` // the share of 5, 4, 3, 2 and 1 stars
	ReviewList []Review  `json:"review_list"`
	Related    []Related `json:"related"`
}

func optInt(v pgtype.Int8) *int64 {
	if !v.Valid {
		return nil
	}
	x := v.Int64
	return &x
}

func optText(v pgtype.Text) *string {
	if !v.Valid || v.String == "" {
		return nil
	}
	s := v.String
	return &s
}

// totals counts modules and lessons from the outline as stored.
func totals(outline []byte, hours int32) Totals {
	var modules []struct {
		LessonCount int `json:"lesson_count"`
	}
	_ = json.Unmarshal(outline, &modules)
	t := Totals{Modules: len(modules), Hours: int(hours)}
	for _, m := range modules {
		t.Lessons += m.LessonCount
	}
	return t
}

// Course is the published item at slug with its page, or ErrNotFound.
func (s *PostgresStore) Course(ctx context.Context, slug string) (Course, error) {
	r, err := s.q.CatalogueItemBySlug(ctx, slug)
	if errors.Is(err, pgx.ErrNoRows) {
		return Course{}, ErrNotFound
	}
	if err != nil {
		return Course{}, fmt.Errorf("course %s: %w", slug, err)
	}
	out := Course{
		Item: Item{
			ID: r.ID, Slug: r.Slug, Kind: r.Kind, Title: r.Title, Board: r.Board, Country: r.Country, Level: r.Level,
			Subject: r.Subject, Teacher: r.TeacherName, TeacherPhotoURL: assetURL(r.TeacherPhotoAsset), PhotoURL: assetURL(r.PhotoAsset),
			Meta: r.Meta, Tint: r.Tint, PriceUGX: r.PriceUgx, WasUGX: optInt(r.WasUgx), Popularity: r.Popularity, Rating: r.Rating, Reviews: r.Reviews,
		},
		RatingBars: make([]float64, 5),
		ReviewList: []Review{},
		Related:    []Related{},
	}
	if out.Page, err = s.page(ctx, r.ID); err != nil {
		return Course{}, err
	}
	out.Item.HasPage = out.Page != nil
	if r.TeacherID.Valid {
		if out.Teacher, err = s.teacher(ctx, r.TeacherID.Int64); err != nil {
			return Course{}, err
		}
	}
	if err := s.counted(ctx, &out); err != nil {
		return Course{}, err
	}
	return out, nil
}

func (s *PostgresStore) page(ctx context.Context, item int64) (*Page, error) {
	p, err := s.q.CoursePage(ctx, item)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("course page: %w", err)
	}
	return &Page{
		Badge: p.Badge, Sub: p.Sub, Tags: p.Tags, Hours: p.Hours, TrailerURL: assetURL(p.TrailerAsset), VideoURL: optText(p.TrailerVideoUrl),
		Includes: p.Includes, Features: p.Features, Outcomes: p.Outcomes, Outline: p.Outline, Sample: p.Sample, Plans: p.Plans,
		Totals: totals(p.Outline, p.Hours),
	}, nil
}

func (s *PostgresStore) teacher(ctx context.Context, id int64) (*Teacher, error) {
	t, err := s.q.CourseTeacher(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("course teacher: %w", err)
	}
	fig, err := s.q.StorefrontFigures(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("teacher figures: %w", err)
	}
	return &Teacher{
		Name: t.FullName, Handle: t.Handle, Title: t.Title, PhotoURL: assetURL(t.AvatarAsset), Verified: t.Verified, Bio: t.Bio,
		Students: fig.Students, Rating: fig.Rating,
	}, nil
}

// counted fills the rating bars, written reviews and related items.
func (s *PostgresStore) counted(ctx context.Context, c *Course) error {
	counts, err := s.q.CourseRatingCounts(ctx, c.Item.ID)
	if err != nil {
		return fmt.Errorf("rating counts: %w", err)
	}
	if c.Item.Reviews > 0 {
		for _, k := range counts {
			if k.Stars >= 1 && k.Stars <= 5 {
				c.RatingBars[5-k.Stars] = float64(k.Learners) / float64(c.Item.Reviews)
			}
		}
	}
	reviews, err := s.q.CourseReviews(ctx, c.Item.ID)
	if err != nil {
		return fmt.Errorf("reviews: %w", err)
	}
	for _, r := range reviews {
		c.ReviewList = append(c.ReviewList, Review{Learner: r.Learner, Stars: r.Stars, Text: r.Comment, At: r.CreatedAt.Time.UTC().Format("2006-01-02T15:04:05Z")})
	}
	related, err := s.q.RelatedItems(ctx, dbgen.RelatedItemsParams{Item: c.Item.ID, Board: c.Item.Board, Level: c.Item.Level})
	if err != nil {
		return fmt.Errorf("related: %w", err)
	}
	for _, r := range related {
		c.Related = append(c.Related, Related{
			ID: r.ID, Slug: r.Slug, Kind: r.Kind, Title: r.Title, Meta: r.Meta, PhotoURL: assetURL(r.PhotoAsset),
			PriceUGX: r.PriceUgx, WasUGX: optInt(r.WasUgx), Rating: r.Rating, Reviews: r.Reviews,
		})
	}
	return nil
}

func (h *Handler) course(w http.ResponseWriter, r *http.Request) {
	c, err := h.store.Course(r.Context(), chi.URLParam(r, "slug"))
	if errors.Is(err, ErrNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "We couldn't find that subject.")
		return
	}
	if err != nil {
		slog.Error("catalogue: course", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, c)
}
