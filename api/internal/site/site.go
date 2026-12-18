// Package site serves the public site's content and images: the homepage's words, curricula, sample
// lesson and pictures, stored in the database (site_content, site_assets) so Maple can change them
// without an app release. The homepage's figures are counted from the database, never stored.
package site

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// AssetPrefix is where site images are served; content names an image by key and gets this + key.
const AssetPrefix = "/api/v1/site/assets/"

// assetCache is how long browsers keep a site image.
const assetCache = "public, max-age=3600"

var (
	ErrNotFound = errors.New("not found")
	// The same rule as site_assets.key: lower-case letters, digits and / _ . -, no "..".
	assetKey = regexp.MustCompile(`^[a-z0-9][a-z0-9/_.-]{0,159}$`)
)

// ValidAssetKey reports whether key may name a site image.
func ValidAssetKey(key string) bool { return assetKey.MatchString(key) && !strings.Contains(key, "..") }

// AssetURL is where the image stored under key is served.
func AssetURL(key string) string { return AssetPrefix + key }

func assetURL(key *string) *string {
	if key == nil || *key == "" {
		return nil
	}
	u := AssetURL(*key)
	return &u
}

// ---- stored content (site_content.body for "home"); images are site_assets keys ----

type Frame struct {
	W      float64 `json:"w"`
	H      float64 `json:"h"`
	Left   float64 `json:"left"`
	PhoneX float64 `json:"phone_x"`
	PhoneW float64 `json:"phone_w"`
}

type Headline struct {
	Lead   string `json:"lead"`
	Pre    string `json:"pre"`
	Accent string `json:"accent"`
}

type Point struct {
	Label string `json:"label"`
	Icon  string `json:"icon"`
	Color string `json:"color"`
}

type Question struct {
	Text    string   `json:"text"`
	Options []string `json:"options"`
	Answer  int      `json:"answer"`
}

type Copy struct {
	Heading string  `json:"heading"`
	Intro   string  `json:"intro"`
	Points  []Point `json:"points"`
	Perfect string  `json:"perfect"`
	Partial string  `json:"partial"`
	Finish  string  `json:"finish"`
}

// StoredCurriculum, StoredStat and StoredHome are the homepage as site_content keeps it.
type StoredCurriculum struct {
	Code   string `json:"code"`
	Region string `json:"region"`
	Badge  string `json:"badge"`
}

type StoredStat struct {
	Metric string `json:"metric"`
	Label  string `json:"label"`
	Icon   string `json:"icon"`
	Color  string `json:"color"`
}

type StoredHero struct {
	Asset string `json:"asset"`
	Frame Frame  `json:"frame"`
}

type StoredLesson struct {
	Title       string     `json:"title"`
	Poster      *string    `json:"poster"`
	VideoURL    *string    `json:"video_url"`
	Questions   []Question `json:"questions"`
	Trophy      string     `json:"trophy"`
	Results     []string   `json:"results"`
	FirstPicked bool       `json:"first_picked"`
	Copy        Copy       `json:"copy"`
}

type StoredHome struct {
	Eyebrow       string             `json:"eyebrow"`
	Headline      Headline           `json:"headline"`
	Sub           string             `json:"sub"`
	Hero          StoredHero         `json:"hero"`
	StickyNote    string             `json:"sticky_note"`
	StoryVideoURL *string            `json:"story_video_url"`
	Curricula     []StoredCurriculum `json:"curricula"`
	Trust         []Point            `json:"trust"`
	Stats         []StoredStat       `json:"stats"`
	Lesson        StoredLesson       `json:"lesson"`
}

// ---- what visitors get ----

type Hero struct {
	PhotoURL string `json:"photo_url"`
	Frame    Frame  `json:"frame"`
}

type Curriculum struct {
	Code     string `json:"code"`
	Region   string `json:"region"`
	BadgeURL string `json:"badge_url"`
}

type Stat struct {
	Metric string `json:"metric"`
	Value  int64  `json:"value"`
	Label  string `json:"label"`
	Icon   string `json:"icon"`
	Color  string `json:"color"`
}

type Lesson struct {
	Title       string     `json:"title"`
	PosterURL   *string    `json:"poster_url"`
	VideoURL    *string    `json:"video_url"`
	Questions   []Question `json:"questions"`
	TrophyURL   string     `json:"trophy_url"`
	Results     []string   `json:"results"`
	FirstPicked bool       `json:"first_picked"`
	Copy        Copy       `json:"copy"`
}

// Home is the homepage as a visitor gets it: images as URLs and the figures counted now.
type Home struct {
	Eyebrow       string       `json:"eyebrow"`
	Headline      Headline     `json:"headline"`
	Sub           string       `json:"sub"`
	Hero          Hero         `json:"hero"`
	StickyNoteURL string       `json:"sticky_note_url"`
	StoryVideoURL *string      `json:"story_video_url"`
	Curricula     []Curriculum `json:"curricula"`
	Trust         []Point      `json:"trust"`
	Stats         []Stat       `json:"stats"`
	Lesson        Lesson       `json:"lesson"`
}

// Figures are the counts the homepage's and about page's stats show.
type Figures struct{ Learners, Teachers, Schools, Countries, Resources int64 }

func (f Figures) value(metric string) (int64, bool) {
	switch metric {
	case "learners":
		return f.Learners, true
	case "teachers":
		return f.Teachers, true
	case "schools":
		return f.Schools, true
	case "countries":
		return f.Countries, true
	case "resources":
		return f.Resources, true
	}
	return 0, false
}

// home turns stored content into what visitors get, with the figures counted now.
func home(s StoredHome, f Figures) Home {
	h := Home{
		Eyebrow: s.Eyebrow, Headline: s.Headline, Sub: s.Sub,
		Hero:          Hero{PhotoURL: AssetURL(s.Hero.Asset), Frame: s.Hero.Frame},
		StickyNoteURL: AssetURL(s.StickyNote), StoryVideoURL: s.StoryVideoURL,
		Curricula: make([]Curriculum, 0, len(s.Curricula)), Trust: s.Trust,
		Lesson: Lesson{
			Title: s.Lesson.Title, PosterURL: assetURL(s.Lesson.Poster), VideoURL: s.Lesson.VideoURL,
			Questions: s.Lesson.Questions, TrophyURL: AssetURL(s.Lesson.Trophy), Results: s.Lesson.Results,
			FirstPicked: s.Lesson.FirstPicked, Copy: s.Lesson.Copy,
		},
	}
	for _, c := range s.Curricula {
		h.Curricula = append(h.Curricula, Curriculum{Code: c.Code, Region: c.Region, BadgeURL: AssetURL(c.Badge)})
	}
	h.Stats = stats(s.Stats, f, "homepage")
	return h
}

// stats counts each stored stat now; a stat with a metric Maple doesn't count is left out.
func stats(stored []StoredStat, f Figures, page string) []Stat {
	out := make([]Stat, 0, len(stored))
	for _, st := range stored {
		v, ok := f.value(st.Metric)
		if !ok {
			slog.Warn("site: stat with an unknown metric", "page", page, "metric", st.Metric)
			continue
		}
		out = append(out, Stat{Metric: st.Metric, Value: v, Label: st.Label, Icon: st.Icon, Color: st.Color})
	}
	return out
}

// Reach is what the sign-in and sign-up panel counts: learners, schools, and books and resources.
type Reach struct {
	Learners  int64 `json:"learners"`
	Schools   int64 `json:"schools"`
	Resources int64 `json:"resources"`
}

// Asset is a stored image.
type Asset struct {
	ContentType string
	Bytes       []byte
	UpdatedAt   time.Time
}

type Store interface {
	Home(ctx context.Context) (Home, error)
	About(ctx context.Context) (About, error)
	Teachers(ctx context.Context) (Teachers, error)
	Reach(ctx context.Context) (Reach, error)
	Help(ctx context.Context) (Help, error)
	Pricing(ctx context.Context) (Pricing, error)
	Billing(ctx context.Context) (Billing, error)
	Schools(ctx context.Context) (Schools, error)
	SchoolsPricing(ctx context.Context) (SchoolsPricing, error)
	Shorts(ctx context.Context) (Shorts, error)
	Asset(ctx context.Context, key string) (Asset, error)
}

type PostgresStore struct {
	q    *dbgen.Queries
	pool *pgxpool.Pool
}

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore {
	return &PostgresStore{q: dbgen.New(pool), pool: pool}
}

// Home is the homepage's content with its figures counted now; ErrNotFound before any is stored.
func (s *PostgresStore) Home(ctx context.Context) (Home, error) {
	body, err := s.q.SiteContent(ctx, "home")
	if errors.Is(err, pgx.ErrNoRows) {
		return Home{}, ErrNotFound
	}
	if err != nil {
		return Home{}, fmt.Errorf("homepage content: %w", err)
	}
	var stored StoredHome
	if err := json.Unmarshal(body, &stored); err != nil {
		return Home{}, fmt.Errorf("homepage content is not valid: %w", err)
	}
	f, err := s.figures(ctx)
	if err != nil {
		return Home{}, fmt.Errorf("homepage figures: %w", err)
	}
	return home(stored, f), nil
}

// figures counts what the site's stats show, now.
func (s *PostgresStore) figures(ctx context.Context) (Figures, error) {
	f, err := s.q.SiteFigures(ctx)
	if err != nil {
		return Figures{}, err
	}
	return Figures{Learners: f.Learners, Teachers: f.Teachers, Schools: f.Schools, Countries: f.Countries, Resources: f.Resources}, nil
}

// Reach is the sign-in panel's figures, counted now.
func (s *PostgresStore) Reach(ctx context.Context) (Reach, error) {
	r, err := s.q.SiteReach(ctx)
	if err != nil {
		return Reach{}, fmt.Errorf("sign-in figures: %w", err)
	}
	return Reach{Learners: r.Learners, Schools: r.Schools, Resources: r.Resources}, nil
}

func (s *PostgresStore) Asset(ctx context.Context, key string) (Asset, error) {
	a, err := s.q.SiteAsset(ctx, key)
	if errors.Is(err, pgx.ErrNoRows) {
		return Asset{}, ErrNotFound
	}
	if err != nil {
		return Asset{}, fmt.Errorf("site image %s: %w", key, err)
	}
	return Asset{ContentType: a.ContentType, Bytes: a.Bytes, UpdatedAt: a.UpdatedAt.Time}, nil
}

// Handler serves the public site's content; nothing here needs a sign-in.
type Handler struct{ store Store }

func NewHandler(store Store) *Handler { return &Handler{store: store} }

func (h *Handler) Mount(r chi.Router) {
	r.Get("/api/v1/site/home/", h.home)
	r.Get("/api/v1/site/about/", h.about)
	r.Get("/api/v1/site/teachers/", h.teachers)
	r.Get("/api/v1/site/reach/", h.reach)
	r.Get("/api/v1/site/help/", h.help)
	r.Get("/api/v1/site/pricing/", h.pricing)
	r.Get("/api/v1/site/billing/", h.billing)
	r.Get("/api/v1/site/schools/", h.schools)
	r.Get("/api/v1/site/schools/pricing/", h.schoolsPricing)
	r.Get("/api/v1/site/shorts/", h.shorts)
	r.Get(AssetPrefix+"*", h.asset)
}

func notFound(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
}

func serverError(w http.ResponseWriter, what string, err error) {
	slog.Error("site: "+what, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

func (h *Handler) home(w http.ResponseWriter, r *http.Request) {
	content, err := h.store.Home(r.Context())
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, "homepage", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, content)
}

func (h *Handler) reach(w http.ResponseWriter, r *http.Request) {
	figures, err := h.store.Reach(r.Context())
	if err != nil {
		serverError(w, "sign-in figures", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, figures)
}

func (h *Handler) asset(w http.ResponseWriter, r *http.Request) {
	key := chi.URLParam(r, "*")
	if !ValidAssetKey(key) {
		notFound(w)
		return
	}
	a, err := h.store.Asset(r.Context(), key)
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, "image "+key, err)
		return
	}
	w.Header().Set("Content-Type", a.ContentType)
	w.Header().Set("Cache-Control", assetCache)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, "", a.UpdatedAt, bytes.NewReader(a.Bytes))
}
