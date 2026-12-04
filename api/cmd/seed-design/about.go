package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// The design's About page (publicPages.aboutPage, /about), stored as site content "about"
// (internal/site/about.go) with its photo, globe and partner logos as site images. Each stat keeps
// only what Maple counts for it; the API counts the figure when asked.

const aboutPictureDir = "about/"

type exportedAboutStat struct {
	Metric string `json:"metric"`
	Label  string `json:"label"`
	Icon   string `json:"icon"`
}

type exportedPartner struct {
	Name     string    `json:"name"`
	Detail   string    `json:"detail"`
	Logo     *assetRef `json:"logo"`
	Wordmark bool      `json:"wordmark"`
}

type exportedImpact struct {
	Eyebrow string     `json:"eyebrow"`
	Title   string     `json:"title"`
	Body    string     `json:"body"`
	Map     *assetRef  `json:"map"`
	Link    *site.Link `json:"link"`
}

type exportedPartners struct {
	Title string            `json:"title"`
	Items []exportedPartner `json:"items"`
	Link  *site.Link        `json:"link"`
}

// exportedAbout is the sample page as the app draws it.
type exportedAbout struct {
	Eyebrow  string              `json:"eyebrow"`
	Headline site.Headline       `json:"headline"`
	Sub      string              `json:"sub"`
	Photo    *assetRef           `json:"photo"`
	Cta      *site.Link          `json:"cta"`
	Second   *site.Link          `json:"second"`
	Stats    []exportedAboutStat `json:"stats"`
	Mission  site.Words          `json:"mission"`
	Vision   site.Words          `json:"vision"`
	Values   site.Values         `json:"values"`
	Impact   exportedImpact      `json:"impact"`
	Why      site.Reasons        `json:"why"`
	Partners exportedPartners    `json:"partners"`
	Join     site.Join           `json:"join"`
}

// aboutFromExport reads the sample page, and each picture's site key with the app file it comes from.
func aboutFromExport(raw json.RawMessage) (site.StoredAbout, map[string]string, error) {
	var s exportedAbout
	if err := json.Unmarshal(raw, &s); err != nil {
		return site.StoredAbout{}, nil, fmt.Errorf("read the sample about page: %w", err)
	}
	if s.Headline.Lead == "" {
		return site.StoredAbout{}, nil, errors.New("the sample about page has no title")
	}
	assets := map[string]string{}
	picture := func(a *assetRef) *string {
		if a == nil || a.Path == "" {
			return nil
		}
		key := aboutPictureDir + strings.ToLower(path.Base(a.Path))
		assets[key] = a.Path
		return &key
	}
	out := site.StoredAbout{
		Eyebrow: s.Eyebrow, Headline: s.Headline, Sub: s.Sub, Photo: picture(s.Photo),
		Cta: s.Cta, Second: s.Second, Mission: s.Mission, Vision: s.Vision, Values: s.Values, Why: s.Why, Join: s.Join,
		Impact: site.StoredImpact{
			Eyebrow: s.Impact.Eyebrow, Title: s.Impact.Title, Body: s.Impact.Body,
			Map: picture(s.Impact.Map), Link: s.Impact.Link,
		},
		Partners: site.StoredPartners{Title: s.Partners.Title, Link: s.Partners.Link},
	}
	for _, st := range s.Stats {
		out.Stats = append(out.Stats, site.StoredStat{Metric: st.Metric, Label: st.Label, Icon: st.Icon})
	}
	for _, p := range s.Partners.Items {
		out.Partners.Items = append(out.Partners.Items, site.StoredPartner{Name: p.Name, Detail: p.Detail, Logo: picture(p.Logo), Wordmark: p.Wordmark})
	}
	return out, assets, nil
}

// seedAbout stores the sample's About page and its pictures; it returns how many partners it lists.
func seedAbout(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (int, error) {
	var public struct {
		AboutPage json.RawMessage `json:"aboutPage"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil || len(public.AboutPage) == 0 {
		return 0, fmt.Errorf("the export has no sample about page: %v", err)
	}
	a, assets, err := aboutFromExport(public.AboutPage)
	if err != nil {
		return 0, err
	}
	body, err := json.Marshal(a)
	if err != nil {
		return 0, fmt.Errorf("about content: %w", err)
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, assets); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('about', $1)
			ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, updated_at = now()`, body); err != nil {
			return fmt.Errorf("about content: %w", err)
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(a.Partners.Items), nil
}
