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

// Maple Shorts (/shorts): the clips Maple lists, their topics and the page's promises, stored as
// site_content 'shorts' with the pictures in site_assets. Each clip's views, likes and comments are counted
// in shorts_engagement.go.

// ShortCaption is the big caption painted on a clip, with one highlighted phrase.
type ShortCaption struct {
	Lead      string `json:"lead"`
	Highlight string `json:"highlight"`
	Tail      string `json:"tail"`
}

type StoredShort struct {
	ID           string       `json:"id"`
	Title        string       `json:"title"`
	Topic        string       `json:"topic"`
	Board        string       `json:"board"`
	Level        string       `json:"level"`
	Subject      string       `json:"subject"`
	Type         string       `json:"type"`
	Language     string       `json:"language"`
	Teacher      string       `json:"teacher"`
	TeacherTitle string       `json:"teacher_title"`
	Meta         string       `json:"meta"`
	Caption      ShortCaption `json:"caption"`
	Tint         string       `json:"tint"`
	Emoji        string       `json:"emoji"`
	Description  string       `json:"description"`
	Tags         []string     `json:"tags"`
	Photo        *string      `json:"photo"`
}

type StoredShorts struct {
	// CourseSlug is the course the viewer's "Full subject" link opens; "" hides the link.
	CourseSlug string        `json:"course_slug,omitempty"`
	Topics     []string      `json:"topics"`
	Promises   []string      `json:"promises"`
	HeroPhoto  *string       `json:"hero_photo"`
	Clips      []StoredShort `json:"clips"`
}

// Short is one clip as a visitor gets it, its picture as a URL.
type Short struct {
	ID           string       `json:"id"`
	Title        string       `json:"title"`
	Topic        string       `json:"topic"`
	Board        string       `json:"board"`
	Level        string       `json:"level"`
	Subject      string       `json:"subject"`
	Type         string       `json:"type"`
	Language     string       `json:"language"`
	Teacher      string       `json:"teacher"`
	TeacherTitle string       `json:"teacher_title"`
	Meta         string       `json:"meta"`
	Caption      ShortCaption `json:"caption"`
	Tint         string       `json:"tint"`
	Emoji        string       `json:"emoji"`
	Description  string       `json:"description"`
	Tags         []string     `json:"tags"`
	PhotoURL     *string      `json:"photo_url"`
	Views        int64        `json:"views"`
	Likes        int64        `json:"likes"`
	Comments     int64        `json:"comments"`
}

type Shorts struct {
	CourseSlug   string   `json:"course_slug"`
	Topics       []string `json:"topics"`
	Promises     []string `json:"promises"`
	HeroPhotoURL *string  `json:"hero_photo_url"`
	Clips        []Short  `json:"clips"`
}

// shortTint is the only kind of tint a clip may carry: a #rrggbb colour.
var shortTint = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

// shorts turns stored content into what visitors get, with each clip's counts; a tint that isn't a colour is
// dropped.
func shorts(s StoredShorts, counts map[string]Counts) Shorts {
	out := Shorts{
		CourseSlug: s.CourseSlug,
		Topics:     orEmpty(s.Topics), Promises: orEmpty(s.Promises), HeroPhotoURL: assetURL(s.HeroPhoto),
		Clips: make([]Short, 0, len(s.Clips)),
	}
	for _, c := range s.Clips {
		tint := c.Tint
		if !shortTint.MatchString(tint) {
			if tint != "" {
				slog.Warn("site: a short's tint is not a colour", "id", c.ID)
			}
			tint = ""
		}
		out.Clips = append(out.Clips, Short{
			ID: c.ID, Title: c.Title, Topic: c.Topic, Board: c.Board, Level: c.Level, Subject: c.Subject,
			Type: c.Type, Language: c.Language, Teacher: c.Teacher, TeacherTitle: c.TeacherTitle, Meta: c.Meta,
			Caption: c.Caption, Tint: tint, Emoji: c.Emoji, Description: c.Description, Tags: orEmpty(c.Tags),
			PhotoURL: assetURL(c.Photo), Views: counts[c.ID].Views, Likes: counts[c.ID].Likes, Comments: counts[c.ID].Comments,
		})
	}
	return out
}

// Shorts is Maple Shorts as Maple wrote it; ErrNotFound before any is stored.
func (s *PostgresStore) Shorts(ctx context.Context) (Shorts, error) {
	stored, err := s.storedShorts(ctx)
	if err != nil {
		return Shorts{}, err
	}
	counts, err := s.shortCounts(ctx)
	if err != nil {
		return Shorts{}, err
	}
	return shorts(stored, counts), nil
}

// storedShorts is the feed as Maple stored it; ErrNotFound before any is stored.
func (s *PostgresStore) storedShorts(ctx context.Context) (StoredShorts, error) {
	body, err := s.q.SiteContent(ctx, "shorts")
	if errors.Is(err, pgx.ErrNoRows) {
		return StoredShorts{}, ErrNotFound
	}
	if err != nil {
		return StoredShorts{}, fmt.Errorf("shorts content: %w", err)
	}
	var stored StoredShorts
	if err := json.Unmarshal(body, &stored); err != nil {
		return StoredShorts{}, fmt.Errorf("shorts content is not valid: %w", err)
	}
	return stored, nil
}

func (h *Handler) shorts(w http.ResponseWriter, r *http.Request) {
	content, err := h.store.Shorts(r.Context())
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, "shorts", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, content)
}
