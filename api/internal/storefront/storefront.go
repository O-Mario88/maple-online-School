// Package storefront serves a teacher's public storefront (/@handle) and the
// authenticated teacher storefront editor (/api/v1/teacher/storefront/): what
// the teacher writes about themselves, their featured subjects, tutoring hours,
// growth promotions, and pictures, with their tutoring offer, learners taught,
// rating, reviews, and courses read or counted from the rest of the database.
package storefront

import (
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
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
	"github.com/O-Mario88/maple-online-School/api/internal/tutoring"
)

// validHandle matches the handles teacher_storefronts accepts; anything else can't be a storefront.
var validHandle = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{1,39}$`)
var slugClean = regexp.MustCompile(`[^a-z0-9-]+`)

// bookingDays is how many days of times a teacher's page offers, from tomorrow.
const bookingDays = 5

var (
	// ErrNotFound is an unknown, unpublished or inactive teacher's storefront.
	ErrNotFound = errors.New("storefront not found")
	// ErrHandleTaken indicates another teacher already owns the requested handle.
	ErrHandleTaken = errors.New("handle already taken")
)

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
	// TutorID is who to book (POST /api/v1/tutoring/times/).
	TutorID    int64  `json:"tutor_id"`
	Subject    string `json:"subject"`
	PriceMinor int64  `json:"price_minor"`
	Currency   string `json:"currency"`
	Minutes    int32  `json:"minutes"`
	Available  bool   `json:"available"`
	// Group is the teacher's small group class, when they run one.
	Group *tutoring.Group `json:"group"`
	// Days are the times a visitor can book over the next few days, from the tutoring hours the teacher publishes.
	Days []tutoring.OpenDay `json:"days,omitempty"`
}

// Figures are counted, with what is brought forward from before Maple's records; never stored as totals.
type Figures struct {
	Students int64   `json:"students"`
	Rating   float64 `json:"rating"`
	Reviews  int64   `json:"reviews"`
	// PassRate is the percentage of exam sittings passed; nil with no sittings.
	PassRate  *int64 `json:"pass_rate"`
	Countries int64  `json:"countries"`
	Courses   int64  `json:"courses"`
	Shorts    int64  `json:"shorts"`
}

// passRate is the whole percentage of sittings passed, or nil when there were none.
func passRate(sitters, passes int64) *int64 {
	if sitters <= 0 {
		return nil
	}
	rate := (passes*100 + sitters/2) / sitters
	return &rate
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
	// Lessons is how many lessons the course's outline holds (0 without an outline).
	Lessons int32 `json:"lessons"`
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
	// Upcoming is what a visitor can join next: open group tutoring sessions and live classes (upcoming.go).
	Upcoming []Upcoming `json:"upcoming"`
	// Online is whether the teacher has Maple open now (presence.go).
	Online       bool            `json:"online"`
	Published    *bool           `json:"published,omitempty"`
	EditorConfig json.RawMessage `json:"editor_config,omitempty"`
	UpdatedAt    *time.Time      `json:"updated_at,omitempty"`
}

// EditorSaveInput is what a teacher submits from /teach/storefront.
type EditorSaveInput struct {
	Handle        string          `json:"handle"`
	Title         string          `json:"title"`
	IntroVideoURL *string         `json:"intro_video_url"`
	About         []string        `json:"about"`
	Tags          []string        `json:"tags"`
	Highlights    []string        `json:"highlights"`
	Published     bool            `json:"published"`
	EditorConfig  json.RawMessage `json:"editor_config"`
	Tutoring      *Tutoring       `json:"tutoring"`
}

type Store interface {
	ByHandle(ctx context.Context, handle string) (Storefront, error)
	ByUser(ctx context.Context, userID int64) (Storefront, error)
	Save(ctx context.Context, userID int64, in EditorSaveInput) (Storefront, error)
	Following(ctx context.Context, user int64, handle string) (bool, error)
	SetFollow(ctx context.Context, user int64, handle string, on bool) error
	TeacherOnline(ctx context.Context, handle string) (Presence, error)
	Report(ctx context.Context, user int64) error
	Leave(ctx context.Context, user int64) error
}

type PostgresStore struct {
	pool *pgxpool.Pool
	q    *dbgen.Queries
}

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore {
	return &PostgresStore{pool: pool, q: dbgen.New(pool)}
}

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

func defaultHandle(fullName string, userID int64) string {
	s := strings.ToLower(strings.TrimSpace(fullName))
	s = strings.ReplaceAll(s, ".", "")
	s = slugClean.ReplaceAllString(s, "-")
	s = strings.Trim(s, "-")
	if len(s) < 2 {
		s = fmt.Sprintf("teacher-%d", userID)
	}
	if len(s) > 40 {
		s = strings.Trim(s[:40], "-")
	}
	if !validHandle.MatchString(s) {
		return fmt.Sprintf("teacher-%d", userID)
	}
	return s
}

func rawConfig(b []byte) json.RawMessage {
	if len(b) == 0 || string(b) == "{}" {
		return nil
	}
	return json.RawMessage(b)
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
		EditorConfig: rawConfig(row.EditorConfig),
	}
	if err := json.Unmarshal(row.Badges, &out.Badges); err != nil {
		return Storefront{}, fmt.Errorf("storefront %s badges: %w", handle, err)
	}
	if err := json.Unmarshal(row.Credentials, &out.Credentials); err != nil {
		return Storefront{}, fmt.Errorf("storefront %s credentials: %w", handle, err)
	}
	if row.TutorPriceMinor.Valid {
		out.Tutoring = &Tutoring{
			TutorID: row.UserID, Subject: row.TutorSubject.String, PriceMinor: row.TutorPriceMinor.Int64, Currency: strings.TrimSpace(row.TutorCurrency.String),
			Minutes: row.TutorMinutes.Int32, Available: row.TutorAvailable,
		}
		if out.Tutoring.Group, err = tutoring.GroupClass(ctx, s.pool, row.UserID); err != nil {
			return Storefront{}, err
		}
		if out.Tutoring.Days, err = tutoring.OpenDays(ctx, s.pool, row.UserID, time.Now(), bookingDays); err != nil {
			return Storefront{}, err
		}
	}
	if out.Online, err = s.online(ctx, row.UserID); err != nil {
		return Storefront{}, err
	}
	if out.Figures, out.Reviews, err = s.counted(ctx, row.UserID); err != nil {
		return Storefront{}, err
	}
	if out.Courses, err = s.courses(ctx, row.UserID); err != nil {
		return Storefront{}, err
	}
	if out.Upcoming, err = s.upcoming(ctx, row.UserID, time.Now()); err != nil {
		return Storefront{}, err
	}
	return out, nil
}

// ByUser returns the signed-in teacher's storefront for editing, synthesizing defaults if unsaved.
func (s *PostgresStore) ByUser(ctx context.Context, userID int64) (Storefront, error) {
	row, err := s.q.StorefrontByUser(ctx, userID)
	if errors.Is(err, pgx.ErrNoRows) {
		info, iErr := s.q.StorefrontUserInfo(ctx, userID)
		if iErr != nil {
			if errors.Is(iErr, pgx.ErrNoRows) {
				return Storefront{}, ErrNotFound
			}
			return Storefront{}, fmt.Errorf("storefront user %d: %w", userID, iErr)
		}
		unsaved := false // it has no public page until the teacher saves it
		out := Storefront{
			Handle:      defaultHandle(info.FullName, userID),
			Name:        info.FullName,
			Title:       "Online Teacher & Tutor",
			Quotes:      []string{},
			Tags:        []string{},
			About:       []string{},
			Highlights:  []string{},
			Badges:      []Badge{},
			Credentials: []Credential{},
			Published:   &unsaved,
		}
		if info.TutorPriceMinor.Valid {
			out.Tutoring = &Tutoring{
				Subject:    info.TutorSubject.String,
				PriceMinor: info.TutorPriceMinor.Int64,
				Currency:   strings.TrimSpace(info.TutorCurrency.String),
				Minutes:    info.TutorMinutes.Int32,
				Available:  info.TutorAvailable,
			}
		}
		if out.Figures, out.Reviews, err = s.counted(ctx, userID); err != nil {
			return Storefront{}, err
		}
		if out.Courses, err = s.courses(ctx, userID); err != nil {
			return Storefront{}, err
		}
		return out, nil
	}
	if err != nil {
		return Storefront{}, fmt.Errorf("storefront by user %d: %w", userID, err)
	}

	pub := row.Published
	upd := row.UpdatedAt.Time
	out := Storefront{
		Handle:        row.Handle,
		Name:          row.FullName,
		Title:         row.Title,
		BannerURL:     assetURL(row.BannerAsset),
		AvatarURL:     assetURL(row.AvatarAsset),
		IntroVideoURL: text(row.IntroVideoUrl),
		Quotes:        orEmpty(row.Quotes),
		Tags:          orEmpty(row.Tags),
		About:         orEmpty(row.About),
		Highlights:    orEmpty(row.Highlights),
		Badges:        []Badge{},
		Credentials:   []Credential{},
		Published:     &pub,
		EditorConfig:  rawConfig(row.EditorConfig),
		UpdatedAt:     &upd,
	}
	if err := json.Unmarshal(row.Badges, &out.Badges); err != nil {
		return Storefront{}, fmt.Errorf("storefront user %d badges: %w", userID, err)
	}
	if err := json.Unmarshal(row.Credentials, &out.Credentials); err != nil {
		return Storefront{}, fmt.Errorf("storefront user %d credentials: %w", userID, err)
	}
	if row.TutorPriceMinor.Valid {
		out.Tutoring = &Tutoring{
			Subject:    row.TutorSubject.String,
			PriceMinor: row.TutorPriceMinor.Int64,
			Currency:   strings.TrimSpace(row.TutorCurrency.String),
			Minutes:    row.TutorMinutes.Int32,
			Available:  row.TutorAvailable,
		}
	}
	if out.Figures, out.Reviews, err = s.counted(ctx, userID); err != nil {
		return Storefront{}, err
	}
	if out.Courses, err = s.courses(ctx, userID); err != nil {
		return Storefront{}, err
	}
	return out, nil
}

// Save upserts the teacher's storefront and optional tutoring offer atomically.
func (s *PostgresStore) Save(ctx context.Context, userID int64, in EditorSaveInput) (Storefront, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Storefront{}, fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := dbgen.New(tx)

	taken, err := q.HandleTakenByOther(ctx, dbgen.HandleTakenByOtherParams{Handle: in.Handle, UserID: userID})
	if err != nil {
		return Storefront{}, fmt.Errorf("check handle: %w", err)
	}
	if taken {
		return Storefront{}, ErrHandleTaken
	}

	var video pgtype.Text
	if in.IntroVideoURL != nil && strings.TrimSpace(*in.IntroVideoURL) != "" {
		video = pgtype.Text{String: strings.TrimSpace(*in.IntroVideoURL), Valid: true}
	}
	cfg := in.EditorConfig
	if len(cfg) == 0 || string(cfg) == "null" {
		cfg = json.RawMessage(`{}`)
	}

	if err := q.UpsertTeacherStorefront(ctx, dbgen.UpsertTeacherStorefrontParams{
		UserID:        userID,
		Handle:        in.Handle,
		Title:         in.Title,
		IntroVideoUrl: video,
		Tags:          orEmpty(in.Tags),
		About:         orEmpty(in.About),
		Highlights:    orEmpty(in.Highlights),
		Published:     in.Published,
		EditorConfig:  cfg,
	}); err != nil {
		return Storefront{}, fmt.Errorf("save storefront: %w", err)
	}

	if in.Tutoring != nil && in.Tutoring.PriceMinor > 0 {
		subj := strings.TrimSpace(in.Tutoring.Subject)
		if subj == "" {
			subj = "Mathematics"
		}
		if len(subj) > 60 {
			subj = subj[:60]
		}
		mins := in.Tutoring.Minutes
		if mins < 5 {
			mins = 5
		}
		if mins > 120 {
			mins = 120
		}
		curr := strings.ToUpper(strings.TrimSpace(in.Tutoring.Currency))
		if len(curr) != 3 {
			curr = "UGX"
		}
		if err := q.UpsertTeacherTutorOffer(ctx, dbgen.UpsertTeacherTutorOfferParams{
			UserID:         userID,
			Subject:        subj,
			PriceMinor:     in.Tutoring.PriceMinor,
			Currency:       curr,
			SessionMinutes: mins,
			MeetingLink:    fmt.Sprintf("https://meet.maple.school/%s", in.Handle),
			Available:      in.Tutoring.Available,
		}); err != nil {
			return Storefront{}, fmt.Errorf("save tutor offer: %w", err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return Storefront{}, fmt.Errorf("commit: %w", err)
	}
	return s.ByUser(ctx, userID)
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
	return Figures{Students: fig.Students, Rating: fig.Rating, Reviews: fig.Reviews, PassRate: passRate(fig.Sitters, fig.Passes),
		Countries: fig.Countries, Courses: fig.Courses, Shorts: fig.Shorts}, reviews, nil
}

func (s *PostgresStore) courses(ctx context.Context, teacher int64) ([]Course, error) {
	rows, err := s.q.StorefrontCourses(ctx, pgtype.Int8{Int64: teacher, Valid: true})
	if err != nil {
		return nil, fmt.Errorf("storefront courses: %w", err)
	}
	out := make([]Course, 0, len(rows))
	for _, r := range rows {
		c := Course{Slug: r.Slug, Kind: r.Kind, Title: r.Title, Meta: r.Meta, PhotoURL: assetURL(r.PhotoAsset), PriceUGX: r.PriceUgx, Lessons: r.Lessons}
		if r.WasUgx.Valid {
			was := r.WasUgx.Int64
			c.WasUGX = &was
		}
		out = append(out, c)
	}
	return out, nil
}

// Handler serves public storefronts and (when MountEditor is called) the teacher editor API.
type Handler struct{ store Store }

func NewHandler(store Store) *Handler { return &Handler{store: store} }

func (h *Handler) Mount(r chi.Router) {
	r.Get("/api/v1/storefronts/{handle}/", h.get)
}

// MountEditor mounts the authenticated teacher storefront editor endpoints.
func (h *Handler) MountEditor(r chi.Router, requireUser func(http.Handler) http.Handler) {
	r.Group(func(r chi.Router) {
		r.Use(requireUser)
		r.Get("/api/v1/teacher/storefront/", h.getMine)
		r.Put("/api/v1/teacher/storefront/", h.saveMine)
	})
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

func (h *Handler) getMine(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	s, err := h.store.ByUser(r.Context(), user.ID)
	if errors.Is(err, ErrNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Account not found.")
		return
	}
	if err != nil {
		slog.Error("storefront: getMine", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, s)
}

func (h *Handler) saveMine(w http.ResponseWriter, r *http.Request) {
	var in EditorSaveInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send valid JSON storefront fields.")
		return
	}
	in.Handle = strings.ToLower(strings.TrimSpace(in.Handle))
	if !validHandle.MatchString(in.Handle) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Username must be 2–40 lowercase letters, numbers, or hyphens.")
		return
	}
	in.Title = strings.TrimSpace(in.Title)
	if len(in.Title) > 120 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Role / title must be 120 characters or fewer.")
		return
	}
	if len(in.EditorConfig) > 0 && string(in.EditorConfig) != "null" {
		var obj map[string]any
		if err := json.Unmarshal(in.EditorConfig, &obj); err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Editor config must be a JSON object.")
			return
		}
	}
	user := identity.UserFrom(r.Context())
	saved, err := h.store.Save(r.Context(), user.ID, in)
	switch {
	case errors.Is(err, ErrHandleTaken):
		httpx.WriteError(w, http.StatusConflict, "handle_taken", "That @username is already taken. Try another one.")
	case err != nil:
		slog.Error("storefront: saveMine", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Could not save storefront.")
	default:
		httpx.WriteJSON(w, http.StatusOK, saved)
	}
}
