package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// The design's Maple Shorts feed (publicPages.shortsFeed, /shorts), stored as site content "shorts"
// (internal/site/shorts.go) with its pictures in site_assets. Each clip's views, likes and comments are what it
// gathered before Maple kept its own records, so they are brought forward (maple_brought_forward, page "shorts";
// internal/site/shorts_engagement.go adds the records to them). Nothing counts shares, and the trending list is
// made up, so both are left behind.

type sampleShort struct {
	ID           string            `json:"id"`
	Photo        *assetRef         `json:"photo"`
	Title        string            `json:"title"`
	Topic        string            `json:"topic"`
	Board        string            `json:"board"`
	Level        string            `json:"level"`
	Subject      string            `json:"subject"`
	Type         string            `json:"type"`
	Language     string            `json:"language"`
	Teacher      string            `json:"teacher"`
	TeacherTitle string            `json:"teacherTitle"`
	Meta         string            `json:"meta"`
	Caption      site.ShortCaption `json:"caption"`
	Tint         string            `json:"tint"`
	Emoji        string            `json:"emoji"`
	Desc         string            `json:"desc"`
	Tags         []string          `json:"tags"`
	Views        int64             `json:"views"`
	Likes        int64             `json:"likes"`
	Comments     int64             `json:"comments"`
}

type sampleShorts struct {
	CourseSlug string        `json:"courseSlug"`
	Topics     []string      `json:"topics"`
	HeroPhoto  *assetRef     `json:"heroPhoto"`
	Promises   []string      `json:"promises"`
	Clips      []sampleShort `json:"clips"`
}

// shortsFromExport reads the sample feed; it returns the content and the pictures it names, by site key.
func shortsFromExport(pages pagesExport) (site.StoredShorts, map[string]string, error) {
	feed, err := sampleFeed(pages)
	if err != nil {
		return site.StoredShorts{}, nil, err
	}
	pictures := map[string]string{}
	picture := func(ref *assetRef, name string) *string {
		if ref == nil || ref.Path == "" {
			return nil
		}
		key := "shorts/" + name + path.Ext(ref.Path)
		pictures[key] = ref.Path
		return &key
	}
	out := site.StoredShorts{
		CourseSlug: feed.CourseSlug, Topics: feed.Topics, Promises: feed.Promises, HeroPhoto: picture(feed.HeroPhoto, "hero"),
		Clips: make([]site.StoredShort, 0, len(feed.Clips)),
	}
	for _, c := range feed.Clips {
		if c.ID == "" || c.Title == "" {
			return site.StoredShorts{}, nil, fmt.Errorf("a sample short has no id or title: %q", c.Title)
		}
		out.Clips = append(out.Clips, site.StoredShort{
			ID: c.ID, Title: c.Title, Topic: c.Topic, Board: c.Board, Level: c.Level, Subject: c.Subject, Type: c.Type,
			Language: c.Language, Teacher: c.Teacher, TeacherTitle: c.TeacherTitle, Meta: c.Meta, Caption: c.Caption,
			Tint: c.Tint, Emoji: c.Emoji, Description: c.Desc, Tags: c.Tags, Photo: picture(c.Photo, c.ID),
		})
	}
	return out, pictures, nil
}

// sampleFeed is the design's Shorts feed, which must have clips.
func sampleFeed(pages pagesExport) (*sampleShorts, error) {
	var public struct {
		ShortsFeed *sampleShorts `json:"shortsFeed"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil || public.ShortsFeed == nil {
		return nil, fmt.Errorf("the export has no sample shorts: %v", err)
	}
	if len(public.ShortsFeed.Clips) == 0 {
		return nil, errors.New("the sample shorts have no clips")
	}
	return public.ShortsFeed, nil
}

// shortCountsFromExport is each clip's views, likes and comments, by brought-forward measure ("views:s1").
func shortCountsFromExport(pages pagesExport) (map[string]int64, error) {
	feed, err := sampleFeed(pages)
	if err != nil {
		return nil, err
	}
	out := map[string]int64{}
	for _, c := range feed.Clips {
		out["views:"+c.ID] = c.Views
		out["likes:"+c.ID] = c.Likes
		out["comments:"+c.ID] = c.Comments
	}
	return out, nil
}

// seedShorts stores the sample feed, its pictures and its counts brought forward; it returns how many clips it
// holds. Seeding again replaces the counts brought forward and leaves Maple's own records alone.
func seedShorts(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (int, error) {
	content, pictures, err := shortsFromExport(pages)
	if err != nil {
		return 0, err
	}
	forward, err := shortCountsFromExport(pages)
	if err != nil {
		return 0, err
	}
	body, err := json.Marshal(content)
	if err != nil {
		return 0, fmt.Errorf("shorts content: %w", err)
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, pictures); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('shorts', $1)
			ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, updated_at = now()`, body); err != nil {
			return fmt.Errorf("shorts content: %w", err)
		}
		// Upserted, so seeding again replaces each figure in place.
		for measure, amount := range forward {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('shorts', $1, 'all', $2)
				ON CONFLICT (page, measure, period) DO UPDATE SET amount = EXCLUDED.amount`, measure, amount); err != nil {
				return fmt.Errorf("shorts counts %s: %w", measure, err)
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(content.Clips), nil
}
