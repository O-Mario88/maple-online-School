package examreg

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/network"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// The verified centres taking external candidates for a sitting (Edwin's mockup 03): their places and full fee,
// where candidates sit, the school's verified results over the years, how far they are, and which the learner saved.

const (
	resultYears     = 5   // the most years of results shown
	maxDistrictName = 120 // characters
)

const (
	availOpen   = "open"
	availFull   = "full"
	availClosed = "closed"
)

type centreVenue struct {
	Name string `json:"name"`
	Hall string `json:"hall"`
}

type yearResult struct {
	Year int `json:"year"`
	Rate int `json:"rate"`
}

type listedCentre struct {
	School       int64        `json:"school"`
	Name         string       `json:"name"`
	Town         string       `json:"town"`
	District     string       `json:"district"`
	Slug         string       `json:"slug"`
	CentreNumber string       `json:"centre_number"`
	Photo        *string      `json:"photo"`
	Verified     bool         `json:"verified"`
	Capacity     int          `json:"capacity"`
	PlacesLeft   int          `json:"places_left"`
	Charge       int64        `json:"centre_charge_ugx"`
	RegisterBy   string       `json:"register_by"`
	BoardFee     *int64       `json:"board_fee_ugx"`
	TotalFee     *int64       `json:"total_fee_ugx"`
	Availability string       `json:"availability"`
	Venue        *centreVenue `json:"venue"`
	Results      []yearResult `json:"results"`
	DistanceKm   *float64     `json:"distance_km"`
	Score        float64      `json:"score"`
	Saved        bool         `json:"saved"`
}

// availability says whether the centre still takes candidates: not after the last day, nor once its places are taken.
func availability(open bool, placesLeft int) string {
	switch {
	case !open:
		return availClosed
	case placesLeft <= 0:
		return availFull
	}
	return availOpen
}

func (h *Handler) centres(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	exam := strings.ToUpper(q.Get("exam"))
	year, err := strconv.Atoi(q.Get("year"))
	category := q.Get("category")
	if category == "" {
		category = "private"
	}
	if exam == "" || err != nil || !contains(categories, category) {
		fail(w, r, bad("Choose the examination and year."))
		return
	}
	if utf8.RuneCountInString(q.Get("near")) > maxDistrictName {
		fail(w, r, bad("Choose a district from the list."))
		return
	}
	ctx, me := r.Context(), identity.UserFrom(r.Context()).ID
	near, err := network.District(ctx, h.pool, me, q.Get("near"))
	if err != nil {
		fail(w, r, err)
		return
	}
	list, err := h.listedCentres(ctx, me, near, exam, year, category)
	if err != nil {
		fail(w, r, err)
		return
	}
	districts, err := h.districts(ctx)
	if err != nil {
		fail(w, r, err)
		return
	}
	mine, err := h.sittingApplication(ctx, me, exam, year)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": list, "near": near, "districts": districts, "application": mine})
}

func (h *Handler) listedCentres(ctx context.Context, me int64, near, exam string, year int, category string) ([]listedCentre, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT i.id, i.name, p.town, p.district, p.slug, COALESCE(c.centre_number, ''), COALESCE(p.gallery[1], ''),
		       o.capacity, o.centre_charge_ugx, COALESCE(to_char(o.register_by, 'YYYY-MM-DD'), ''), q.board_fee_ugx,
		       q.id IS NOT NULL AND current_date BETWEEN q.opens_on AND COALESCE(q.late_closes_on, q.closes_on)
		         AND (o.register_by IS NULL OR o.register_by >= current_date),
		       (SELECT count(*) FROM exam_registration_applications a WHERE a.school_id = o.school_id
		          AND a.exam_code = o.exam_code AND a.exam_year = o.exam_year AND a.status = ANY($4))::int,
		       v.name, COALESCE(v.hall, ''),
		       EXISTS (SELECT 1 FROM network_saves s WHERE s.user_id = $5 AND s.school_id = o.school_id)
		FROM exam_centre_offers o
		JOIN network_exam_centres c ON c.school_id = o.school_id
		JOIN network_profiles p ON p.school_id = o.school_id
		JOIN institutions_institution i ON i.id = o.school_id
		LEFT JOIN national_exam_requirements q ON q.exam_code = o.exam_code AND q.exam_year = o.exam_year
		    AND q.candidate_category = $3 AND q.active
		LEFT JOIN LATERAL (SELECT x.name, x.hall FROM exam_sitting_centres x WHERE x.school_id = o.school_id
		    ORDER BY x.kind = 'main' DESC, x.code LIMIT 1) v ON true
		WHERE o.exam_code = $1 AND o.exam_year = $2 AND c.verified_at IS NOT NULL AND c.external AND $1 = ANY(c.exams)
		  AND p.verified_at IS NOT NULL AND p.published_at IS NOT NULL AND i.is_active
		ORDER BY i.name, i.id`, exam, year, category, holdsPlace, me)
	if err != nil {
		return nil, fmt.Errorf("centres: %w", err)
	}
	list, err := pgx.CollectRows(rows, scanListedCentre)
	if err != nil {
		return nil, fmt.Errorf("centres: %w", err)
	}
	ids := make([]int64, len(list))
	for i, c := range list {
		ids[i] = c.School
	}
	results, err := h.verifiedResults(ctx, exam, ids)
	if err != nil {
		return nil, err
	}
	standings, err := network.Standings(ctx, h.pool, near, ids)
	if err != nil {
		return nil, err
	}
	out := make([]listedCentre, len(list))
	for i, c := range list {
		c.Results = append([]yearResult{}, results[c.School]...)
		c.Score, c.DistanceKm = standings[c.School].Score, standings[c.School].DistanceKm
		out[i] = c
	}
	return out, nil
}

func scanListedCentre(row pgx.CollectableRow) (listedCentre, error) {
	c := listedCentre{Verified: true}
	var photo, hall string
	var venue *string
	var open bool
	var taken int
	if err := row.Scan(&c.School, &c.Name, &c.Town, &c.District, &c.Slug, &c.CentreNumber, &photo, &c.Capacity, &c.Charge,
		&c.RegisterBy, &c.BoardFee, &open, &taken, &venue, &hall, &c.Saved); err != nil {
		return c, err
	}
	c.PlacesLeft = max(c.Capacity-taken, 0)
	c.Availability = availability(open, c.PlacesLeft)
	if photo != "" {
		link := site.AssetURL(photo)
		c.Photo = &link
	}
	if venue != nil {
		c.Venue = &centreVenue{Name: *venue, Hall: hall}
	}
	if c.BoardFee != nil {
		total := *c.BoardFee + c.Charge
		c.TotalFee = &total
	}
	return c, nil
}

// verifiedResults are each school's latest years of pass rates in the examination, oldest first: those Maple approved
// from the evidence the school sent, and the one on its verified profile.
func (h *Handler) verifiedResults(ctx context.Context, exam string, schools []int64) (map[int64][]yearResult, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT school_id, year, rate FROM (
		  SELECT school_id, year, rate, row_number() OVER (PARTITION BY school_id ORDER BY year DESC) AS nth FROM (
		    SELECT DISTINCT ON (school_id, year) school_id, year::int AS year, rate FROM (
		      SELECT school_id, year, pass_rate::int AS rate, 1 AS source, decided_at AS at FROM network_result_submissions
		      WHERE decision = 'approved' AND exam = $1 AND school_id = ANY($2)
		      UNION ALL
		      SELECT school_id, pass_year, pass_rate::int, 0, verified_at FROM network_profiles
		      WHERE pass_rate IS NOT NULL AND pass_exam = $1 AND verified_at IS NOT NULL AND school_id = ANY($2)
		    ) x ORDER BY school_id, year, source, at DESC
		  ) y
		) z WHERE nth <= $3 ORDER BY school_id, year`, exam, schools, resultYears)
	if err != nil {
		return nil, fmt.Errorf("verified results: %w", err)
	}
	defer rows.Close()
	out := map[int64][]yearResult{}
	for rows.Next() {
		var school int64
		var y yearResult
		if err := rows.Scan(&school, &y.Year, &y.Rate); err != nil {
			return nil, fmt.Errorf("verified results: %w", err)
		}
		out[school] = append(out[school], y)
	}
	return out, rows.Err()
}

// districts are those a distance can be measured from.
func (h *Handler) districts(ctx context.Context) ([]string, error) {
	rows, err := h.pool.Query(ctx, `SELECT district FROM network_district_centres ORDER BY district`)
	if err != nil {
		return nil, fmt.Errorf("districts: %w", err)
	}
	list, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("districts: %w", err)
	}
	return append([]string{}, list...), nil
}

type sittingApplication struct {
	ID         int64  `json:"id"`
	Status     string `json:"status"`
	School     int64  `json:"school"`
	SchoolName string `json:"school_name"`
}

// sittingApplication is the learner's live application for the sitting, or nil: they may have only one.
func (h *Handler) sittingApplication(ctx context.Context, me int64, exam string, year int) (*sittingApplication, error) {
	var a sittingApplication
	err := h.pool.QueryRow(ctx, `SELECT a.id, a.status, a.school_id, i.name FROM exam_registration_applications a
		JOIN institutions_institution i ON i.id = a.school_id
		WHERE a.learner_id = $1 AND a.exam_code = $2 AND a.exam_year = $3 AND NOT a.status = ANY($4)
		ORDER BY a.id DESC LIMIT 1`, me, exam, year, closed).Scan(&a.ID, &a.Status, &a.School, &a.SchoolName)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("the learner's application: %w", err)
	}
	return &a, nil
}
