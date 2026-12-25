package main

// What the public site shows Maple had before its records began (D-14): the homepage's and about page's figures and
// Explore's totals. The API counts each from the records and adds the figure brought forward
// (maple_brought_forward, page "site" and "catalogue"), so the seed stores the design's figure less what the records
// already hold, once every page's people and catalogue items are stored. Run again, it stores the same.

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// siteFigures are the figures the design shows: by site metric, and by Explore kind.
type siteFigures struct {
	site  map[string]int64
	kinds map[string]int64
}

// designFigure is the number a figure in the design stands for: 1M+, 10K+, 500+, 1,000,000+ or 12.
func designFigure(s string) (int64, error) {
	t := strings.TrimSuffix(strings.ReplaceAll(s, ",", ""), "+")
	scale := int64(1)
	switch {
	case strings.HasSuffix(t, "M"):
		scale, t = 1_000_000, strings.TrimSuffix(t, "M")
	case strings.HasSuffix(t, "K"):
		scale, t = 1_000, strings.TrimSuffix(t, "K")
	}
	n, err := strconv.ParseInt(t, 10, 64)
	if err != nil || n < 0 {
		return 0, fmt.Errorf("%q is not a figure", s)
	}
	return n * scale, nil
}

type exportedSiteFigures struct {
	Landing struct {
		Stats []struct {
			Value string `json:"value"`
		} `json:"stats"`
	} `json:"landing"`
	AboutPage struct {
		Stats []struct {
			Metric string `json:"metric"`
			Value  string `json:"value"`
		} `json:"stats"`
	} `json:"aboutPage"`
	CatalogueFacets struct {
		Total int64 `json:"total"`
		Kinds []struct {
			Value string `json:"value"`
			Count int64  `json:"count"`
		} `json:"kinds"`
	} `json:"catalogueFacets"`
}

// siteFiguresFromExport reads the figures from the sample public pages. A metric both the homepage and the about page
// show must be the same number on both, and Explore's total must be the sum of its kinds.
func siteFiguresFromExport(raw json.RawMessage) (siteFigures, error) {
	var public exportedSiteFigures
	if err := json.Unmarshal(raw, &public); err != nil {
		return siteFigures{}, fmt.Errorf("read the public pages' figures: %w", err)
	}
	f := siteFigures{site: map[string]int64{}, kinds: map[string]int64{}}
	set := func(metric, value, page string) error {
		n, err := designFigure(value)
		if err != nil {
			return fmt.Errorf("the %s's %s: %w", page, metric, err)
		}
		if was, ok := f.site[metric]; ok && was != n {
			return fmt.Errorf("the homepage shows %d %s and the about page %d: align the samples", was, metric, n)
		}
		f.site[metric] = n
		return nil
	}
	if len(public.Landing.Stats) > len(homeMetrics) {
		return siteFigures{}, fmt.Errorf("the homepage has %d figures; only %d can be counted", len(public.Landing.Stats), len(homeMetrics))
	}
	for i, s := range public.Landing.Stats {
		if err := set(homeMetrics[i], s.Value, "homepage"); err != nil {
			return siteFigures{}, err
		}
	}
	for _, s := range public.AboutPage.Stats {
		if err := set(s.Metric, s.Value, "about page"); err != nil {
			return siteFigures{}, err
		}
	}
	var sum int64
	for _, k := range public.CatalogueFacets.Kinds {
		f.kinds[k.Value] = k.Count
		sum += k.Count
	}
	if sum != public.CatalogueFacets.Total {
		return siteFigures{}, fmt.Errorf("explore's kinds add up to %d, not its total %d: align the sample", sum, public.CatalogueFacets.Total)
	}
	return f, nil
}

// bringSiteForward stores, for each figure, the design's number less what the records count.
func bringSiteForward(ctx context.Context, pool *pgxpool.Pool, f siteFigures) error {
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page IN ('site', 'catalogue')`); err != nil {
			return fmt.Errorf("start the site's figures again: %w", err)
		}
		q := dbgen.New(tx)
		counted, err := q.SiteFigures(ctx)
		if err != nil {
			return fmt.Errorf("count the site's figures: %w", err)
		}
		now := map[string]int64{"learners": counted.Learners, "teachers": counted.Teachers, "schools": counted.Schools,
			"countries": counted.Countries, "resources": counted.Resources}
		for metric, want := range f.site {
			if err := storeForward(ctx, tx, "site", metric, want-now[metric]); err != nil {
				return err
			}
		}
		items, err := q.CatalogueItems(ctx, pgtype.Int8{})
		if err != nil {
			return fmt.Errorf("count the catalogue: %w", err)
		}
		listed := map[string]int64{}
		for _, i := range items {
			listed[i.Kind]++
		}
		for kind, want := range f.kinds {
			if err := storeForward(ctx, tx, "catalogue", "kind:"+kind, want-listed[kind]); err != nil {
				return err
			}
		}
		return nil
	})
}

// storeForward keeps a figure brought forward; when the records already hold the design's number, nothing is.
func storeForward(ctx context.Context, tx pgx.Tx, page, measure string, amount int64) error {
	if amount <= 0 {
		return nil
	}
	if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, $2, 'all', $3)`,
		page, measure, amount); err != nil {
		return fmt.Errorf("bring %s %s forward: %w", page, measure, err)
	}
	return nil
}
