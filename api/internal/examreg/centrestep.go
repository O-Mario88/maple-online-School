package examreg

// The application's Centre step (Edwin's mockup 06): the learner's registration centre for the sitting, with the
// board's centre number and the places it has left, and every venue its candidates may sit at with where it is.

import (
	"errors"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

type stepCentre struct {
	School       int64  `json:"school"`
	Name         string `json:"name"`
	CentreNumber string `json:"centre_number"`
	// Capacity and PlacesLeft are null while the centre has set no limit.
	Capacity   *int   `json:"capacity"`
	PlacesLeft *int   `json:"places_left"`
	Exam       string `json:"exam"`
	ExamName   string `json:"exam_name"`
	Board      string `json:"board"`
	BoardName  string `json:"board_name"`
	Country    string `json:"country"`
	Year       int    `json:"year"`
}

type stepVenue struct {
	ID       int64    `json:"id"`
	Code     string   `json:"code"`
	Name     string   `json:"name"`
	Kind     string   `json:"kind"`
	Hall     string   `json:"hall"`
	Address  string   `json:"address"`
	Capacity int      `json:"capacity"`
	Lat      *float64 `json:"lat"`
	Lng      *float64 `json:"lng"`
}

// applicationCentre is GET /national-exams/applications/{app}/centre/, the learner's own application only.
func (h *Handler) applicationCentre(w http.ResponseWriter, r *http.Request) {
	me, app, ok := h.own(w, r)
	if !ok {
		return
	}
	var c stepCentre
	var taken int
	err := h.pool.QueryRow(r.Context(), `
		SELECT a.school_id, i.name, COALESCE(n.centre_number, ''), o.capacity, t.code, t.name, t.board,
		       t.board_name, t.country, a.exam_year,
		       (SELECT count(*) FROM exam_registration_applications x WHERE x.school_id = a.school_id
		          AND x.exam_code = a.exam_code AND x.exam_year = a.exam_year AND x.status = ANY($3))::int
		FROM exam_registration_applications a
		JOIN institutions_institution i ON i.id = a.school_id
		JOIN national_exam_types t ON t.code = a.exam_code
		LEFT JOIN network_exam_centres n ON n.school_id = a.school_id
		LEFT JOIN exam_centre_offers o ON o.school_id = a.school_id AND o.exam_code = a.exam_code AND o.exam_year = a.exam_year
		WHERE a.id = $1 AND a.learner_id = $2`, app, me, holdsPlace).
		Scan(&c.School, &c.Name, &c.CentreNumber, &c.Capacity, &c.Exam, &c.ExamName, &c.Board, &c.BoardName, &c.Country,
			&c.Year, &taken)
	if errors.Is(err, pgx.ErrNoRows) {
		fail(w, r, errNotFound)
		return
	}
	if err != nil {
		fail(w, r, err)
		return
	}
	c.PlacesLeft = placesLeft(c.Capacity, taken)
	venues, err := h.venues(r, c.School)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"centre": c, "venues": venues})
}

// venues are a centre's sitting venues, its own first.
func (h *Handler) venues(r *http.Request, school int64) ([]stepVenue, error) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT id, code, name, kind, hall, address, capacity, map_lat::float8, map_lng::float8
		FROM exam_sitting_centres WHERE school_id = $1 AND is_exam_centre(school_id)
		ORDER BY kind <> 'main', code, id`, school)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []stepVenue{}
	for rows.Next() {
		var v stepVenue
		if err := rows.Scan(&v.ID, &v.Code, &v.Name, &v.Kind, &v.Hall, &v.Address, &v.Capacity, &v.Lat, &v.Lng); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}
