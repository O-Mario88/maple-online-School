package bootcamps

// A bootcamp's public page (/live/:slug): the bootcamp with its time (from its first session), seats booked
// (counted from enrolments), what Maple wrote about it when it has a page, its teacher from their account
// and storefront, and other bootcamps still to come.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// PageBootcamp is the bootcamp as its page shows it.
type PageBootcamp struct {
	ID          int64     `json:"id"`
	Slug        string    `json:"slug"`
	Title       string    `json:"title"`
	Subject     string    `json:"subject"`
	HostName    string    `json:"host_name"`
	Certificate bool      `json:"certificate"`
	PriceMinor  int64     `json:"price_minor"`
	Currency    string    `json:"currency"`
	StartsAt    time.Time `json:"starts_at"`
	Minutes     int       `json:"minutes"`
	Sessions    int       `json:"sessions"`
	Booked      int       `json:"booked"`
	Status      string    `json:"status"`
}

// Page is what Maple wrote about a bootcamp; the JSON lists are passed through as stored.
type Page struct {
	Badge       string          `json:"badge"`
	TitleAccent string          `json:"title_accent"`
	Sub         string          `json:"sub"`
	PhotoURL    *string         `json:"photo_url"`
	LevelTitle  string          `json:"level_title"`
	LevelDetail string          `json:"level_detail"`
	WasMinor    *int64          `json:"was_minor"`
	Capacity    *int32          `json:"capacity"`
	Access      string          `json:"access"`
	Perks       json.RawMessage `json:"perks"`
	Features    json.RawMessage `json:"features"`
	About       string          `json:"about"`
	AboutPoints []string        `json:"about_points"`
	ForWho      string          `json:"for_who"`
	Syllabus    json.RawMessage `json:"syllabus"`
	// IntroURL is the introduction video, "" when the page has none; IntroSeconds is its length.
	IntroURL     string `json:"intro_url"`
	IntroSeconds int    `json:"intro_seconds"`
	// bookedBefore is the seats taken before Maple kept enrolment records, added to the count.
	bookedBefore int
}

// Host is the bootcamp's teacher, with their counted figures.
type Host struct {
	Name     string   `json:"name"`
	Handle   string   `json:"handle"`
	Title    string   `json:"title"`
	PhotoURL *string  `json:"photo_url"`
	Verified bool     `json:"verified"`
	Bio      string   `json:"bio"`
	Badges   []string `json:"badges"`
	Students int64    `json:"students"`
	Rating   float64  `json:"rating"`
	Reviews  int64    `json:"reviews"`
}

// More is another bootcamp still to come or under way.
type More struct {
	ID         int64     `json:"id"`
	Slug       string    `json:"slug"`
	Title      string    `json:"title"`
	PriceMinor int64     `json:"price_minor"`
	Currency   string    `json:"currency"`
	PhotoURL   *string   `json:"photo_url"`
	StartsAt   time.Time `json:"starts_at"`
	Status     string    `json:"status"`
	SeatsLeft  *int32    `json:"seats_left"`
}

// BootcampPage is the whole page.
type BootcampPage struct {
	Bootcamp PageBootcamp `json:"bootcamp"`
	Page     *Page        `json:"page"`
	Teacher  Host         `json:"teacher"`
	More     []More       `json:"more"`
}

func assetURL(key pgtype.Text) *string {
	if !key.Valid || key.String == "" {
		return nil
	}
	u := site.AssetURL(key.String)
	return &u
}

// Page is the published bootcamp at slug, or errNotFound.
func (s *PostgresStore) Page(ctx context.Context, slug string, now time.Time) (BootcampPage, error) {
	b, err := s.q.BootcampBySlug(ctx, slug)
	if errors.Is(err, pgx.ErrNoRows) {
		return BootcampPage{}, errNotFound
	}
	if err != nil {
		return BootcampPage{}, fmt.Errorf("bootcamp %s: %w", slug, err)
	}
	out := BootcampPage{Bootcamp: PageBootcamp{
		ID: b.ID, Slug: b.Slug, Title: b.Title, Subject: b.Subject, HostName: b.HostName, Certificate: b.Certificate,
		PriceMinor: b.PriceMinor, Currency: b.Currency, StartsAt: b.FirstStart.Time.In(kampala), Minutes: int(b.FirstMinutes),
		Sessions: int(b.Sessions), Booked: int(b.Booked), Status: statusOf(b.FirstStart.Time, b.LastEnd.Time, now),
	}}
	if out.Page, err = s.page(ctx, b.ID); err != nil {
		return BootcampPage{}, err
	}
	if out.Page != nil {
		out.Bootcamp.Booked += out.Page.bookedBefore
	}
	if out.Teacher, err = s.host(ctx, b.HostID); err != nil {
		return BootcampPage{}, err
	}
	if out.More, err = s.more(ctx, b.ID, now); err != nil {
		return BootcampPage{}, err
	}
	return out, nil
}

func (s *PostgresStore) page(ctx context.Context, bootcamp int64) (*Page, error) {
	p, err := s.q.BootcampPage(ctx, bootcamp)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("bootcamp page: %w", err)
	}
	out := &Page{
		Badge: p.Badge, TitleAccent: p.TitleAccent, Sub: p.Sub, PhotoURL: assetURL(p.PhotoAsset), LevelTitle: p.LevelTitle,
		LevelDetail: p.LevelDetail, Access: p.Access, Perks: p.Perks, Features: p.Features, About: p.About,
		AboutPoints: p.AboutPoints, ForWho: p.ForWho, Syllabus: p.Syllabus,
	}
	if p.WasMinor.Valid {
		was := p.WasMinor.Int64
		out.WasMinor = &was
	}
	if p.Capacity.Valid {
		capacity := p.Capacity.Int32
		out.Capacity = &capacity
	}
	if err := s.pool.QueryRow(ctx, `SELECT intro_url, intro_seconds, booked_before FROM bootcamp_pages WHERE bootcamp_id = $1`, bootcamp).
		Scan(&out.IntroURL, &out.IntroSeconds, &out.bookedBefore); err != nil {
		return nil, fmt.Errorf("bootcamp page introduction: %w", err)
	}
	return out, nil
}

func (s *PostgresStore) host(ctx context.Context, id int64) (Host, error) {
	h, err := s.q.BootcampHost(ctx, id)
	if err != nil {
		return Host{}, fmt.Errorf("bootcamp host: %w", err)
	}
	fig, err := s.q.StorefrontFigures(ctx, id)
	if err != nil {
		return Host{}, fmt.Errorf("host figures: %w", err)
	}
	return Host{
		Name: h.FullName, Handle: h.Handle, Title: h.Title, PhotoURL: assetURL(h.AvatarAsset), Verified: h.Verified, Bio: h.Bio,
		Badges: h.Badges, Students: fig.Students, Rating: fig.Rating, Reviews: fig.Reviews,
	}, nil
}

func (s *PostgresStore) more(ctx context.Context, bootcamp int64, now time.Time) ([]More, error) {
	rows, err := s.q.MoreBootcamps(ctx, dbgen.MoreBootcampsParams{Bootcamp: bootcamp, Now: at(now)})
	if err != nil {
		return nil, fmt.Errorf("more bootcamps: %w", err)
	}
	out := make([]More, 0, len(rows))
	for _, r := range rows {
		m := More{ID: r.ID, Slug: r.Slug, Title: r.Title, PriceMinor: r.PriceMinor, Currency: r.Currency, PhotoURL: assetURL(r.PhotoAsset),
			StartsAt: r.FirstStart.Time.In(kampala), Status: statusOf(r.FirstStart.Time, r.LastEnd.Time, now)}
		if r.HasCapacity {
			left := max(r.SeatsLeft, 0)
			m.SeatsLeft = &left
		}
		out = append(out, m)
	}
	return out, nil
}

// noBootcamp asks MoreBootcamps for every bootcamp with a page: no bootcamp has id 0.
const noBootcamp = 0

// Next is the slug of the soonest published bootcamp with a public page that hasn't ended: the live
// event the public /event address opens.
func (s *PostgresStore) Next(ctx context.Context, now time.Time) (string, error) {
	rows, err := s.q.MoreBootcamps(ctx, dbgen.MoreBootcampsParams{Bootcamp: noBootcamp, Now: at(now)})
	if err != nil {
		return "", fmt.Errorf("next bootcamp: %w", err)
	}
	if len(rows) == 0 {
		return "", errNotFound
	}
	return rows[0].Slug, nil
}

func (h *Handler) next(w http.ResponseWriter, r *http.Request) {
	slug, err := h.store.Next(r.Context(), time.Now())
	if errors.Is(err, errNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No live event is open right now.")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"slug": slug})
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	p, err := h.store.Page(r.Context(), chi.URLParam(r, "slug"), time.Now())
	if errors.Is(err, errNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "We couldn't find that live class.")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, p)
}
