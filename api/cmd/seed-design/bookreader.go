package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"path"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The sample book reader (bookReader, /learn/library/[id]) is the library's "Our Environment", which
// seedLibrary publishes from the fake API: the item takes the sample's description and cover (a site
// image under library/), and the design learner gets the sample's place in it, the share of pages
// read and the page they are on, last opened before the library's books in progress (learnerlibrary.go), so the
// library's Continue Reading shows the three its sample does.
// The book's written pages, figures, notes, highlights, quizzes and read aloud have no record in Maple.

const (
	readerPictureDir   = "library/"
	readerOpenedAgo    = 34 * time.Hour
	readerFirstOpened  = 8 * 24 * time.Hour
	readerActiveSecond = 2400
)

type sampleBookReader struct {
	Book struct {
		Title string    `json:"title"`
		About string    `json:"about"`
		Pages int       `json:"pages"`
		Cover *assetRef `json:"cover"`
	} `json:"book"`
	Saved struct {
		LastPage int   `json:"lastPage"`
		Read     []int `json:"read"`
	} `json:"saved"`
}

type bookReaderSeed struct {
	title, about, cover string
	assets              map[string]string
	percent             float64
	lastPage            int
}

func bookReaderFromExport(raw json.RawMessage) (bookReaderSeed, error) {
	var s sampleBookReader
	if err := json.Unmarshal(raw, &s); err != nil {
		return bookReaderSeed{}, fmt.Errorf("read the sample book reader: %w", err)
	}
	if s.Book.Title == "" || s.Book.Pages <= 0 {
		return bookReaderSeed{}, errors.New("the sample book reader has no book with pages")
	}
	out := bookReaderSeed{title: s.Book.Title, about: s.Book.About, assets: map[string]string{}, lastPage: s.Saved.LastPage}
	if s.Book.Cover != nil && s.Book.Cover.Path != "" {
		out.cover = readerPictureDir + strings.ToLower(path.Base(s.Book.Cover.Path))
		out.assets[out.cover] = s.Book.Cover.Path
	}
	out.percent = math.Round(float64(len(s.Saved.Read))*10000/float64(s.Book.Pages)) / 100
	return out, nil
}

// seedBookReader gives the library's copy of the sample book its cover and description and the design
// learner's place in it; it returns the book's title.
func seedBookReader(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, learnerEmail string, now time.Time) (string, error) {
	raw := pages.Pages["bookReader"]
	if len(raw) == 0 {
		return "", errors.New("the export has no sample book reader")
	}
	b, err := bookReaderFromExport(raw)
	if err != nil {
		return "", err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, b.assets); err != nil {
			return err
		}
		var item string
		if err := tx.QueryRow(ctx, `UPDATE resources_contentitem SET description = $2, thumbnail = $3, updated_at = now()
			WHERE id = (SELECT id FROM resources_contentitem WHERE title = $1 AND archived_at IS NULL ORDER BY created_at LIMIT 1)
			RETURNING id::text`, b.title, b.about, b.cover).Scan(&item); err != nil {
			return fmt.Errorf("the library's %s (seedLibrary publishes it): %w", b.title, err)
		}
		var learner int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, learnerEmail).Scan(&learner); err != nil {
			return fmt.Errorf("the design learner %s: %w", learnerEmail, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO resources_contentengagement (id, view_count, active_time_seconds, completion_percentage, last_position,
			is_completed, first_accessed, last_accessed, content_item_id, student_id, status)
			VALUES (gen_random_uuid(), 1, $1, $2, $3, false, $4, $5, $6::uuid, $7, 'in_progress')
			ON CONFLICT (student_id, content_item_id) DO UPDATE SET completion_percentage = EXCLUDED.completion_percentage,
			  last_position = EXCLUDED.last_position, last_accessed = EXCLUDED.last_accessed, is_completed = false, completed_at = NULL, status = 'in_progress',
			  completion_basis = ''`,
			readerActiveSecond, b.percent, b.lastPage, now.Add(-readerFirstOpened), now.Add(-readerOpenedAgo), item, learner); err != nil {
			return fmt.Errorf("the learner's place in %s: %w", b.title, err)
		}
		return nil
	})
	if err != nil {
		return "", err
	}
	return b.title, nil
}
