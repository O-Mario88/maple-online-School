package main

// School Growth's sample (school admin › School Growth) at Kampala Hill School: the school's School Network profile
// from the design's School Profile sample (verified, not published, so it changes no learner's listings), and the
// term's figures Maple's records can't reproduce, brought forward under page "growth": recommendation clicks, likes,
// saves and comments this term and last, why families were shown the school, the views of each profile section and
// the six-month trend. Records are counted first and only the remainder is stored, so the page adds up to the
// design's figures. Profile views, impressions and the funnel are the Admissions sample's own (admissions.go).

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/admissions"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	networkPhotos = "network/"
	growthSlug    = "kampala-hill"
)

type growthKpi struct {
	Key    string `json:"key"`
	Now    int64  `json:"now"`
	Before int64  `json:"before"`
}

type growthExport struct {
	Growth struct {
		Terms   []string    `json:"terms"`
		Kpis    []growthKpi `json:"kpis"`
		Reasons []struct {
			Label string `json:"label"`
			Icon  string `json:"icon"`
			Count int64  `json:"count"`
		} `json:"reasons"`
		Sections []struct {
			Label string `json:"label"`
			Views int64  `json:"views"`
		} `json:"sections"`
		Trend struct {
			Views        []int64 `json:"views"`
			Applications []int64 `json:"applications"`
		} `json:"trend"`
	} `json:"schoolGrowth"`
	Profile profileSample `json:"schoolProfile"`
}

type profileSample struct {
	Basic struct {
		Established  string `json:"established"`
		Description  string `json:"description"`
		District     string `json:"district"`
		Town         string `json:"town"`
		Type         string `json:"type"`
		Ownership    string `json:"ownership"`
		Registration string `json:"registration"`
		Country      string `json:"country"`
		Address      string `json:"address"`
	} `json:"basic"`
	Academics struct {
		Curricula []string `json:"curricula"`
		Levels    []string `json:"levels"`
		Programs  []string `json:"programs"`
	} `json:"academics"`
	Performance struct {
		Exam     string `json:"exam"`
		Year     string `json:"year"`
		PassRate string `json:"passRate"`
		Source   string `json:"source"`
	} `json:"performance"`
	Admissions struct {
		Opens        string   `json:"opens"`
		Deadline     string   `json:"deadline"`
		FeeMin       string   `json:"feeMin"`
		FeeMax       string   `json:"feeMax"`
		Requirements []string `json:"requirements"`
	} `json:"admissions"`
	Facilities []string   `json:"facilities"`
	Gallery    []assetRef `json:"gallery"`
	Exams      struct {
		Centre   bool     `json:"centre"`
		Boards   []string `json:"boards"`
		Exams    []string `json:"exams"`
		External bool     `json:"external"`
		Number   string   `json:"centreNumber"`
	} `json:"exams"`
	Contact struct {
		Phone   string `json:"phone"`
		Email   string `json:"email"`
		Website string `json:"website"`
	} `json:"contact"`
	Preview struct {
		Crest assetRef `json:"crest"`
	} `json:"preview"`
}

// profileDetails is what School Profile shows beyond what School Growth needed: the school's type, ownership,
// registration, country and address, its public contact details, its crest and its exam centre.
type profileDetails struct {
	schoolType, ownership, registration, country, address string
	phone, email, website                                 string
	crestKey, crestPath                                   string
	centre, external                                      bool
	centreNumber                                          string
	boards, exams                                         []string
}

func listingDetails(p profileSample) (profileDetails, error) {
	b, c, x := p.Basic, p.Contact, p.Exams
	d := profileDetails{schoolType: b.Type, ownership: b.Ownership, registration: b.Registration, country: b.Country,
		address: b.Address, phone: c.Phone, email: c.Email, website: c.Website, centre: x.Centre, external: x.External,
		centreNumber: x.Number, boards: x.Boards, exams: x.Exams}
	if p.Preview.Crest.Path != "" {
		d.crestPath = p.Preview.Crest.Path
		d.crestKey = networkPhotos + path.Base(d.crestPath)
	}
	if x.Centre && (x.Number == "" || len(x.Boards) == 0 || len(x.Exams) == 0) {
		return d, errors.New("the profile sample's exam centre has no number, boards or exams")
	}
	return d, nil
}

// growthOwnKpis are the School Growth measures brought forward under page "growth"; views and impressions are kept
// with the admissions figures.
var growthOwnKpis = []string{"clicks", "likes", "saves", "comments"}

// growthTargets are the design's School Growth figures this term and last, by measure, with the trend's months.
func growthTargets(x growthExport, months []time.Time) (now, before map[string]int64, err error) {
	g := x.Growth
	if len(g.Trend.Views) != len(months) || len(g.Trend.Applications) != len(months) {
		return nil, nil, fmt.Errorf("the growth trend has %d months, the page charts %d", len(g.Trend.Views), len(months))
	}
	now, before = map[string]int64{}, map[string]int64{}
	byKey := map[string]growthKpi{}
	for _, k := range g.Kpis {
		byKey[k.Key] = k
	}
	for _, k := range growthOwnKpis {
		kpi, ok := byKey[k]
		if !ok {
			return nil, nil, fmt.Errorf("the growth sample has no %s", k)
		}
		now[k], before[k] = kpi.Now, kpi.Before
	}
	for _, r := range g.Reasons {
		now["reason:"+r.Icon+":"+r.Label] = r.Count
	}
	for _, s := range g.Sections {
		if s.Label != "Overview" && s.Label != "Admissions" {
			now["section:"+s.Label] = s.Views
		}
	}
	for i, m := range months {
		k := m.Format("2006-01")
		now["trend:views:"+k], now["trend:applications:"+k] = g.Trend.Views[i], g.Trend.Applications[i]
	}
	return now, before, nil
}

func seedGrowth(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string, today time.Time) (int, error) {
	var x growthExport
	if err := json.Unmarshal(pages.Pages["schoolAdmin"], &x); err != nil {
		return 0, fmt.Errorf("growth: %w", err)
	}
	if len(x.Growth.Terms) < 2 || len(x.Growth.Kpis) == 0 {
		return 0, errors.New("the export has no School Growth sample")
	}
	stored := 0
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var school int64
		if err := tx.QueryRow(ctx, `SELECT id FROM institutions_institution WHERE name = $1 ORDER BY id LIMIT 1`, rosterSchool).Scan(&school); err != nil {
			return fmt.Errorf("find %s: %w", rosterSchool, err)
		}
		cur, prev, err := admissionsTerms(ctx, tx, school, x.Growth.Terms)
		if err != nil {
			return err
		}
		if err := storeGrowthProfile(ctx, tx, school, x.Profile, appRoot); err != nil {
			return err
		}
		months := admissions.TrendMonths(cur, today)
		now, before, err := growthTargets(x, months)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM school_brought_forward WHERE school_id = $1 AND page = $2`, school, admissions.GrowthPage); err != nil {
			return fmt.Errorf("clear the growth figures: %w", err)
		}
		n, err := bringGrowthForward(ctx, tx, school, cur, months, now)
		if err != nil {
			return err
		}
		m, err := bringGrowthForward(ctx, tx, school, prev, nil, before)
		stored = n + m
		return err
	})
	return stored, err
}

// storeGrowthProfile gives the school the School Profile sample as its School Network profile, with its gallery.
func storeGrowthProfile(ctx context.Context, tx pgx.Tx, school int64, p profileSample, appRoot string) error {
	photos, keys := map[string]string{}, make([]string, 0, len(p.Gallery))
	for _, g := range p.Gallery {
		k := networkPhotos + path.Base(g.Path)
		photos[k] = g.Path
		keys = append(keys, k)
	}
	d, err := listingDetails(p)
	if err != nil {
		return err
	}
	if d.crestKey != "" {
		photos[d.crestKey] = d.crestPath
	}
	if err := storeSiteAssets(ctx, tx, appRoot, photos); err != nil {
		return err
	}
	opens, err := sampleDate(p.Admissions.Opens)
	if err != nil {
		return err
	}
	deadline, err := sampleDate(p.Admissions.Deadline)
	if err != nil {
		return err
	}
	pass, err1 := strconv.Atoi(p.Performance.PassRate)
	year, err2 := strconv.Atoi(p.Performance.Year)
	est, err3 := strconv.Atoi(p.Basic.Established)
	feeMin, err4 := figure(p.Admissions.FeeMin)
	feeMax, err5 := figure(p.Admissions.FeeMax)
	if err := errors.Join(err1, err2, err3, err4, err5); err != nil {
		return fmt.Errorf("the profile sample: %w", err)
	}
	_, err = tx.Exec(ctx, `INSERT INTO network_profiles (school_id, slug, town, district, curricula, levels, stay, mode, programs,
			facilities, blurb, pass_rate, pass_board, pass_exam, pass_year, pass_source, established, admissions_opens,
			admissions_deadline, fee_min_ugx, fee_max_ugx, requirements, gallery, verified_at)
		VALUES ($1, $2, $3, $4, $5, $6, 'Day & Boarding', 'Physical', $7, $8, $9, $10, 'UNEB', $11, $12, $13, $14, $15, $16, $17,
			$18, $19, $20, now())
		ON CONFLICT (school_id) DO UPDATE SET slug = EXCLUDED.slug, town = EXCLUDED.town, district = EXCLUDED.district,
			curricula = EXCLUDED.curricula, levels = EXCLUDED.levels, stay = EXCLUDED.stay, mode = EXCLUDED.mode,
			programs = EXCLUDED.programs, facilities = EXCLUDED.facilities, blurb = EXCLUDED.blurb, pass_rate = EXCLUDED.pass_rate,
			pass_board = EXCLUDED.pass_board, pass_exam = EXCLUDED.pass_exam, pass_year = EXCLUDED.pass_year,
			pass_source = EXCLUDED.pass_source, established = EXCLUDED.established, admissions_opens = EXCLUDED.admissions_opens,
			admissions_deadline = EXCLUDED.admissions_deadline, fee_min_ugx = EXCLUDED.fee_min_ugx, fee_max_ugx = EXCLUDED.fee_max_ugx,
			requirements = EXCLUDED.requirements, gallery = EXCLUDED.gallery,
			verified_at = COALESCE(network_profiles.verified_at, EXCLUDED.verified_at), updated_at = now()`,
		school, growthSlug, p.Basic.Town, p.Basic.District, p.Academics.Curricula, p.Academics.Levels, p.Academics.Programs,
		p.Facilities, p.Basic.Description, pass, p.Performance.Exam, year, p.Performance.Source, est, opens, deadline,
		feeMin, feeMax, p.Admissions.Requirements, keys)
	if err != nil {
		return fmt.Errorf("the school's network profile: %w", err)
	}
	return storeProfileDetails(ctx, tx, school, d)
}

// storeProfileDetails puts School Profile's own details on the listing, unpublished as the sample has it, with the
// School Network policies accepted and its exam centre. A draft left by earlier testing is dropped so the
// page shows the sample again.
func storeProfileDetails(ctx context.Context, tx pgx.Tx, school int64, d profileDetails) error {
	_, err := tx.Exec(ctx, `UPDATE network_profiles SET school_type = $2, ownership = $3, registration = NULLIF($4, ''),
			country = $5, address = $6, contact_phone = $7, contact_email = $8, website = $9, crest = NULLIF($10, ''),
			map_lat = NULL, map_lng = NULL, published_at = NULL, policy_accepted_at = COALESCE(policy_accepted_at, now())
		WHERE school_id = $1`, school, d.schoolType, d.ownership, d.registration, d.country, d.address, d.phone, d.email,
		d.website, d.crestKey)
	if err != nil {
		return fmt.Errorf("the profile's details: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM network_profile_drafts WHERE school_id = $1`, school); err != nil {
		return fmt.Errorf("clear the profile's draft: %w", err)
	}
	if !d.centre {
		if _, err := tx.Exec(ctx, `DELETE FROM network_exam_centres WHERE school_id = $1`, school); err != nil {
			return fmt.Errorf("clear the exam centre: %w", err)
		}
		return nil
	}
	return storeCentreNumber(ctx, tx, school, sampleCentre{number: d.centreNumber, address: d.address, boards: d.boards, exams: d.exams, external: d.external})
}

type sampleCentre struct {
	number, address string
	boards, exams   []string
	external        bool
}

// storeCentreNumber makes the school an exam centre as giving its number at onboarding does: its candidates sit at the
// school itself.
func storeCentreNumber(ctx context.Context, tx pgx.Tx, school int64, c sampleCentre) error {
	if _, err := tx.Exec(ctx, `INSERT INTO network_exam_centres (school_id, boards, exams, external, centre_number)
		VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (school_id) DO UPDATE SET boards = EXCLUDED.boards, exams = EXCLUDED.exams, external = EXCLUDED.external,
			centre_number = EXCLUDED.centre_number`, school, c.boards, c.exams, c.external, c.number); err != nil {
		return fmt.Errorf("the exam centre: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO exam_sitting_centres (school_id, code, name, kind, address)
		SELECT id, $2, name, 'main', $3 FROM institutions_institution WHERE id = $1
		ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, address = EXCLUDED.address`, school, c.number, c.address); err != nil {
		return fmt.Errorf("the exam centre's venue: %w", err)
	}
	return nil
}

// sampleDate reads the design's "20 Dec 2026".
func sampleDate(s string) (time.Time, error) {
	d, err := time.Parse("2 Jan 2006", strings.TrimSpace(s))
	if err != nil {
		return time.Time{}, fmt.Errorf("the profile sample's date %q: %w", s, err)
	}
	return d, nil
}

// bringGrowthForward stores, for each figure, what the design shows beyond what Maple's records count.
func bringGrowthForward(ctx context.Context, tx pgx.Tx, school int64, t dbgen.AdmissionsTermsRow, months []time.Time,
	target map[string]int64) (int, error) {
	q := dbgen.New(tx)
	held, err := admissions.GrowthRecords(ctx, q, school, t)
	if err != nil {
		return 0, fmt.Errorf("count %s: %w", t.Name, err)
	}
	if months != nil {
		trend, err := admissions.GrowthMonthRecords(ctx, q, school, months)
		if err != nil {
			return 0, err
		}
		for k, v := range trend {
			held[k] = v
		}
	}
	stored := 0
	for measure, want := range target {
		rest := want - held[measure]
		if rest < 0 {
			return 0, fmt.Errorf("%s's records already count %d %s, more than the design's %d", t.Name, held[measure], measure, want)
		}
		if rest == 0 {
			continue
		}
		if _, err := tx.Exec(ctx, `INSERT INTO school_brought_forward (school_id, page, measure, term_id, amount) VALUES ($1, $2, $3, $4, $5)`,
			school, admissions.GrowthPage, measure, t.ID, rest); err != nil {
			return 0, fmt.Errorf("bring forward %s: %w", measure, err)
		}
		stored++
	}
	return stored, nil
}
