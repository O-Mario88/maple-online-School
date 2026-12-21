package examreg

import (
	"context"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// The International Exam Centre Directory (Edwin's mockup 02): every verified centre that takes external candidates,
// whatever its country, with the board's centre number, the school that registers and where its candidates sit.

type directoryCentre struct {
	School       int64        `json:"school"`
	Slug         string       `json:"slug"`
	Name         string       `json:"name"`
	Town         string       `json:"town"`
	Country      string       `json:"country"`
	Board        string       `json:"board"`
	CentreNumber string       `json:"centre_number"`
	Photo        *string      `json:"photo"`
	Venue        *centreVenue `json:"venue"`
}

func (h *Handler) directory(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	centres, err := h.directoryCentres(ctx)
	if err != nil {
		fail(w, r, err)
		return
	}
	// The nearest year any examination is open for registration, or null.
	var year *int
	if err := h.pool.QueryRow(ctx, `SELECT min(exam_year)::int FROM national_exam_requirements
		WHERE active AND COALESCE(late_closes_on, closes_on) >= current_date`).Scan(&year); err != nil {
		fail(w, r, fmt.Errorf("the open year: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"year": year, "centres": centres})
}

// directoryCentres keeps a country's centres together, the country with the most centres first.
func (h *Handler) directoryCentres(ctx context.Context) ([]directoryCentre, error) {
	rows, err := h.pool.Query(ctx, `
		WITH listed AS (
		  SELECT i.id, p.slug, i.name, p.town, COALESCE(NULLIF(p.country, ''), n.name, '') AS country,
		         COALESCE(c.boards[1], '') AS board, COALESCE(c.centre_number, '') AS number,
		         COALESCE(p.cover, p.gallery[1], '') AS photo
		  FROM network_exam_centres c
		  JOIN network_profiles p ON p.school_id = c.school_id
		  JOIN institutions_institution i ON i.id = c.school_id
		  LEFT JOIN curriculum_country n ON n.code = i.country_code
		  WHERE c.verified_at IS NOT NULL AND c.external
		    AND p.verified_at IS NOT NULL AND p.published_at IS NOT NULL AND i.is_active)
		SELECT l.id, l.slug, l.name, l.town, l.country, l.board, l.number, l.photo, v.code, v.name, COALESCE(v.hall, '')
		FROM listed l
		LEFT JOIN LATERAL (SELECT code, name, hall FROM exam_sitting_centres x WHERE x.school_id = l.id AND x.verified_at IS NOT NULL
		  ORDER BY x.kind = 'main' DESC, x.code LIMIT 1) v ON true
		ORDER BY count(*) OVER (PARTITION BY l.country) DESC, l.country, l.name, l.id`)
	if err != nil {
		return nil, fmt.Errorf("the directory: %w", err)
	}
	list, err := pgx.CollectRows(rows, scanDirectoryCentre)
	if err != nil {
		return nil, fmt.Errorf("the directory: %w", err)
	}
	return append([]directoryCentre{}, list...), nil
}

func scanDirectoryCentre(row pgx.CollectableRow) (directoryCentre, error) {
	var c directoryCentre
	var photo, hall string
	var code, venue *string
	if err := row.Scan(&c.School, &c.Slug, &c.Name, &c.Town, &c.Country, &c.Board, &c.CentreNumber, &photo, &code, &venue, &hall); err != nil {
		return c, err
	}
	if photo != "" {
		link := site.AssetURL(photo)
		c.Photo = &link
	}
	if code != nil && venue != nil {
		c.Venue = &centreVenue{Code: *code, Name: *venue, Hall: hall}
	}
	return c, nil
}
