package main

// The School Network's cards as the design draws them (mock learner.schoolNetwork): each sample school's campus
// photo and crest, the reviews it brings from before Maple, its view total, and a campus placed the design's distance
// from the centre of the design learner's chosen district; and that learner's own matching choices and saved schools.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"path"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const earthRadiusKm = 6371.0

type latLng struct{ lat, lng float64 }

type sampleNetworkSchool struct {
	ID       string   `json:"id"`
	District string   `json:"district"`
	Km       float64  `json:"km"`
	Rating   float64  `json:"rating"`
	Reviews  int      `json:"reviews"`
	Levels   []string `json:"levels"`
	Stay     string   `json:"stay"`
	Mode     string   `json:"mode"`
	Programs []string `json:"programs"`
	Views    int      `json:"views"`
	Tags     []string `json:"tags"`
	Photo    assetRef `json:"photo"`
	Crest    assetRef `json:"crest"`
}

type sampleNetworkPrefs struct {
	District   *string  `json:"district"`
	Curriculum *string  `json:"curriculum"`
	Level      *string  `json:"level"`
	Stay       *string  `json:"stay"`
	Subjects   []string `json:"subjects"`
}

type sampleSchoolNetwork struct {
	Schools []sampleNetworkSchool `json:"schools"`
	Prefs   sampleNetworkPrefs    `json:"prefs"`
	Saved   []string              `json:"saved"`
}

// ratingPoints is the stars the school's reviews add up to, so their average is the design's rating.
func (s sampleNetworkSchool) ratingPoints() int {
	return int(math.Round(s.Rating * float64(s.Reviews)))
}

func (s sampleNetworkSchool) photoKey() string { return networkPhotos + path.Base(s.Photo.Path) }
func (s sampleNetworkSchool) crestKey() string { return networkPhotos + path.Base(s.Crest.Path) }

// placed reports whether the school has a campus the design gives a distance to.
func (s sampleNetworkSchool) placed() bool { return s.Mode != "Online" && s.Km > 0 }

func schoolCardsFromExport(raw json.RawMessage) (sampleSchoolNetwork, error) {
	var net sampleSchoolNetwork
	if err := json.Unmarshal(raw, &net); err != nil {
		return net, fmt.Errorf("the School Network sample: %w", err)
	}
	if len(net.Schools) == 0 {
		return net, errors.New("the School Network sample has no schools")
	}
	if net.Prefs.Subjects == nil {
		net.Prefs.Subjects = []string{}
	}
	// The network profile's school is listed too, but its record is the profile's own (profileschool.go).
	net.Schools = slices.DeleteFunc(net.Schools, func(s sampleNetworkSchool) bool { return s.ID == profileSchoolSlug })
	return net, nil
}

func radians(d float64) float64 { return d * math.Pi / 180 }
func degrees(r float64) float64 { return r * 180 / math.Pi }

// placeFrom is the point km from the centre, heading toward the given place.
func placeFrom(centre, toward latLng, km float64) latLng {
	φ1, λ1 := radians(centre.lat), radians(centre.lng)
	φ2, Δλ := radians(toward.lat), radians(toward.lng-centre.lng)
	θ := math.Atan2(math.Sin(Δλ)*math.Cos(φ2), math.Cos(φ1)*math.Sin(φ2)-math.Sin(φ1)*math.Cos(φ2)*math.Cos(Δλ))
	δ := km / earthRadiusKm
	φ := math.Asin(math.Sin(φ1)*math.Cos(δ) + math.Cos(φ1)*math.Sin(δ)*math.Cos(θ))
	λ := λ1 + math.Atan2(math.Sin(θ)*math.Sin(δ)*math.Cos(φ1), math.Cos(δ)-math.Sin(φ1)*math.Sin(φ))
	return latLng{degrees(φ), degrees(λ)}
}

func seedSchoolCards(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, learnerEmail string, now time.Time) (int, error) {
	var learner struct {
		SchoolNetwork json.RawMessage `json:"schoolNetwork"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.SchoolNetwork) == 0 {
		return 0, fmt.Errorf("the export has no School Network sample: %v", err)
	}
	net, err := schoolCardsFromExport(learner.SchoolNetwork)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var user int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, learnerEmail).Scan(&user); err != nil {
			return fmt.Errorf("the design learner %s: %w", learnerEmail, err)
		}
		if err := storeNetworkPrefs(ctx, tx, user, net); err != nil {
			return err
		}
		centre, err := districtCentre(ctx, tx, net.Prefs.District)
		if err != nil {
			return err
		}
		for _, s := range net.Schools {
			if err := storeSchoolCard(ctx, tx, s, centre, appRoot, now); err != nil {
				return fmt.Errorf("the school %s: %w", s.ID, err)
			}
		}
		return storeNetworkSaves(ctx, tx, user, net)
	})
	return len(net.Schools), err
}

// districtCentre is the middle of the district, or nil when Maple doesn't know it.
func districtCentre(ctx context.Context, tx pgx.Tx, district *string) (*latLng, error) {
	if district == nil {
		return nil, nil
	}
	var c latLng
	err := tx.QueryRow(ctx, `SELECT lat::float8, lng::float8 FROM network_district_centres WHERE district = $1`, *district).Scan(&c.lat, &c.lng)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("the centre of %s: %w", *district, err)
	}
	return &c, nil
}

func storeSchoolCard(ctx context.Context, tx pgx.Tx, s sampleNetworkSchool, centre *latLng, appRoot string, now time.Time) error {
	if err := storeSiteAssets(ctx, tx, appRoot, map[string]string{s.photoKey(): s.Photo.Path, s.crestKey(): s.Crest.Path}); err != nil {
		return err
	}
	var lat, lng *float64
	if centre != nil && s.placed() {
		// A school in the learner's own district lies north of its centre; any other toward its district's centre.
		toward, err := districtCentre(ctx, tx, &s.District)
		if err != nil {
			return err
		}
		if toward == nil || *toward == *centre {
			toward = &latLng{centre.lat + 1, centre.lng}
		}
		at := placeFrom(*centre, *toward, s.Km)
		lat, lng = &at.lat, &at.lng
	}
	var school int64
	err := tx.QueryRow(ctx, `UPDATE network_profiles SET levels = $2, stay = $3, mode = $4, programs = $5,
			gallery = ARRAY[$6::text], crest = $7, reviews_before = $8, rating_points_before = $9,
			map_lat = round($10::numeric, 5), map_lng = round($11::numeric, 5), tags = $12, updated_at = now()
		WHERE slug = $1 RETURNING school_id`,
		s.ID, s.Levels, s.Stay, s.Mode, s.Programs, s.photoKey(), s.crestKey(), s.Reviews, s.ratingPoints(), lat, lng, s.Tags).Scan(&school)
	if err != nil {
		return fmt.Errorf("the card: %w", err)
	}
	// The view total, as one day's count on the day before today.
	_, err = tx.Exec(ctx, `INSERT INTO network_profile_views (school_id, day, views) VALUES ($1, $2, $3)
		ON CONFLICT (school_id, day) DO UPDATE SET views = EXCLUDED.views`, school, now.AddDate(0, 0, -1).Format("2006-01-02"), s.Views)
	if err != nil {
		return fmt.Errorf("the views: %w", err)
	}
	return nil
}

func storeNetworkPrefs(ctx context.Context, tx pgx.Tx, user int64, net sampleSchoolNetwork) error {
	p := net.Prefs
	_, err := tx.Exec(ctx, `INSERT INTO network_prefs (user_id, district, curriculum, level, stay, subjects) VALUES ($1, $2, $3, $4, $5, $6)
		ON CONFLICT (user_id) DO UPDATE SET district = EXCLUDED.district, curriculum = EXCLUDED.curriculum, level = EXCLUDED.level,
		  stay = EXCLUDED.stay, subjects = EXCLUDED.subjects, updated_at = now()`,
		user, p.District, p.Curriculum, p.Level, p.Stay, p.Subjects)
	if err != nil {
		return fmt.Errorf("the learner's matching choices: %w", err)
	}
	return nil
}

// storeNetworkSaves leaves the learner's saves among the sample schools as the design has them.
func storeNetworkSaves(ctx context.Context, tx pgx.Tx, user int64, net sampleSchoolNetwork) error {
	slugs := make([]string, 0, len(net.Schools))
	for _, s := range net.Schools {
		slugs = append(slugs, s.ID)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM network_saves WHERE user_id = $1
		AND school_id IN (SELECT school_id FROM network_profiles WHERE slug = ANY($2) AND NOT slug = ANY($3))`, user, slugs, net.Saved); err != nil {
		return fmt.Errorf("the learner's saves: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO network_saves (user_id, school_id)
		SELECT $1, school_id FROM network_profiles WHERE slug = ANY($2) ON CONFLICT DO NOTHING`, user, net.Saved); err != nil {
		return fmt.Errorf("the learner's saves: %w", err)
	}
	return nil
}
