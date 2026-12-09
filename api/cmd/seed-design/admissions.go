package main

// Admissions & Leads' sample (school admin › Admissions), at Kampala Hill School: the eighteen inquiries the design
// shows, with each family's consent as given; the school's three campaigns and their photos; and the school's terms
// the design names. The term's figures the inquiries alone can't reproduce (the design's 320 inquiries, 2,048
// applications started and the rest, this term and last) are brought forward: Maple's records are counted first and
// only the remainder is stored, so the page adds up to the design's figures.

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

	"github.com/O-Mario88/maple-online-School/api/internal/admissions"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const admissionsPhotos = "admissions/"

type admissionsExport struct {
	Hub struct {
		Terms []string `json:"terms"`
		Kpis  []struct {
			Key    string `json:"key"`
			Now    int64  `json:"now"`
			Before int64  `json:"before"`
		} `json:"kpis"`
		ConversionBefore float64          `json:"conversionBefore"`
		StageTotals      map[string]int64 `json:"stageTotals"`
		Inquiries        []struct {
			Ref     string `json:"ref"`
			Name    string `json:"name"`
			Level   string `json:"level"`
			Program string `json:"program"`
			Date    string `json:"date"`
			Stage   string `json:"stage"`
			Consent *struct {
				Purpose  string   `json:"purpose"`
				Channels []string `json:"channels"`
				Status   string   `json:"status"`
				At       string   `json:"at"`
			} `json:"consent"`
			Contact struct {
				Phone string `json:"phone"`
				Email string `json:"email"`
			} `json:"contact"`
		} `json:"inquiries"`
		Campaigns []struct {
			Title        string   `json:"title"`
			Sub          string   `json:"sub"`
			Status       string   `json:"status"`
			Views        int      `json:"views"`
			Interested   int      `json:"interested"`
			Applications int      `json:"applications"`
			Photo        assetRef `json:"photo"`
		} `json:"campaigns"`
	} `json:"admissionsHub"`
	Growth struct {
		Funnel []struct {
			Key   string `json:"key"`
			Count int64  `json:"count"`
		} `json:"funnel"`
		UniqueVisitors int64       `json:"uniqueVisitors"`
		Kpis           []growthKpi `json:"kpis"`
	} `json:"schoolGrowth"`
}

// admissionsTermDates are the dates of the earlier terms the design names, which the school may not hold yet.
var admissionsTermDates = map[string][2]string{
	"Term 1 2026": {"2026-02-02", "2026-05-01"},
	"Term 2 2026": {"2026-05-25", "2026-08-21"},
}

// funnelMeasure is the measure each School Network funnel step is kept under.
var funnelMeasure = map[string]string{"impressions": "impressions", "visits": "visits", "admissions": "admissions_visits",
	"started": "started", "submitted": "submitted", "enrolled": "enrolled"}

// admissionsTargets are the figures the design shows for this term and the term before, by measure.
func admissionsTargets(x admissionsExport) (now, before map[string]int64, err error) {
	now, before = map[string]int64{}, map[string]int64{}
	for _, k := range x.Hub.Kpis {
		now[k.Key], before[k.Key] = k.Now, k.Before
	}
	for stage, n := range x.Hub.StageTotals {
		now["stage:"+stage] = n
	}
	for _, f := range x.Growth.Funnel {
		m, ok := funnelMeasure[f.Key]
		if !ok {
			return nil, nil, fmt.Errorf("unknown funnel step %q", f.Key)
		}
		if v, set := now[m]; set && v != f.Count {
			return nil, nil, fmt.Errorf("the funnel's %s (%d) differs from the page's (%d)", f.Key, f.Count, v)
		}
		now[m] = f.Count
	}
	now["unique_visitors"] = x.Growth.UniqueVisitors
	// School Growth compares profile views and recommendation impressions with the term before.
	for _, k := range x.Growth.Kpis {
		m, ok := map[string]string{"views": "visits", "impressions": "impressions"}[k.Key]
		if !ok {
			continue
		}
		if now[m] != k.Now {
			return nil, nil, fmt.Errorf("School Growth's %s (%d) differs from the funnel's (%d)", k.Key, k.Now, now[m])
		}
		before[m] = k.Before
	}
	if x.Hub.ConversionBefore <= 0 {
		return nil, nil, errors.New("the sample has no conversion for the term before")
	}
	// Last term's unique visitors are what make its enrolments the conversion the design shows.
	before["unique_visitors"] = int64(math.Round(float64(before["enrolled"]) * 100 / x.Hub.ConversionBefore))
	return now, before, nil
}

func seedAdmissions(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (int, error) {
	var x admissionsExport
	if err := json.Unmarshal(pages.Pages["schoolAdmin"], &x); err != nil {
		return 0, fmt.Errorf("admissions: %w", err)
	}
	if len(x.Hub.Terms) < 2 || len(x.Hub.Inquiries) == 0 {
		return 0, errors.New("the export has no admissions sample")
	}
	now, before, err := admissionsTargets(x)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var school int64
		if err := tx.QueryRow(ctx, `SELECT id FROM institutions_institution WHERE name = $1 ORDER BY id LIMIT 1`, rosterSchool).Scan(&school); err != nil {
			return fmt.Errorf("find %s: %w", rosterSchool, err)
		}
		cur, prev, err := admissionsTerms(ctx, tx, school, x.Hub.Terms)
		if err != nil {
			return err
		}
		photos, err := storeAdmissionsRecords(ctx, tx, school, x)
		if err != nil {
			return err
		}
		if err := storeSiteAssets(ctx, tx, appRoot, photos); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM school_brought_forward WHERE school_id = $1 AND page = $2`, school, admissions.Page); err != nil {
			return fmt.Errorf("clear the admissions figures: %w", err)
		}
		if err := bringAdmissionsForward(ctx, tx, school, cur, now); err != nil {
			return err
		}
		return bringAdmissionsForward(ctx, tx, school, prev, before)
	})
	if err != nil {
		return 0, err
	}
	return len(x.Hub.Inquiries), nil
}

// admissionsTerms finds the school's term the design opens on and the one before it, adding the earlier term if the
// school doesn't hold it yet. The design writes "Term 3, 2026"; the school's terms are named "Term 3 2026".
func admissionsTerms(ctx context.Context, tx pgx.Tx, school int64, names []string) (dbgen.AdmissionsTermsRow, dbgen.AdmissionsTermsRow, error) {
	for _, name := range names[1:] {
		dbName := strings.ReplaceAll(name, ", ", " ")
		dates, ok := admissionsTermDates[dbName]
		if !ok {
			return dbgen.AdmissionsTermsRow{}, dbgen.AdmissionsTermsRow{}, fmt.Errorf("no dates for %s", name)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO scheduling_academicterm (institution_id, name, start_date, end_date, is_active)
			SELECT $1::bigint, $2::text, $3::date, $4::date, false
			WHERE NOT EXISTS (SELECT 1 FROM scheduling_academicterm WHERE institution_id = $1::bigint AND name = $2::text)`,
			school, dbName, dates[0], dates[1]); err != nil {
			return dbgen.AdmissionsTermsRow{}, dbgen.AdmissionsTermsRow{}, fmt.Errorf("add %s: %w", dbName, err)
		}
	}
	terms, err := dbgen.New(tx).AdmissionsTerms(ctx, school)
	if err != nil {
		return dbgen.AdmissionsTermsRow{}, dbgen.AdmissionsTermsRow{}, fmt.Errorf("the school's terms: %w", err)
	}
	find := func(name string) (dbgen.AdmissionsTermsRow, int, error) {
		for i, t := range terms {
			if t.Name == strings.ReplaceAll(name, ", ", " ") {
				return t, i, nil
			}
		}
		return dbgen.AdmissionsTermsRow{}, 0, fmt.Errorf("%s holds no %s", rosterSchool, name)
	}
	cur, at, err := find(names[0])
	if err != nil {
		return cur, cur, err
	}
	if !cur.IsActive {
		return cur, cur, fmt.Errorf("%s is not %s's active term", names[0], rosterSchool)
	}
	prev, pat, err := find(names[1])
	if err != nil {
		return cur, prev, err
	}
	if pat != at+1 {
		return cur, prev, fmt.Errorf("%s is not the term before %s", names[1], names[0])
	}
	return cur, prev, nil
}

// storeAdmissionsRecords replaces the school's inquiries and campaigns with the design's, and returns the campaign
// photos to store. The design lists the newest inquiry first, so each is made a minute before the one above it.
func storeAdmissionsRecords(ctx context.Context, tx pgx.Tx, school int64, x admissionsExport) (map[string]string, error) {
	if _, err := tx.Exec(ctx, `DELETE FROM school_inquiries WHERE school_id = $1`, school); err != nil {
		return nil, fmt.Errorf("clear the inquiries: %w", err)
	}
	for i, q := range x.Hub.Inquiries {
		day, err := time.Parse("2006-01-02", q.Date)
		if err != nil {
			return nil, fmt.Errorf("inquiry %s: %w", q.Ref, err)
		}
		made := day.Add(12*time.Hour - time.Duration(i)*time.Minute)
		var purpose, status, at any
		channels := []string{}
		if c := q.Consent; c != nil {
			purpose, status, at, channels = c.Purpose, c.Status, c.At, c.Channels
		}
		var moved any
		if q.Stage != admissions.Pipeline[0] && q.Stage != admissions.Pipeline[1] {
			moved = made.Add(14 * 24 * time.Hour)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO school_inquiries (school_id, ref, name, level, program, stage, phone, email,
				consent_purpose, consent_channels, consent_status, consent_at, created_at, moved_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
			school, q.Ref, q.Name, q.Level, q.Program, q.Stage, q.Contact.Phone, q.Contact.Email, purpose, channels, status, at, made, moved); err != nil {
			return nil, fmt.Errorf("inquiry %s: %w", q.Ref, err)
		}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM school_campaigns WHERE school_id = $1`, school); err != nil {
		return nil, fmt.Errorf("clear the campaigns: %w", err)
	}
	photos := map[string]string{}
	for i, c := range x.Hub.Campaigns {
		var key any
		if c.Photo.Path != "" {
			k := admissionsPhotos + path.Base(c.Photo.Path)
			photos[k], key = c.Photo.Path, k
		}
		if _, err := tx.Exec(ctx, `INSERT INTO school_campaigns (school_id, title, sub, status, photo_key, views, interested, applications, position)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`, school, c.Title, c.Sub, c.Status, key, c.Views, c.Interested, c.Applications, i); err != nil {
			return nil, fmt.Errorf("campaign %q: %w", c.Title, err)
		}
	}
	return photos, nil
}

// bringAdmissionsForward stores, for each figure, what the design shows beyond what Maple's records count.
func bringAdmissionsForward(ctx context.Context, tx pgx.Tx, school int64, t dbgen.AdmissionsTermsRow, target map[string]int64) error {
	held, _, err := admissions.Records(ctx, dbgen.New(tx), school, t)
	if err != nil {
		return fmt.Errorf("count %s: %w", t.Name, err)
	}
	for measure, want := range target {
		rest := want - held[measure]
		if rest < 0 {
			return fmt.Errorf("%s's records already count %d %s, more than the design's %d", t.Name, held[measure], measure, want)
		}
		if rest == 0 {
			continue
		}
		if _, err := tx.Exec(ctx, `INSERT INTO school_brought_forward (school_id, page, measure, term_id, amount) VALUES ($1, $2, $3, $4, $5)`,
			school, admissions.Page, measure, t.ID, rest); err != nil {
			return fmt.Errorf("bring forward %s for %s: %w", measure, t.Name, err)
		}
	}
	return nil
}
