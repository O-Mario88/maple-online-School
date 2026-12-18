package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"path"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The teacher's storefront editor design (teacher.storefrontEditor, /teach/storefront) becomes the design
// teacher's own storefront: their name, @username, title, bio, photo and intro video, featured subjects,
// tutoring offer and hours, and their promotion. The two reviews it shows are stored as reviews of finished
// tutoring sessions by those learners. Its figures (102 learners, 4.9 from 128 reviews) count more than
// that: what the records can't reproduce is brought forward (teacher_brought_forward), and the API adds
// what it counts.

const editorAssetDir = "storefront-editor"

type editorSubject struct {
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	Description string   `json:"description"`
	Tags        []string `json:"tags"`
	Tone        string   `json:"tone"`
	Icon        string   `json:"icon"`
	Featured    bool     `json:"featured"`
}

type editorHours struct {
	Day       string  `json:"day"`
	Available bool    `json:"available"`
	Start     *string `json:"start"`
	End       *string `json:"end"`
}

type editorPromotion struct {
	ID              string `json:"id"`
	Active          bool   `json:"active"`
	Title           string `json:"title"`
	DiscountPercent int    `json:"discount_percent"`
	Description     string `json:"description"`
	ValidRange      string `json:"valid_range"`
}

// editorConfig is teacher_storefronts.editor_config as the editor saves it.
type editorConfig struct {
	DisplayName   string            `json:"display_name"`
	Timezone      string            `json:"timezone"`
	Subjects      []editorSubject   `json:"subjects"`
	TutoringHours []editorHours     `json:"tutoring_hours"`
	Promotions    []editorPromotion `json:"promotions"`
}

type editorReview struct {
	learner, text string
	stars         int
	at            time.Time
}

type storefrontEditorSeed struct {
	handle, title, bio, videoURL string
	avatar, banner               string
	config                       editorConfig
	price                        int64
	minutes                      int
	available                    bool
	students, reviewCount        int64
	// stars are the sample's rating times its reviews: every star it counts.
	stars   int64
	reviews []editorReview
	assets  map[string]string
}

// subjectTones are the editor's tones for the featured subjects, in the sample's order.
var subjectTones = []string{"blue", "warning", "good"}

func storefrontEditorFromExport(raw json.RawMessage) (storefrontEditorSeed, error) {
	var e struct {
		Avatar        assetRef `json:"avatar"`
		Banner        assetRef `json:"bannerTeacher"`
		DisplayName   string   `json:"displayName"`
		Username      string   `json:"username"`
		RoleTitle     string   `json:"roleTitle"`
		Rating        string   `json:"rating"`
		ReviewsCount  int64    `json:"reviewsCount"`
		Bio           string   `json:"bio"`
		Timezone      string   `json:"timezone"`
		IntroVideoURL string   `json:"introVideoUrl"`
		Tutoring      struct {
			PriceMinor int64  `json:"priceMinor"`
			Currency   string `json:"currency"`
			Minutes    int    `json:"minutes"`
			Available  bool   `json:"available"`
		} `json:"tutoring"`
		StudentsCount int64 `json:"studentsCount"`
		Reviews       []struct {
			Learner string `json:"learner"`
			Rating  int    `json:"rating"`
			Text    string `json:"text"`
			At      string `json:"at"`
		} `json:"reviews"`
		Subjects []struct {
			ID          string   `json:"id"`
			Title       string   `json:"title"`
			Description string   `json:"description"`
			Tags        []string `json:"tags"`
			Icon        string   `json:"icon"`
			Featured    bool     `json:"featured"`
		} `json:"subjects"`
		TutoringHours []struct {
			Day   string  `json:"day"`
			Start *string `json:"start"`
			End   *string `json:"end"`
		} `json:"tutoringHours"`
		Promotion struct {
			Status          string `json:"status"`
			Title           string `json:"title"`
			DiscountPercent int    `json:"discountPercent"`
			Description     string `json:"description"`
			ValidRange      string `json:"validRange"`
		} `json:"promotion"`
	}
	if err := json.Unmarshal(raw, &e); err != nil {
		return storefrontEditorSeed{}, fmt.Errorf("read the storefront editor: %w", err)
	}
	if e.Username == "" || e.DisplayName == "" || e.Avatar.Path == "" {
		return storefrontEditorSeed{}, errors.New("the storefront editor has no username, name or photo")
	}
	if e.Tutoring.Currency != "UGX" || e.Tutoring.PriceMinor <= 0 || e.Tutoring.Minutes <= 0 {
		return storefrontEditorSeed{}, fmt.Errorf("the storefront editor's tutoring offer: %+v", e.Tutoring)
	}
	if len(e.TutoringHours) != 7 {
		return storefrontEditorSeed{}, fmt.Errorf("the storefront editor has %d days of tutoring hours, not 7", len(e.TutoringHours))
	}
	rating, err := strconv.ParseFloat(e.Rating, 64)
	if err != nil || rating <= 0 || rating > 5 || e.ReviewsCount < int64(len(e.Reviews)) {
		return storefrontEditorSeed{}, fmt.Errorf("the storefront editor's rating %q from %d reviews", e.Rating, e.ReviewsCount)
	}
	s := storefrontEditorSeed{
		handle: e.Username, title: e.RoleTitle, bio: e.Bio, videoURL: e.IntroVideoURL,
		avatar: editorAssetDir + "/" + path.Base(e.Avatar.Path), banner: editorAssetDir + "/" + path.Base(e.Banner.Path),
		price: e.Tutoring.PriceMinor, minutes: e.Tutoring.Minutes, available: e.Tutoring.Available,
		students: e.StudentsCount, reviewCount: e.ReviewsCount, stars: int64(math.Round(rating * float64(e.ReviewsCount))),
		assets: map[string]string{},
	}
	s.assets[s.avatar] = e.Avatar.Path
	if e.Banner.Path != "" {
		s.assets[s.banner] = e.Banner.Path
	}
	s.config = editorConfig{DisplayName: e.DisplayName, Timezone: e.Timezone}
	for i, sub := range e.Subjects {
		s.config.Subjects = append(s.config.Subjects, editorSubject{
			ID: sub.ID, Title: sub.Title, Description: sub.Description, Tags: sub.Tags,
			Tone: subjectTones[i%len(subjectTones)], Icon: sub.Icon, Featured: sub.Featured,
		})
	}
	for _, h := range e.TutoringHours {
		s.config.TutoringHours = append(s.config.TutoringHours, editorHours{Day: h.Day, Available: h.Start != nil && h.End != nil, Start: h.Start, End: h.End})
	}
	p := e.Promotion
	s.config.Promotions = []editorPromotion{{ID: "promo-1", Active: p.Status == "Active", Title: p.Title, DiscountPercent: p.DiscountPercent, Description: p.Description, ValidRange: p.ValidRange}}
	for _, r := range e.Reviews {
		at, err := time.Parse(time.RFC3339, r.At)
		if err != nil || r.Rating < 1 || r.Rating > 5 || strings.TrimSpace(r.Text) == "" {
			return storefrontEditorSeed{}, fmt.Errorf("the review by %s: %q, %d stars", r.Learner, r.At, r.Rating)
		}
		s.reviews = append(s.reviews, editorReview{learner: r.Learner, text: r.Text, stars: r.Rating, at: at})
	}
	return s, nil
}

// seedStorefrontEditor stores the design teacher's storefront. It runs after the class register, whose
// learners include the two the reviews name.
func (s *seeder) seedStorefrontEditor(pages pagesExport, appRoot, teacherEmail, passwordHash string) (storefrontEditorSeed, error) {
	var teacher struct {
		StorefrontEditor json.RawMessage `json:"storefrontEditor"`
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil || len(teacher.StorefrontEditor) == 0 {
		return storefrontEditorSeed{}, fmt.Errorf("the export has no storefront editor: %v", err)
	}
	e, err := storefrontEditorFromExport(teacher.StorefrontEditor)
	if err != nil {
		return e, err
	}
	err = pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(s.ctx, tx, appRoot, e.assets); err != nil {
			return err
		}
		return storeStorefrontEditor(s.ctx, tx, e, teacherEmail, passwordHash)
	})
	return e, err
}

func storeStorefrontEditor(ctx context.Context, tx pgx.Tx, e storefrontEditorSeed, teacherEmail, passwordHash string) error {
	var teacher int64
	if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, teacherEmail).Scan(&teacher); err != nil {
		return fmt.Errorf("the design teacher: %w", err)
	}
	config, err := json.Marshal(e.config)
	if err != nil {
		return err
	}
	var about []string
	if e.bio != "" {
		about = []string{e.bio}
	}
	if _, err := tx.Exec(ctx, `INSERT INTO teacher_storefronts (user_id, handle, title, banner_asset, avatar_asset, intro_video_url, about, editor_config, published)
		VALUES ($1, $2, $3, $4, $5, NULLIF($6, ''), $7, $8, true)
		ON CONFLICT (user_id) DO UPDATE SET handle = EXCLUDED.handle, title = EXCLUDED.title, banner_asset = EXCLUDED.banner_asset,
		  avatar_asset = EXCLUDED.avatar_asset, intro_video_url = EXCLUDED.intro_video_url, about = EXCLUDED.about,
		  editor_config = EXCLUDED.editor_config, published = true, updated_at = now()`,
		teacher, e.handle, e.title, nullIfEmpty(e.banner), e.avatar, e.videoURL, about, config); err != nil {
		return fmt.Errorf("the storefront: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE tutor_profiles SET price_minor = $2, currency = 'UGX', session_minutes = $3, available = $4 WHERE user_id = $1`,
		teacher, e.price, e.minutes, e.available); err != nil {
		return fmt.Errorf("the tutoring offer: %w", err)
	}
	if err := storeEditorReviews(ctx, tx, teacher, e, passwordHash); err != nil {
		return err
	}
	return bringStorefrontForward(ctx, tx, teacher, e)
}

// storeEditorReviews stores each review as a finished tutoring session with that learner, the review
// written when it ended. Running again replaces them.
func storeEditorReviews(ctx context.Context, tx pgx.Tx, teacher int64, e storefrontEditorSeed, passwordHash string) error {
	if _, err := tx.Exec(ctx, `DELETE FROM tutor_bookings WHERE tutor_id = $1 AND idempotency_key LIKE 'design-editor-review-%'`, teacher); err != nil {
		return fmt.Errorf("clear the reviewed sessions: %w", err)
	}
	var subject string
	if err := tx.QueryRow(ctx, `SELECT subject FROM tutor_profiles WHERE user_id = $1`, teacher).Scan(&subject); err != nil {
		return fmt.Errorf("the design teacher's tutoring offer: %w", err)
	}
	for i, r := range e.reviews {
		learner, err := registerLearnerID(ctx, tx, r.learner, passwordHash)
		if err != nil {
			return err
		}
		starts := r.at.Add(-time.Duration(e.minutes) * time.Minute)
		var booking int64
		if err := tx.QueryRow(ctx, `INSERT INTO tutor_bookings (learner_id, tutor_id, subject, starts_at, minutes, price_minor, currency, status, idempotency_key)
			VALUES ($1, $2, $3, $4, $5, $6, 'UGX', 'done', $7) RETURNING id`,
			learner, teacher, subject, starts, e.minutes, e.price, fmt.Sprintf("design-editor-review-%d", i)).Scan(&booking); err != nil {
			return fmt.Errorf("the session %s reviewed: %w", r.learner, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO tutor_reviews (booking_id, rating, comment, created_at) VALUES ($1, $2, $3, $4)`,
			booking, r.stars, r.text, r.at); err != nil {
			return fmt.Errorf("the review by %s: %w", r.learner, err)
		}
	}
	return nil
}

// storefrontTotals are the figures a sample storefront shows, by the measure brought forward for each.
type storefrontTotals map[string]int64

// bringStorefrontForward stores what the editor sample's figures count beyond the records: the learners, reviews
// and stars from before them.
func bringStorefrontForward(ctx context.Context, tx pgx.Tx, teacher int64, e storefrontEditorSeed) error {
	return bringTotalsForward(ctx, tx, teacher, storefrontTotals{"students": e.students, "reviews": e.reviewCount, "review_stars": e.stars})
}

// bringTotalsForward stores, for each measure, what the totals count beyond what the records count now.
func bringTotalsForward(ctx context.Context, tx pgx.Tx, teacher int64, totals storefrontTotals) error {
	measures := make([]string, 0, len(totals))
	for m := range totals {
		measures = append(measures, m)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM teacher_brought_forward WHERE teacher_id = $1 AND period = 'all' AND measure = ANY($2)`, teacher, measures); err != nil {
		return fmt.Errorf("clear the storefront's figures brought forward: %w", err)
	}
	// With those cleared, the storefront's figures are what the records count (and what other measures bring).
	counted, err := dbgen.New(tx).StorefrontFigures(ctx, teacher)
	if err != nil {
		return fmt.Errorf("count the storefront's figures: %w", err)
	}
	var stars int64
	if err := tx.QueryRow(ctx, `SELECT COALESCE(sum(r.rating), 0)::bigint FROM tutor_reviews r JOIN tutor_bookings b ON b.id = r.booking_id
		WHERE b.tutor_id = $1`, teacher).Scan(&stars); err != nil {
		return fmt.Errorf("count the storefront's stars: %w", err)
	}
	have := map[string]int64{"students": counted.Students, "reviews": counted.Reviews, "review_stars": stars, "exam_sitters": counted.Sitters,
		"exam_passes": counted.Passes, "countries": counted.Countries, "courses": counted.Courses, "shorts": counted.Shorts}
	for measure, total := range totals {
		amount := total - have[measure]
		if amount < 0 {
			return fmt.Errorf("the records count more %s (%d) than the sample shows", measure, -amount)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_brought_forward (teacher_id, measure, period, amount) VALUES ($1, $2, 'all', $3)`,
			teacher, measure, amount); err != nil {
			return fmt.Errorf("bring forward %s: %w", measure, err)
		}
	}
	return nil
}

// settleStorefrontFigures brings a storefront's figures forward again once every page has stored its learners,
// as later pages put more learners in the teacher's classes than there were when the storefront was stored.
func (s *seeder) settleStorefrontFigures(handle string, totals storefrontTotals) error {
	return pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		var teacher int64
		if err := tx.QueryRow(s.ctx, `SELECT user_id FROM teacher_storefronts WHERE handle = $1`, handle).Scan(&teacher); err != nil {
			return fmt.Errorf("the storefront's teacher: %w", err)
		}
		return bringTotalsForward(s.ctx, tx, teacher, totals)
	})
}
