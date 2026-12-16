package network

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

const (
	earthKm = 6371.0
	// maxPrefSubjects caps the subjects a learner picks for matching.
	maxPrefSubjects = 12
)

// Card is what a school's card shows beyond its profile, for the user looking.
type Card struct {
	// Photo is the first campus photo; Crest the school's crest. Null until the school adds them.
	Photo *string `json:"photo"`
	Crest *string `json:"crest"`
	// Rating is the reviews' average to one place, null with no reviews.
	Rating  *float64 `json:"rating"`
	Reviews int32    `json:"reviews"`
	// Km is how far the school is from the centre of the user's chosen district, null when either isn't known.
	Km *int32 `json:"km"`
	// Tags are the chips the school chose for its card; empty when it hasn't.
	Tags []string `json:"tags"`
	// Featured is true while Maple is featuring the school.
	Featured bool `json:"featured"`
	// Kind is the school's type, such as "Secondary School"; null when it hasn't said.
	Kind *string `json:"kind"`
	// Teachers is how many teachers the school published, 0 when it hasn't.
	Teachers int32 `json:"teachers"`
	// Photos are all its gallery photos, the campus first.
	Photos []string `json:"photos"`
}

// Prefs is what a learner chose to share for matching. Only they read it.
type Prefs struct {
	District   *string  `json:"district"`
	Curriculum *string  `json:"curriculum"`
	Level      *string  `json:"level"`
	Stay       *string  `json:"stay"`
	Subjects   []string `json:"subjects"`
}

// Plan is a school plan on sale, at its current version.
type Plan struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	PriceTermUGX int64  `json:"price_term_ugx"`
	Popular      bool   `json:"popular"`
}

type point struct{ lat, lng float64 }

// distanceKm is the great-circle distance between two points, in whole kilometres.
func distanceKm(a, b point) int32 {
	rad := func(d float64) float64 { return d * math.Pi / 180 }
	dLat, dLng := rad(b.lat-a.lat), rad(b.lng-a.lng)
	h := math.Sin(dLat/2)*math.Sin(dLat/2) + math.Cos(rad(a.lat))*math.Cos(rad(b.lat))*math.Sin(dLng/2)*math.Sin(dLng/2)
	return int32(math.Round(2 * earthKm * math.Asin(math.Sqrt(h))))
}

// rating is points over reviews to one place, or nil with no reviews.
func rating(points, reviews int32) *float64 {
	if reviews == 0 {
		return nil
	}
	r := math.Round(float64(points)/float64(reviews)*10) / 10
	return &r
}

func assetLink(key *string) *string {
	if key == nil || *key == "" {
		return nil
	}
	u := site.AssetURL(*key)
	return &u
}

// assetLinks are the keys' links, in order; never nil, so an empty list reads as [].
func assetLinks(keys []string) []string {
	out := make([]string, 0, len(keys))
	for _, k := range keys {
		out = append(out, site.AssetURL(k))
	}
	return out
}

// withCards fills in each profile's card for the user.
func (s *PostgresStore) withCards(ctx context.Context, user int64, profiles []Profile) error {
	if len(profiles) == 0 {
		return nil
	}
	centre, err := s.centre(ctx, user)
	if err != nil {
		return err
	}
	ids := make([]int64, 0, len(profiles))
	for _, p := range profiles {
		ids = append(ids, p.ID)
	}
	rows, err := s.pool.Query(ctx, `SELECT school_id, gallery[1], crest, reviews_before, rating_points_before, map_lat::float8, map_lng::float8, tags,
		COALESCE(featured_until > now(), false), NULLIF(school_type, ''), teachers, gallery
		FROM network_profiles WHERE school_id = ANY($1)`, ids)
	if err != nil {
		return fmt.Errorf("load cards: %w", err)
	}
	cards := map[int64]Card{}
	var (
		id              int64
		photo, crest    *string
		reviews, points int32
		lat, lng        *float64
		tags, gallery   []string
		featured        bool
		kind            *string
		teachers        int32
	)
	_, err = pgx.ForEachRow(rows, []any{&id, &photo, &crest, &reviews, &points, &lat, &lng, &tags, &featured, &kind, &teachers, &gallery}, func() error {
		c := Card{Photo: assetLink(photo), Crest: assetLink(crest), Rating: rating(points, reviews), Reviews: reviews, Tags: tags, Featured: featured,
			Kind: kind, Teachers: teachers, Photos: assetLinks(gallery)}
		if centre != nil && lat != nil && lng != nil {
			km := distanceKm(*centre, point{*lat, *lng})
			c.Km = &km
		}
		cards[id] = c
		return nil
	})
	if err != nil {
		return fmt.Errorf("read cards: %w", err)
	}
	for i := range profiles {
		profiles[i].Card = cards[profiles[i].ID]
	}
	return nil
}

// centre is the middle of the user's chosen district, or nil when they haven't chosen one Maple knows.
func (s *PostgresStore) centre(ctx context.Context, user int64) (*point, error) {
	var c point
	err := s.pool.QueryRow(ctx, `SELECT c.lat::float8, c.lng::float8 FROM network_prefs p
		JOIN network_district_centres c ON c.district = p.district WHERE p.user_id = $1`, user).Scan(&c.lat, &c.lng)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("load chosen area: %w", err)
	}
	return &c, nil
}

// Prefs returns the user's matching choices; nothing is chosen until they save some.
func (s *PostgresStore) Prefs(ctx context.Context, user int64) (Prefs, error) {
	p := Prefs{Subjects: []string{}}
	err := s.pool.QueryRow(ctx, `SELECT district, curriculum, level, stay, subjects FROM network_prefs WHERE user_id = $1`, user).
		Scan(&p.District, &p.Curriculum, &p.Level, &p.Stay, &p.Subjects)
	if errors.Is(err, pgx.ErrNoRows) {
		return Prefs{Subjects: []string{}}, nil
	}
	if err != nil {
		return Prefs{}, fmt.Errorf("load matching choices: %w", err)
	}
	return p, nil
}

// SetPrefs replaces the user's matching choices.
func (s *PostgresStore) SetPrefs(ctx context.Context, user int64, p Prefs) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO network_prefs (user_id, district, curriculum, level, stay, subjects)
		VALUES ($1, $2, $3, $4, $5, $6)
		ON CONFLICT (user_id) DO UPDATE SET district = EXCLUDED.district, curriculum = EXCLUDED.curriculum, level = EXCLUDED.level,
		  stay = EXCLUDED.stay, subjects = EXCLUDED.subjects, updated_at = now()`,
		user, p.District, p.Curriculum, p.Level, p.Stay, p.Subjects)
	if err != nil {
		return fmt.Errorf("save matching choices: %w", err)
	}
	return nil
}

// Plans are the school plans on sale, each at its latest version in effect, in Maple's order.
func (s *PostgresStore) Plans(ctx context.Context) ([]Plan, error) {
	rows, err := s.pool.Query(ctx, `SELECT DISTINCT ON (p.position, p.id) p.id, p.name, v.price_term_minor, p.popular
		FROM access_plans p JOIN school_plan_versions v ON v.plan_id = p.id
		WHERE p.payer = 'school' AND p.per_school AND p.active AND v.effective <= current_date
		ORDER BY p.position, p.id, v.version DESC`)
	if err != nil {
		return nil, fmt.Errorf("list plans: %w", err)
	}
	plans, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Plan, error) {
		var p Plan
		err := row.Scan(&p.ID, &p.Name, &p.PriceTermUGX, &p.Popular)
		return p, err
	})
	if err != nil {
		return nil, fmt.Errorf("read plans: %w", err)
	}
	return plans, nil
}

// choice trims an optional field: blank is not chosen. ok is false when it is too long.
func choice(v *string) (out *string, ok bool) {
	if v == nil {
		return nil, true
	}
	t := strings.TrimSpace(*v)
	if t == "" {
		return nil, true
	}
	return &t, utf8.RuneCountInString(t) <= maxFilter
}

// clean checks and tidies a learner's matching choices, or says what is wrong.
func (p Prefs) clean() (Prefs, string) {
	var out Prefs
	var ok [4]bool
	out.District, ok[0] = choice(p.District)
	out.Curriculum, ok[1] = choice(p.Curriculum)
	out.Level, ok[2] = choice(p.Level)
	out.Stay, ok[3] = choice(p.Stay)
	if slices.Contains(ok[:], false) {
		return Prefs{}, "Each choice can be up to 120 characters."
	}
	if out.Stay != nil && !slices.Contains(stays, *out.Stay) {
		return Prefs{}, "Stay must be Day, Boarding or Day & Boarding."
	}
	if len(p.Subjects) > maxPrefSubjects {
		return Prefs{}, "Choose up to 12 subjects."
	}
	out.Subjects = []string{}
	for _, s := range p.Subjects {
		t := strings.TrimSpace(s)
		if t == "" || utf8.RuneCountInString(t) > maxFilter {
			return Prefs{}, "Each subject needs a name of up to 120 characters."
		}
		if !slices.Contains(out.Subjects, t) {
			out.Subjects = append(out.Subjects, t)
		}
	}
	return out, ""
}

func (h *Handler) prefs(w http.ResponseWriter, r *http.Request) {
	p, err := h.store.Prefs(r.Context(), identity.UserFrom(r.Context()).ID)
	if err != nil {
		serverError(w, "load matching choices", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, p)
}

func (h *Handler) setPrefs(w http.ResponseWriter, r *http.Request) {
	var req Prefs
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	p, problem := req.clean()
	if problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
		return
	}
	if err := h.store.SetPrefs(r.Context(), identity.UserFrom(r.Context()).ID, p); err != nil {
		serverError(w, "save matching choices", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, p)
}

func (h *Handler) plans(w http.ResponseWriter, r *http.Request) {
	plans, err := h.store.Plans(r.Context())
	if err != nil {
		serverError(w, "list plans", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"plans": plans})
}
