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
// site_content 'shorts' with the pictures in site_assets. Nothing counts who watched, liked or shared a
// short, so no such figure is stored or sent.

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
	Topics    []string      `json:"topics"`
	Promises  []string      `json:"promises"`
	HeroPhoto *string       `json:"hero_photo"`
	Clips     []StoredShort `json:"clips"`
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
}

type Shorts struct {
	Topics       []string `json:"topics"`
	Promises     []string `json:"promises"`
	HeroPhotoURL *string  `json:"hero_photo_url"`
	Clips        []Short  `json:"clips"`
}

// shortTint is the only kind of tint a clip may carry: a #rrggbb colour.
var shortTint = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

// shorts turns stored content into what visitors get; a tint that isn't a colour is dropped.
func shorts(s StoredShorts) Shorts {
	out := Shorts{
		Topics: orEmpty(s.Topics), Promises: orEmpty(s.Promises), HeroPhotoURL: assetURL(s.HeroPhoto),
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
			PhotoURL: assetURL(c.Photo),
		})
	}
	return out
}

// Shorts is Maple Shorts as Maple wrote it; ErrNotFound before any is stored.
func (s *PostgresStore) Shorts(ctx context.Context) (Shorts, error) {
	body, err := s.q.SiteContent(ctx, "shorts")
	if errors.Is(err, pgx.ErrNoRows) {
		return Shorts{}, ErrNotFound
	}
	if err != nil {
		return Shorts{}, fmt.Errorf("shorts content: %w", err)
	}
	var stored StoredShorts
	if err := json.Unmarshal(body, &stored); err != nil {
		return Shorts{}, fmt.Errorf("shorts content is not valid: %w", err)
	}
	return shorts(stored), nil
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
