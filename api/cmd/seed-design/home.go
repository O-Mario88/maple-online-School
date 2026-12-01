package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// The design's homepage (publicPages.landing in the sample pages), stored as the real site content
// (site_content "home", site_assets) and real open classes, so the app draws the homepage from the API
// exactly as designed. Its figures are counted by the API, so the design's numbers aren't stored: the
// four figure cards keep their words and become the four counted metrics, in order.

// homeMetrics are the counted figures the design's four cards become, in the design's order.
var homeMetrics = []string{"learners", "teachers", "schools", "countries"}

// homeClassMinutes is how long a sample homepage class runs.
const homeClassMinutes = 60

// assetRef is an image in the sample pages: the codec writes {"$asset": "src/mock/images/x.png"}.
type assetRef struct {
	Path string `json:"$asset"`
}

type landing struct {
	Eyebrow   string   `json:"eyebrow"`
	HeroPhoto assetRef `json:"heroPhoto"`
	HeroFrame struct {
		W      float64 `json:"w"`
		H      float64 `json:"h"`
		Left   float64 `json:"left"`
		PhoneX float64 `json:"phoneX"`
		PhoneW float64 `json:"phoneW"`
	} `json:"heroFrame"`
	Headline  site.Headline `json:"headline"`
	Sub       string        `json:"sub"`
	Curricula []struct {
		Code   string   `json:"code"`
		Region string   `json:"region"`
		Badge  assetRef `json:"badge"`
	} `json:"curricula"`
	Trust       []site.Point `json:"trust"`
	Stats       []site.Point `json:"stats"`
	StickyNote  assetRef     `json:"stickyNote"`
	LiveClasses []struct {
		Photo    assetRef `json:"photo"`
		Face     assetRef `json:"face"`
		Subject  string   `json:"subject"`
		Board    string   `json:"board"`
		Level    string   `json:"level"`
		Teacher  string   `json:"teacher"`
		Status   string   `json:"status"`
		StartsIn string   `json:"startsIn"`
	} `json:"liveClasses"`
	SampleLesson struct {
		Title       string          `json:"title"`
		Photo       *assetRef       `json:"photo"`
		Questions   []site.Question `json:"questions"`
		Trophy      assetRef        `json:"trophy"`
		Results     []string        `json:"results"`
		FirstPicked bool            `json:"firstPicked"`
		Copy        site.Copy       `json:"copy"`
	} `json:"sampleLesson"`
}

// homeClass is one homepage live class card as an open class.
type homeClass struct {
	title, board, level, host, photo, face string
	startsAt                               time.Time
}

// homeSeed is what the sample homepage becomes: the content, every image it draws (by site key and
// app path), and its live classes.
type homeSeed struct {
	content site.StoredHome
	assets  map[string]string // site key → image path in the app
	classes []homeClass
}

// siteKey is the site image key for a sample image: "src/mock/images/home-hero-wide.png" → "home/home-hero-wide.png".
func siteKey(p string) string { return "home/" + strings.ToLower(path.Base(p)) }

// classStart is when a sample class starts: under way for "live" cards, otherwise "14 min" from now.
func classStart(status, in string, now time.Time) (time.Time, error) {
	if status == "live" {
		return now.Add(-10 * time.Minute), nil
	}
	minutes, err := strconv.Atoi(strings.TrimSpace(strings.TrimSuffix(in, "min")))
	if err != nil {
		return time.Time{}, fmt.Errorf("a class starting in %q: %w", in, err)
	}
	return now.Add(time.Duration(minutes) * time.Minute), nil
}

func homeFromLanding(raw json.RawMessage, now time.Time) (homeSeed, error) {
	var l landing
	if err := json.Unmarshal(raw, &l); err != nil {
		return homeSeed{}, fmt.Errorf("read the sample homepage: %w", err)
	}
	if len(l.Stats) > len(homeMetrics) {
		return homeSeed{}, fmt.Errorf("the sample homepage has %d figures; only %d can be counted", len(l.Stats), len(homeMetrics))
	}
	h := homeSeed{assets: map[string]string{}}
	image := func(a assetRef) string {
		key := siteKey(a.Path)
		h.assets[key] = a.Path
		return key
	}
	c := site.StoredHome{
		Eyebrow: l.Eyebrow, Headline: l.Headline, Sub: l.Sub,
		Hero: site.StoredHero{Asset: image(l.HeroPhoto), Frame: site.Frame{
			W: l.HeroFrame.W, H: l.HeroFrame.H, Left: l.HeroFrame.Left, PhoneX: l.HeroFrame.PhoneX, PhoneW: l.HeroFrame.PhoneW,
		}},
		StickyNote: image(l.StickyNote),
		Trust:      l.Trust,
	}
	for _, cur := range l.Curricula {
		c.Curricula = append(c.Curricula, site.StoredCurriculum{Code: cur.Code, Region: cur.Region, Badge: image(cur.Badge)})
	}
	for i, s := range l.Stats {
		c.Stats = append(c.Stats, site.StoredStat{Metric: homeMetrics[i], Label: s.Label, Icon: s.Icon, Color: s.Color})
	}
	lesson := l.SampleLesson
	c.Lesson = site.StoredLesson{
		Title: lesson.Title, Questions: lesson.Questions, Trophy: image(lesson.Trophy), Results: lesson.Results,
		FirstPicked: lesson.FirstPicked, Copy: lesson.Copy,
	}
	if lesson.Photo != nil {
		poster := image(*lesson.Photo)
		c.Lesson.Poster = &poster
	}
	h.content = c
	for _, lc := range l.LiveClasses {
		at, err := classStart(lc.Status, lc.StartsIn, now)
		if err != nil {
			return homeSeed{}, err
		}
		h.classes = append(h.classes, homeClass{
			title: lc.Subject, board: lc.Board, level: lc.Level, host: lc.Teacher,
			photo: image(lc.Photo), face: image(lc.Face), startsAt: at,
		})
	}
	return h, nil
}

// seedHome stores the sample homepage as the site's homepage, its images and its live classes.
func seedHome(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string, now time.Time) (int, error) {
	var public struct {
		Landing json.RawMessage `json:"landing"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil || len(public.Landing) == 0 {
		return 0, fmt.Errorf("the sample pages have no homepage (publicPages.landing): %v", err)
	}
	h, err := homeFromLanding(public.Landing, now)
	if err != nil {
		return 0, err
	}
	body, err := json.Marshal(h.content)
	if err != nil {
		return 0, fmt.Errorf("homepage content: %w", err)
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for key, p := range h.assets {
			if !site.ValidAssetKey(key) {
				return fmt.Errorf("image %s makes an invalid site key %q", p, key)
			}
			file, err := assetFile(appRoot, p)
			if err != nil {
				return err
			}
			data, err := os.ReadFile(file)
			if err != nil {
				return fmt.Errorf("image %s: %w", p, err)
			}
			if _, err := tx.Exec(ctx, `INSERT INTO site_assets (key, content_type, bytes) VALUES ($1, $2, $3)
				ON CONFLICT (key) DO UPDATE SET content_type = EXCLUDED.content_type, bytes = EXCLUDED.bytes, updated_at = now()`,
				key, assetContentType(p), data); err != nil {
				return fmt.Errorf("image %s: %w", p, err)
			}
		}
		if _, err := tx.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('home', $1)
			ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, updated_at = now()`, body); err != nil {
			return fmt.Errorf("homepage content: %w", err)
		}
		for _, c := range h.classes {
			if _, err := tx.Exec(ctx, `INSERT INTO open_classes (title, subject, kind, host_label, starts_at, minutes, meeting_link, board, level, photo_asset, host_photo_asset)
				VALUES ($1, $2, 'class', $3, $4, $5, $6, $7, $8, $9, $10)`,
				c.title, c.board, c.host, c.startsAt, homeClassMinutes, hubRoom, c.board, c.level, c.photo, c.face); err != nil {
				return fmt.Errorf("homepage class %s: %w", c.title, err)
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(h.classes), nil
}
