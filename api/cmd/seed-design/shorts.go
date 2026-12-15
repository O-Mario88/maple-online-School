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
// (internal/site/shorts.go) with its pictures in site_assets. The sample's views, likes, comments and
// shares, and its trending list, are made up, so they are left behind.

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
}

type sampleShorts struct {
	Topics    []string      `json:"topics"`
	HeroPhoto *assetRef     `json:"heroPhoto"`
	Promises  []string      `json:"promises"`
	Clips     []sampleShort `json:"clips"`
}

// shortsFromExport reads the sample feed; it returns the content and the pictures it names, by site key.
func shortsFromExport(pages pagesExport) (site.StoredShorts, map[string]string, error) {
	var public struct {
		ShortsFeed *sampleShorts `json:"shortsFeed"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil || public.ShortsFeed == nil {
		return site.StoredShorts{}, nil, fmt.Errorf("the export has no sample shorts: %v", err)
	}
	feed := public.ShortsFeed
	if len(feed.Clips) == 0 {
		return site.StoredShorts{}, nil, errors.New("the sample shorts have no clips")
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
		Topics: feed.Topics, Promises: feed.Promises, HeroPhoto: picture(feed.HeroPhoto, "hero"),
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

// seedShorts stores the sample feed and its pictures; it returns how many clips it holds.
func seedShorts(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (int, error) {
	content, pictures, err := shortsFromExport(pages)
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
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(content.Clips), nil
}
