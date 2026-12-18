package main

import (
	"context"
	"encoding/json"
	"fmt"
	"path"
	"time"

	"github.com/jackc/pgx/v5"
)

// Edwin's mockup of the public teacher page (18 Dec 2026, publicPages.teacherPage) adds to the design teacher's
// own storefront (storefront_editor.go): the topics under About, the hero and profile photos, two courses with
// their lessons, the group tutoring sessions behind its "Fractions clinic" and the live class it lists. The
// mockup's dates are moved on by as many days as have passed since its day, so its sessions are still to come
// when the database is seeded. Running it again changes nothing that is already stored.

const (
	teacherPageAssetDir = "teacher-page"
	// Seats in each group session; the mockup doesn't say.
	teacherPageGroupSeats = 6
	teacherPageClassLink  = "https://meet.maple.test/sarah-live-linear"
	teacherPageSubject    = "Mathematics"
)

type teacherPageExport struct {
	Handle  string   `json:"handle"`
	Today   string   `json:"today"`
	Banner  assetRef `json:"bannerPhoto"`
	Avatar  assetRef `json:"avatar"`
	Tags    []string `json:"tags"`
	Courses []struct {
		Title   string   `json:"title"`
		Photo   assetRef `json:"photo"`
		Lessons int      `json:"lessons"`
	} `json:"courses"`
	Upcoming []struct {
		Kind     string `json:"kind"`
		Title    string `json:"title"`
		StartsAt string `json:"startsAt"`
		Minutes  int    `json:"minutes"`
		PriceUGX int64  `json:"priceUGX"`
	} `json:"upcoming"`
	GroupTimes []string `json:"groupTimes"`
}

type teacherPageCourse struct {
	slug, title, photo string
	lessons            int
	popularity         int
}

type teacherPageSession struct {
	title   string
	at      time.Time
	minutes int
	price   int64
}

type teacherPageSeed struct {
	handle, banner, avatar string
	tags                   []string
	courses                []teacherPageCourse
	group, live            []teacherPageSession
	assets                 map[string]string
}

// teacherPageFromExport reads the mockup's sample, moving its dates on to now.
func teacherPageFromExport(raw json.RawMessage, now time.Time) (teacherPageSeed, error) {
	var e teacherPageExport
	if err := json.Unmarshal(raw, &e); err != nil {
		return teacherPageSeed{}, fmt.Errorf("read the teacher page mockup: %w", err)
	}
	day, err := time.ParseInLocation(time.DateOnly, e.Today, eat)
	if err != nil {
		return teacherPageSeed{}, fmt.Errorf("the teacher page mockup's day %q: %w", e.Today, err)
	}
	today := now.In(eat)
	shift := int(time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, eat).Sub(day).Hours() / 24)
	moved := func(at string) (time.Time, error) {
		t, err := time.Parse(time.RFC3339, at)
		if err != nil {
			return t, fmt.Errorf("the teacher page mockup's time %q: %w", at, err)
		}
		return t.AddDate(0, 0, shift), nil
	}
	asset := func(a assetRef) string { return teacherPageAssetDir + "/" + path.Base(a.Path) }
	s := teacherPageSeed{handle: e.Handle, tags: e.Tags, banner: asset(e.Banner), avatar: asset(e.Avatar), assets: map[string]string{}}
	s.assets[s.banner], s.assets[s.avatar] = e.Banner.Path, e.Avatar.Path
	for i, c := range e.Courses {
		course := teacherPageCourse{slug: e.Handle + "-" + slugify(c.Title), title: c.Title, photo: asset(c.Photo), lessons: c.Lessons, popularity: len(e.Courses) - i}
		s.assets[course.photo] = c.Photo.Path
		s.courses = append(s.courses, course)
	}
	for _, u := range e.Upcoming {
		at, err := moved(u.StartsAt)
		if err != nil {
			return teacherPageSeed{}, err
		}
		x := teacherPageSession{title: u.Title, at: at, minutes: u.Minutes, price: u.PriceUGX}
		switch u.Kind {
		case "live":
			s.live = append(s.live, x)
		case "group":
			// The group session runs at each of the mockup's group times.
			for _, g := range e.GroupTimes {
				if x.at, err = moved(g); err != nil {
					return teacherPageSeed{}, err
				}
				s.group = append(s.group, x)
			}
		default:
			return teacherPageSeed{}, fmt.Errorf("the session %q is neither a group session nor a live class", u.Title)
		}
	}
	return s, nil
}

// seedTeacherPage stores the mockup's additions for the design teacher. It runs after their storefront.
func (s *seeder) seedTeacherPage(pages pagesExport, appRoot string) (teacherPageSeed, error) {
	var public struct {
		TeacherPage json.RawMessage `json:"teacherPage"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil || len(public.TeacherPage) == 0 {
		return teacherPageSeed{}, fmt.Errorf("the sample pages have no teacher page mockup (publicPages.teacherPage): %v", err)
	}
	p, err := teacherPageFromExport(public.TeacherPage, time.Now())
	if err != nil {
		return p, err
	}
	err = pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(s.ctx, tx, appRoot, p.assets); err != nil {
			return err
		}
		return storeTeacherPage(s.ctx, tx, p)
	})
	return p, err
}

func storeTeacherPage(ctx context.Context, tx pgx.Tx, p teacherPageSeed) error {
	var teacher int64
	var name string
	if err := tx.QueryRow(ctx, `UPDATE teacher_storefronts s SET tags = $2, banner_asset = $3, avatar_asset = $4, updated_at = now()
		FROM accounts_user u WHERE s.handle = $1 AND u.id = s.user_id RETURNING s.user_id, u.full_name`,
		p.handle, p.tags, p.banner, p.avatar).Scan(&teacher, &name); err != nil {
		return fmt.Errorf("the storefront @%s: %w", p.handle, err)
	}
	for _, c := range p.courses {
		var item int64
		if err := tx.QueryRow(ctx, `INSERT INTO catalogue_items (slug, kind, title, subject, teacher_name, teacher_id, teacher_photo_asset, photo_asset, popularity, listing)
			VALUES ($1, 'course', $2, $3, $4, $5, $6, $7, $8, 'public')
			ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, teacher_id = EXCLUDED.teacher_id, photo_asset = EXCLUDED.photo_asset,
			  teacher_photo_asset = EXCLUDED.teacher_photo_asset, popularity = EXCLUDED.popularity
			RETURNING id`, c.slug, c.title, teacherPageSubject, name, teacher, p.avatar, c.photo, c.popularity).Scan(&item); err != nil {
			return fmt.Errorf("the course %s: %w", c.title, err)
		}
		outline, err := json.Marshal([]map[string]any{{"title": c.title, "lesson_count": c.lessons}})
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO catalogue_course_pages (item_id, outline) VALUES ($1, $2)
			ON CONFLICT (item_id) DO UPDATE SET outline = EXCLUDED.outline, updated_at = now()`, item, outline); err != nil {
			return fmt.Errorf("the course %s's lessons: %w", c.title, err)
		}
	}
	for _, g := range p.group {
		if _, err := tx.Exec(ctx, `INSERT INTO tutoring_sessions (tutor_id, title, kind, starts_at, minutes, seats, price_minor, open)
			SELECT $1, $2, 'group', $3, $4, $5, $6, true
			WHERE NOT EXISTS (SELECT 1 FROM tutoring_sessions WHERE tutor_id = $1 AND title = $2 AND starts_at = $3)`,
			teacher, g.title, g.at, g.minutes, teacherPageGroupSeats, g.price); err != nil {
			return fmt.Errorf("the group session %s: %w", g.title, err)
		}
	}
	for _, l := range p.live {
		if _, err := tx.Exec(ctx, `INSERT INTO open_classes (title, subject, host_id, starts_at, minutes, meeting_link)
			SELECT $1, $2, $3, $4, $5, $6
			WHERE NOT EXISTS (SELECT 1 FROM open_classes WHERE host_id = $3 AND title = $1 AND starts_at = $4)`,
			l.title, teacherPageSubject, teacher, l.at, l.minutes, teacherPageClassLink); err != nil {
			return fmt.Errorf("the live class %s: %w", l.title, err)
		}
	}
	return nil
}
