package network

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// A listed school's prospectus as a learner reads it (Edwin's School Connect mockup 04): what the school wrote of
// itself, and what Maple verified. Anything it hasn't recorded is null or an empty list; nothing is filled in for it.

// peopleCount is how many there are, and how that changed since last year when last year's count is known.
type peopleCount struct {
	Count     int      `json:"count"`
	ChangePct *float64 `json:"change_pct"`
}

func people(now int, before *int) *peopleCount {
	if now <= 0 {
		return nil
	}
	c := &peopleCount{Count: now}
	if before != nil && *before > 0 {
		pct := math.Round(float64(now-*before)/float64(*before)*1000) / 10
		c.ChangePct = &pct
	}
	return c
}

type prospectusVenue struct {
	Name string `json:"name"`
	Hall string `json:"hall"`
}

type prospectusCentre struct {
	Boards   []string         `json:"boards"`
	Exams    []string         `json:"exams"`
	External bool             `json:"external"`
	Number   string           `json:"number"`
	Venue    *prospectusVenue `json:"venue"`
}

type prospectusResults struct {
	Exam  string       `json:"exam"`
	Years []YearResult `json:"years"`
}

type prospectusProject struct {
	Title      string  `json:"title"`
	Area       string  `json:"area"`
	ClassLabel string  `json:"class_label"`
	Photo      *string `json:"photo"`
}

type prospectusSpace struct {
	Title     string  `json:"title"`
	Photo     *string `json:"photo"`
	Available bool    `json:"available"`
}

type prospectusFee struct {
	Label  string `json:"label"`
	Amount int64  `json:"amount_ugx"`
}

type prospectusFees struct {
	Year     *int            `json:"year"`
	Lines    []prospectusFee `json:"lines"`
	Includes string          `json:"includes"`
	Verified bool            `json:"verified"`
}

type prospectus struct {
	School      int64               `json:"school"`
	Slug        string              `json:"slug"`
	Name        string              `json:"name"`
	Tagline     string              `json:"tagline"`
	Town        string              `json:"town"`
	District    string              `json:"district"`
	Country     string              `json:"country"`
	Stay        string              `json:"stay"`
	Levels      []string            `json:"levels"`
	Cover       *string             `json:"cover"`
	Crest       *string             `json:"crest"`
	Learners    *peopleCount        `json:"learners"`
	Teachers    *peopleCount        `json:"teachers"`
	Resources   *int                `json:"learning_resources"`
	Centre      *prospectusCentre   `json:"exam_centre"`
	Results     *prospectusResults  `json:"results"`
	Projects    []prospectusProject `json:"projects"`
	Sports      []string            `json:"sports"`
	SportsPhoto *string             `json:"sports_photo"`
	Clubs       []string            `json:"clubs"`
	Campus      []prospectusSpace   `json:"campus"`
	Fees        prospectusFees      `json:"fees"`
	Saved       bool                `json:"saved"`
}

func (d *Discovery) prospectus(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), discoverTimeout)
	defer cancel()
	me := identity.UserFrom(ctx).ID
	p, err := d.loadProspectus(ctx, me, chi.URLParam(r, "slug"))
	if errors.Is(err, ErrNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That school isn't listed on the School Network.")
		return
	}
	if err != nil {
		failed(w, r, err)
		return
	}
	// Counting the visit must not fail the page.
	if err := NewPostgresStore(d.pool).RecordView(ctx, p.School, me); err != nil {
		slog.WarnContext(ctx, "network: record view", "err", err)
	}
	httpx.WriteJSON(w, http.StatusOK, p)
}

func (d *Discovery) loadProspectus(ctx context.Context, me int64, slug string) (prospectus, error) {
	var p prospectus
	var learners, teachers int
	var learnersBefore, teachersBefore *int
	var cover, crest, sportsPhoto, number *string
	var centre prospectusCentre
	var verified bool
	err := d.pool.QueryRow(ctx, `
		SELECT p.school_id, p.slug, i.name, p.tagline, p.town, p.district, COALESCE(NULLIF(p.country, ''), c.name, ''), p.stay, p.levels,
		       COALESCE(p.cover, p.gallery[1]), p.crest, p.learners, p.learners_before, p.teachers, p.teachers_before, p.learning_resources,
		       p.sports, p.sports_photo, p.clubs, p.fees_year, p.fees_include, p.fees_verified_at IS NOT NULL,
		       EXISTS (SELECT 1 FROM network_saves s WHERE s.user_id = $2 AND s.school_id = p.school_id),
		       ec.verified_at IS NOT NULL, COALESCE(ec.boards, '{}'), COALESCE(ec.exams, '{}'), COALESCE(ec.external, false), ec.centre_number
		FROM network_profiles p
		JOIN institutions_institution i ON i.id = p.school_id
		LEFT JOIN curriculum_country c ON c.code = i.country_code
		LEFT JOIN network_exam_centres ec ON ec.school_id = p.school_id
		WHERE p.slug = $1 AND p.verified_at IS NOT NULL AND p.published_at IS NOT NULL AND i.is_active`, slug, me).Scan(
		&p.School, &p.Slug, &p.Name, &p.Tagline, &p.Town, &p.District, &p.Country, &p.Stay, &p.Levels,
		&cover, &crest, &learners, &learnersBefore, &teachers, &teachersBefore, &p.Resources,
		&p.Sports, &sportsPhoto, &p.Clubs, &p.Fees.Year, &p.Fees.Includes, &p.Fees.Verified, &p.Saved,
		&verified, &centre.Boards, &centre.Exams, &centre.External, &number)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, ErrNotFound
	}
	if err != nil {
		return p, fmt.Errorf("prospectus: %w", err)
	}
	p.Cover, p.Crest, p.SportsPhoto = assetLink(cover), assetLink(crest), assetLink(sportsPhoto)
	p.Learners, p.Teachers = people(learners, learnersBefore), people(teachers, teachersBefore)
	if verified {
		if number != nil {
			centre.Number = *number
		}
		if centre.Venue, err = d.mainVenue(ctx, p.School); err != nil {
			return p, err
		}
		p.Centre = &centre
	}
	if err := d.prospectusLists(ctx, &p); err != nil {
		return p, err
	}
	p.Results, err = d.prospectusResults(ctx, p.School)
	return p, err
}

func (d *Discovery) mainVenue(ctx context.Context, school int64) (*prospectusVenue, error) {
	var v prospectusVenue
	err := d.pool.QueryRow(ctx, `SELECT name, COALESCE(hall, '') FROM exam_sitting_centres WHERE school_id = $1 AND verified_at IS NOT NULL
		ORDER BY kind = 'main' DESC, code LIMIT 1`, school).Scan(&v.Name, &v.Hall)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("the sitting venue: %w", err)
	}
	return &v, nil
}

// prospectusLists fills in the projects the school published, its campus and its fees, each in the school's order.
func (d *Discovery) prospectusLists(ctx context.Context, p *prospectus) error {
	rows, err := d.pool.Query(ctx, `SELECT title, area, class_label, photo FROM network_projects
		WHERE school_id = $1 AND published_at IS NOT NULL ORDER BY position, id`, p.School)
	if err != nil {
		return fmt.Errorf("the school's projects: %w", err)
	}
	if p.Projects, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (prospectusProject, error) {
		var x prospectusProject
		var photo *string
		err := row.Scan(&x.Title, &x.Area, &x.ClassLabel, &photo)
		x.Photo = assetLink(photo)
		return x, err
	}); err != nil {
		return fmt.Errorf("the school's projects: %w", err)
	}
	if rows, err = d.pool.Query(ctx, `SELECT title, photo, available FROM network_campus_spaces WHERE school_id = $1 ORDER BY position, id`, p.School); err != nil {
		return fmt.Errorf("the school's campus: %w", err)
	}
	if p.Campus, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (prospectusSpace, error) {
		var x prospectusSpace
		var photo *string
		err := row.Scan(&x.Title, &photo, &x.Available)
		x.Photo = assetLink(photo)
		return x, err
	}); err != nil {
		return fmt.Errorf("the school's campus: %w", err)
	}
	if rows, err = d.pool.Query(ctx, `SELECT label, amount_ugx FROM network_fee_lines WHERE school_id = $1 ORDER BY position, id`, p.School); err != nil {
		return fmt.Errorf("the school's fees: %w", err)
	}
	if p.Fees.Lines, err = pgx.CollectRows(rows, pgx.RowToStructByPos[prospectusFee]); err != nil {
		return fmt.Errorf("the school's fees: %w", err)
	}
	return nil
}

// prospectusResults are the school's verified years in the examination it has most of, or nil with none.
func (d *Discovery) prospectusResults(ctx context.Context, school int64) (*prospectusResults, error) {
	var exam string
	err := d.pool.QueryRow(ctx, `SELECT exam FROM (
		  SELECT exam, year FROM network_result_submissions WHERE school_id = $1 AND decision = 'approved'
		  UNION SELECT pass_exam, pass_year FROM network_profiles WHERE school_id = $1 AND pass_rate IS NOT NULL AND verified_at IS NOT NULL
		) x GROUP BY exam ORDER BY count(*) DESC, exam LIMIT 1`, school).Scan(&exam)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("the school's examination: %w", err)
	}
	years, err := VerifiedResults(ctx, d.pool, exam, []int64{school})
	if err != nil {
		return nil, err
	}
	return &prospectusResults{Exam: exam, Years: years[school]}, nil
}
