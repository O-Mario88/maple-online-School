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

// The design's live class page (publicPages.liveSession), stored as a bootcamp with its page: what the
// design writes about it, its one session (moved to the next same weekday at the same time, so the
// countdown runs), its seats, and the other live classes it lists as bootcamps of their own. Seats booked
// are the enrolments of the design's learners and, past them, seats brought forward from before Maple kept records.
// Its teacher is the storefront's (the sample names the same teacher), with their counted figures.

const week = 7 * 24 * time.Hour

type liveExport struct {
	Slug       string   `json:"slug"`
	Photo      assetRef `json:"photo"`
	Badge      string   `json:"badge"`
	Breadcrumb []string `json:"breadcrumb"`
	Title      struct {
		Lead   string `json:"lead"`
		Accent string `json:"accent"`
	} `json:"title"`
	Sub      string `json:"sub"`
	StartUTC int64  `json:"startUTC"`
	Minutes  int    `json:"minutes"`
	Level    struct {
		Title  string `json:"title"`
		Detail string `json:"detail"`
	} `json:"level"`
	Booked      int             `json:"booked"`
	Capacity    int             `json:"capacity"`
	PriceUGX    int64           `json:"priceUGX"`
	WasUGX      int64           `json:"wasUGX"`
	Access      string          `json:"access"`
	Perks       json.RawMessage `json:"perks"`
	Features    []livePoint     `json:"features"`
	About       string          `json:"about"`
	AboutPoints []string        `json:"aboutPoints"`
	ForWho      string          `json:"forWho"`
	Syllabus    []livePoint     `json:"syllabus"`
	Teacher     struct {
		Name string `json:"name"`
	} `json:"teacher"`
	More []struct {
		Title    string   `json:"title"`
		When     string   `json:"when"`
		PriceUGX int64    `json:"priceUGX"`
		Seats    int      `json:"seats"`
		Photo    assetRef `json:"photo"`
	} `json:"more"`
}

type livePoint struct {
	Title   string `json:"title"`
	Detail  string `json:"detail"`
	Icon    string `json:"icon"`
	Fg      string `json:"fg"`
	Minutes *int   `json:"minutes,omitempty"`
}

type liveMore struct {
	title, subject, slug, photo string
	price                       int64
	capacity                    int
	start                       time.Time
}

// sampleIntroSeconds is how long the design's introduction player runs.
const sampleIntroSeconds = 120

type liveSeed struct {
	slug, title, accent, subject, host, badge, sub, photo string
	levelTitle, levelDetail, access, about, forWho        string
	aboutPoints                                           []string
	price, was                                            int64
	capacity, booked, minutes                             int
	// intro is the introduction video the hero's play button opens, introSeconds its length.
	intro                     string
	introSeconds              int
	certificate               bool
	start                     time.Time
	perks, features, syllabus json.RawMessage
	more                      []liveMore
	assets                    map[string]string
}

// toneOf names the design colour a feature or syllabus line is drawn in; the app maps tones to its tokens.
func toneOf(fg string) string {
	switch strings.ToUpper(fg) {
	case "#0F7A38":
		return "green"
	case "#DC3545":
		return "red"
	case "#F97316":
		return "orange"
	default:
		return "blue"
	}
}

func toned(points []livePoint) (json.RawMessage, error) {
	out := make([]map[string]any, 0, len(points))
	for _, p := range points {
		x := map[string]any{"title": p.Title, "detail": p.Detail, "icon": p.Icon, "tone": toneOf(p.Fg)}
		if p.Minutes != nil {
			x["minutes"] = *p.Minutes
		}
		out = append(out, x)
	}
	return json.Marshal(out)
}

// weeksUntilAfter is how many whole weeks move start past now (0 when it is still to come).
func weeksUntilAfter(start, now time.Time) int {
	if start.After(now) {
		return 0
	}
	return int(now.Sub(start)/week) + 1
}

// moreStart reads a listed class's "Sat, Nov 14 • 10:00 AM" in the main class's year, moved by the same weeks.
func moreStart(when string, main time.Time, weeks int) (time.Time, error) {
	t, err := time.ParseInLocation("Mon, Jan 2 • 3:04 PM", strings.TrimSpace(when), kampala)
	if err != nil {
		return time.Time{}, fmt.Errorf("read %q: %w", when, err)
	}
	t = time.Date(main.Year(), t.Month(), t.Day(), t.Hour(), t.Minute(), 0, 0, kampala)
	if t.Before(main.AddDate(0, -6, 0)) {
		t = t.AddDate(1, 0, 0)
	}
	return t.AddDate(0, 0, 7*weeks), nil
}

func liveAsset(a assetRef, assets map[string]string) string {
	if a.Path == "" {
		return ""
	}
	key := "live/" + strings.ToLower(path.Base(a.Path))
	assets[key] = a.Path
	return key
}

func liveFromExport(raw json.RawMessage, now time.Time) (liveSeed, error) {
	var e liveExport
	if err := json.Unmarshal(raw, &e); err != nil {
		return liveSeed{}, fmt.Errorf("read the sample live class: %w", err)
	}
	if e.Slug == "" || e.Title.Lead == "" || e.StartUTC == 0 || e.Teacher.Name == "" {
		return liveSeed{}, errors.New("the sample live class has no slug, title, start or teacher")
	}
	sampleStart := time.UnixMilli(e.StartUTC).In(kampala)
	weeks := weeksUntilAfter(sampleStart, now)
	l := liveSeed{
		slug: e.Slug, title: strings.TrimSpace(e.Title.Lead + " " + e.Title.Accent), accent: e.Title.Accent, host: e.Teacher.Name,
		badge: e.Badge, sub: e.Sub, levelTitle: e.Level.Title, levelDetail: e.Level.Detail, access: e.Access, about: e.About,
		forWho: e.ForWho, aboutPoints: e.AboutPoints, price: e.PriceUGX, was: e.WasUGX, capacity: e.Capacity, booked: e.Booked,
		minutes: e.Minutes, start: sampleStart.AddDate(0, 0, 7*weeks), perks: e.Perks, assets: map[string]string{},
		intro: sampleRecordings + "live/" + e.Slug + "-intro.mp4", introSeconds: sampleIntroSeconds,
	}
	l.subject = campSubject(l.title)
	if len(e.Breadcrumb) > 0 {
		l.subject = e.Breadcrumb[len(e.Breadcrumb)-1]
	}
	l.certificate = strings.Contains(strings.ToLower(string(e.Perks)), "certificate")
	if len(l.perks) == 0 {
		l.perks = json.RawMessage(`[]`)
	}
	l.photo = liveAsset(e.Photo, l.assets)
	var err error
	if l.features, err = toned(e.Features); err != nil {
		return liveSeed{}, fmt.Errorf("live class features: %w", err)
	}
	if l.syllabus, err = toned(e.Syllabus); err != nil {
		return liveSeed{}, fmt.Errorf("live class syllabus: %w", err)
	}
	for _, m := range e.More {
		start, err := moreStart(m.When, sampleStart, weeks)
		if err != nil {
			return liveSeed{}, fmt.Errorf("the live class %q: %w", m.Title, err)
		}
		l.more = append(l.more, liveMore{title: m.Title, subject: campSubject(m.Title), slug: slugOf(m.Title), photo: liveAsset(m.Photo, l.assets),
			price: m.PriceUGX, capacity: m.Seats, start: start})
	}
	return l, nil
}

// seedLive stores the sample live class and the others it lists as bootcamps with pages; it returns the slug.
func seedLive(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string, now time.Time) (string, error) {
	var public struct {
		Live json.RawMessage `json:"liveSession"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil || len(public.Live) == 0 {
		return "", fmt.Errorf("the sample pages have no live class (publicPages.liveSession): %v", err)
	}
	l, err := liveFromExport(public.Live, now)
	if err != nil {
		return "", err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, l.assets); err != nil {
			return err
		}
		host, err := upsertPerson(ctx, tx, l.host, "teacher")
		if err != nil {
			return err
		}
		camp, err := liveBootcamp(ctx, tx, host, l.slug, l.title, l.subject, l.certificate, l.price, l.start, l.minutes)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO bootcamp_pages (bootcamp_id, badge, title_accent, sub, photo_asset, level_title, level_detail,
				was_minor, capacity, access, perks, features, about, about_points, for_who, syllabus, intro_url, intro_seconds)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
			camp, l.badge, l.accent, l.sub, nullIfEmpty(l.photo), l.levelTitle, l.levelDetail, positive(l.was), positive(int64(l.capacity)),
			l.access, string(l.perks), string(l.features), l.about, l.aboutPoints, l.forWho, string(l.syllabus), l.intro, l.introSeconds); err != nil {
			return fmt.Errorf("live class page: %w", err)
		}
		// The design's learners take seats, as many as the sample shows booked.
		if _, err := tx.Exec(ctx, `INSERT INTO bootcamp_enrolments (bootcamp_id, learner_id)
			SELECT $1, id FROM accounts_user WHERE role = 'student' AND is_active ORDER BY id LIMIT $2`, camp, l.booked); err != nil {
			return fmt.Errorf("live class seats: %w", err)
		}
		// Seats the design shows beyond its learners were taken before Maple kept enrolment records: brought forward.
		if _, err := tx.Exec(ctx, `UPDATE bootcamp_pages SET booked_before = GREATEST($2 - (SELECT count(*) FROM bootcamp_enrolments WHERE bootcamp_id = $1), 0)
			WHERE bootcamp_id = $1`, camp, l.booked); err != nil {
			return fmt.Errorf("live class seats brought forward: %w", err)
		}
		for _, m := range l.more {
			id, err := liveBootcamp(ctx, tx, host, m.slug, m.title, m.subject, false, m.price, m.start, l.minutes)
			if err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `INSERT INTO bootcamp_pages (bootcamp_id, photo_asset, capacity) VALUES ($1, $2, $3)`,
				id, nullIfEmpty(m.photo), positive(int64(m.capacity))); err != nil {
				return fmt.Errorf("live class %s: %w", m.title, err)
			}
		}
		return nil
	})
	if err != nil {
		return "", err
	}
	return l.slug, nil
}

// liveBootcamp makes a published bootcamp of one session.
func liveBootcamp(ctx context.Context, tx pgx.Tx, host int64, slug, title, subject string, certificate bool, price int64, start time.Time, minutes int) (int64, error) {
	var id int64
	if err := tx.QueryRow(ctx, `INSERT INTO bootcamps (slug, title, subject, host_id, certificate, price_minor, currency)
		VALUES ($1, $2, $3, $4, $5, $6, 'UGX') RETURNING id`, slug, title, subject, host, certificate, price).Scan(&id); err != nil {
		return 0, fmt.Errorf("bootcamp %s: %w", title, err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO bootcamp_sessions (bootcamp_id, position, title, short, starts_at, minutes, meeting_link)
		VALUES ($1, 1, $2, $3, $4, $5, $6)`, id, title, campShort(title), start, minutes, hubRoom); err != nil {
		return 0, fmt.Errorf("bootcamp %s session: %w", title, err)
	}
	return id, nil
}

// positive is v, or NULL when it is not above zero.
func positive(v int64) *int64 {
	if v <= 0 {
		return nil
	}
	return &v
}
