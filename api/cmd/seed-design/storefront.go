package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The design's teacher storefront (publicPages.teacherStorefront), stored as a real teacher with a
// storefront (internal/storefront): their words and pictures, their one-to-one tutoring offer, their
// courses as catalogue items, and the design's reviews as reviews of finished tutoring sessions by the
// learners it names. The design's totals (25K+ students, 4.9 from 2,340 reviews, 96% pass rate) are
// not stored: the API counts what is in the database.

const (
	// The design shows no stars per review, only its words; each is stored as five stars.
	sampleReviewStars = 5
	sampleReviewEvery = 7 * 24 * time.Hour
)

type storefrontExport struct {
	Handle      string          `json:"handle"`
	Name        string          `json:"name"`
	Title       string          `json:"title"`
	Banner      assetRef        `json:"bannerPhoto"`
	Avatar      assetRef        `json:"avatar"`
	Quotes      []string        `json:"quotes"`
	Tags        []string        `json:"tags"`
	About       []string        `json:"about"`
	Highlights  []string        `json:"highlights"`
	Badges      json.RawMessage `json:"badges"`
	Credentials json.RawMessage `json:"credentials"`
	Booking     struct {
		Modes []struct {
			Key      string `json:"key"`
			PriceUGX int64  `json:"priceUGX"`
			Minutes  int32  `json:"minutes"`
		} `json:"modes"`
	} `json:"booking"`
	Courses []struct {
		Title    string   `json:"title"`
		Photo    assetRef `json:"photo"`
		Meta     string   `json:"meta"`
		PriceUGX int64    `json:"priceUGX"`
		WasUGX   int64    `json:"wasUGX"`
		Tint     string   `json:"tint"`
	} `json:"courses"`
	Reviews []struct {
		Name string `json:"name"`
		Text string `json:"text"`
	} `json:"reviews"`
}

type sampleTutoring struct {
	subject string
	price   int64
	minutes int32
}

type sampleReview struct{ learner, text string }

type storefrontSeed struct {
	handle, name, title, banner, avatar string
	quotes, tags, about, highlights     []string
	badges, credentials                 json.RawMessage
	tutoring                            *sampleTutoring
	courses                             []catalogueRow
	reviews                             []sampleReview
	assets                              map[string]string // site key → image path in the app
}

// knownBoards are the curricula a course's meta line can start with ("UNEB · Primary 7").
var knownBoards = map[string]bool{"UNEB": true, "KCSE": true, "WAEC": true, "IGCSE": true, "IB": true, "Cambridge": true}

// courseBoardLevel reads a course's curriculum and level from its meta line, "Any" curriculum when it names none.
func courseBoardLevel(meta string) (string, string) {
	board, level := "Any", ""
	first, _, _ := strings.Cut(meta, " · ")
	if knownBoards[first] {
		board = first
	}
	if strings.Contains(meta, "Primary") {
		level = "Primary"
	}
	return board, level
}

func compactJSON(raw json.RawMessage) (json.RawMessage, error) {
	if len(raw) == 0 {
		return json.RawMessage(`[]`), nil
	}
	var v []map[string]string
	if err := json.Unmarshal(raw, &v); err != nil {
		return nil, err
	}
	return json.Marshal(v)
}

func storefrontFromExport(raw json.RawMessage) (storefrontSeed, error) {
	var e storefrontExport
	if err := json.Unmarshal(raw, &e); err != nil {
		return storefrontSeed{}, fmt.Errorf("read the sample storefront: %w", err)
	}
	if e.Handle == "" || e.Name == "" {
		return storefrontSeed{}, errors.New("the sample storefront has no handle or name")
	}
	s := storefrontSeed{
		handle: e.Handle, name: e.Name, title: e.Title,
		quotes: e.Quotes, tags: e.Tags, about: e.About, highlights: e.Highlights,
		assets: map[string]string{},
	}
	image := func(a assetRef) string {
		if a.Path == "" {
			return ""
		}
		key := "storefront/" + strings.ToLower(path.Base(a.Path))
		s.assets[key] = a.Path
		return key
	}
	s.banner, s.avatar = image(e.Banner), image(e.Avatar)
	var err error
	if s.badges, err = compactJSON(e.Badges); err != nil {
		return storefrontSeed{}, fmt.Errorf("sample storefront badges: %w", err)
	}
	if s.credentials, err = compactJSON(e.Credentials); err != nil {
		return storefrontSeed{}, fmt.Errorf("sample storefront credentials: %w", err)
	}
	subject := "Mathematics"
	if len(e.Tags) > 0 {
		subject = e.Tags[0]
	}
	for _, m := range e.Booking.Modes {
		if m.Key == "one" {
			s.tutoring = &sampleTutoring{subject: subject, price: m.PriceUGX, minutes: m.Minutes}
		}
	}
	for _, c := range e.Courses {
		board, level := courseBoardLevel(c.Meta)
		row := catalogueRow{
			slug: slugify(c.Title), kind: "course", title: c.Title, board: board, level: level, subject: subject,
			teacher: e.Name, photo: image(c.Photo), meta: c.Meta, tint: c.Tint, price: c.PriceUGX,
		}
		if c.WasUGX > 0 {
			was := c.WasUGX
			row.was = &was
		}
		s.courses = append(s.courses, row)
	}
	for _, r := range e.Reviews {
		s.reviews = append(s.reviews, sampleReview{learner: r.Name, text: r.Text})
	}
	return s, nil
}

// upsertPerson is an account for a sample person who doesn't sign in (an unusable password).
func upsertPerson(ctx context.Context, tx pgx.Tx, name, role string) (int64, error) {
	var id int64
	err := tx.QueryRow(ctx, `INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
		  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
		VALUES ('!', false, $1, $2, 'UG', $3, false, true, false, now(), true, now())
		ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
		RETURNING id`, emailFor(name), name, role).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("account for %s: %w", name, err)
	}
	return id, nil
}

func nullIfEmpty(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// seedStorefront stores the sample teacher's storefront; it returns the teacher's handle.
func seedStorefront(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string, now time.Time) (string, error) {
	var public struct {
		Storefront json.RawMessage `json:"teacherStorefront"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil || len(public.Storefront) == 0 {
		return "", fmt.Errorf("the sample pages have no storefront (publicPages.teacherStorefront): %v", err)
	}
	s, err := storefrontFromExport(public.Storefront)
	if err != nil {
		return "", err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, s.assets); err != nil {
			return err
		}
		teacher, err := upsertPerson(ctx, tx, s.name, "teacher")
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_storefronts (user_id, handle, title, banner_asset, avatar_asset, quotes, tags, about, highlights, badges, credentials)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
			teacher, s.handle, s.title, nullIfEmpty(s.banner), nullIfEmpty(s.avatar), s.quotes, s.tags, s.about, s.highlights,
			string(s.badges), string(s.credentials)); err != nil {
			return fmt.Errorf("storefront %s: %w", s.handle, err)
		}
		// The storefront's courses are the public sample's; the signed-in learner's Explore has its own (learnerexplore.go).
		for _, c := range s.courses {
			if _, err := tx.Exec(ctx, `INSERT INTO catalogue_items (slug, kind, title, board, level, subject, teacher_name, teacher_id,
				teacher_photo_asset, photo_asset, meta, tint, price_ugx, was_ugx, listing)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'public')`,
				c.slug, c.kind, c.title, c.board, c.level, c.subject, c.teacher, teacher,
				nullIfEmpty(s.avatar), nullIfEmpty(c.photo), c.meta, c.tint, c.price, c.was); err != nil {
				return fmt.Errorf("storefront course %s: %w", c.title, err)
			}
		}
		if s.tutoring == nil {
			return nil
		}
		return seedTutoring(ctx, tx, teacher, s, now)
	})
	if err != nil {
		return "", err
	}
	return s.handle, nil
}

// seedTutoring stores the teacher's tutoring offer and the design's reviews as finished, reviewed sessions.
func seedTutoring(ctx context.Context, tx pgx.Tx, teacher int64, s storefrontSeed, now time.Time) error {
	t := s.tutoring
	if _, err := tx.Exec(ctx, `INSERT INTO tutor_profiles (user_id, subject, price_minor, currency, session_minutes, meeting_link, available)
		VALUES ($1, $2, $3, 'UGX', $4, $5, true)`, teacher, t.subject, t.price, t.minutes, hubRoom); err != nil {
		return fmt.Errorf("tutoring offer: %w", err)
	}
	for i, r := range s.reviews {
		learner, err := upsertPerson(ctx, tx, r.learner, "student")
		if err != nil {
			return err
		}
		at := now.Add(-time.Duration(i+1) * sampleReviewEvery)
		var booking int64
		if err := tx.QueryRow(ctx, `INSERT INTO tutor_bookings (learner_id, tutor_id, subject, starts_at, minutes, price_minor, currency, status, idempotency_key)
			VALUES ($1, $2, $3, $4, $5, $6, 'UGX', 'done', $7) RETURNING id`,
			learner, teacher, t.subject, at, t.minutes, t.price, fmt.Sprintf("design-review-%d", i)).Scan(&booking); err != nil {
			return fmt.Errorf("session reviewed by %s: %w", r.learner, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO tutor_reviews (booking_id, rating, comment, created_at) VALUES ($1, $2, $3, $4)`,
			booking, sampleReviewStars, r.text, at.Add(time.Duration(t.minutes)*time.Minute)); err != nil {
			return fmt.Errorf("review by %s: %w", r.learner, err)
		}
	}
	return nil
}
