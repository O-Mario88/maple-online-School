package centrecheck

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/prospectus"
)

// School is the school that sent something, as its public profile has it. A school that gives no contact there is
// reached through the person who sent it.
type School struct {
	ID        int64    `json:"id"`
	Name      string   `json:"name"`
	Slug      string   `json:"slug"`
	Type      string   `json:"type"`
	Ownership string   `json:"ownership"`
	Levels    []string `json:"levels"`
	Town      string   `json:"town"`
	District  string   `json:"district"`
	Country   string   `json:"country"`
	Phone     string   `json:"phone"`
	Email     string   `json:"email"`
}

// Sent is who sent something, their role at the school, and when.
type Sent struct {
	By   string    `json:"by"`
	Role string    `json:"role"`
	At   time.Time `json:"at"`
}

// Round is an earlier time the same thing was sent, and what Maple said.
type Round struct {
	Status      string    `json:"status"`
	Note        string    `json:"note"`
	SubmittedAt time.Time `json:"submitted_at"`
	DecidedAt   time.Time `json:"decided_at"`
	DecidedBy   string    `json:"decided_by"`
}

// File is a piece of evidence. Its address needs the reader's own sign-in, or is signed.
type File struct {
	Name string `json:"file_name"`
	Type string `json:"content_type"`
	Size int    `json:"size_bytes"`
	URL  string `json:"url"`
}

// Counts are how many of each kind wait, however many are drawn.
type Counts struct {
	Centres  int `json:"centres"`
	Results  int `json:"results"`
	Profiles int `json:"profiles"`
}

// Profile is a school's prospectus as it was sent, beside what its profile shows.
type Profile struct {
	ID      int64              `json:"id"`
	School  School             `json:"school"`
	Sent    Sent               `json:"sent"`
	Content prospectus.Content `json:"content"`
	Shown   prospectus.Content `json:"shown"`
	Rounds  []Round            `json:"rounds"`
}

// Page is Centre verification: what waits for Maple, the longest waiting first.
type Page struct {
	Counts   Counts    `json:"counts"`
	Centres  []Centre  `json:"centres"`
	Results  []Results `json:"results"`
	Profiles []Profile `json:"profiles"`
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	var out Page
	if err := pgx.BeginTxFunc(r.Context(), h.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		var err error
		out, err = h.load(r.Context(), tx)
		return err
	}); err != nil {
		answer(w, "page", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) load(ctx context.Context, tx pgx.Tx) (Page, error) {
	var p Page
	if err := tx.QueryRow(ctx, `SELECT (SELECT count(*) FROM exam_centre_submissions WHERE status = 'submitted')::int,
		(SELECT count(*) FROM network_result_submissions WHERE decision IS NULL)::int,
		(SELECT count(*) FROM network_prospectus_submissions WHERE status = 'submitted')::int`).Scan(&p.Counts.Centres, &p.Counts.Results, &p.Counts.Profiles); err != nil {
		return p, fmt.Errorf("the counts: %w", err)
	}
	var err error
	if p.Centres, err = h.loadCentres(ctx, tx); err != nil {
		return p, err
	}
	if p.Results, err = h.loadResults(ctx, tx); err != nil {
		return p, err
	}
	p.Profiles, err = h.loadProfiles(ctx, tx)
	return p, err
}

// schoolOf reads a school, and the person who sent something for it.
func schoolOf(ctx context.Context, tx pgx.Tx, school, sender int64, at time.Time) (School, Sent, error) {
	s, by := School{ID: school}, Sent{At: at}
	err := tx.QueryRow(ctx, `SELECT i.name, COALESCE(p.slug, ''), COALESCE(p.school_type, ''), COALESCE(p.ownership, ''), COALESCE(p.levels, '{}'), COALESCE(p.town, ''), COALESCE(p.district, ''),
		       COALESCE(NULLIF(p.country, ''), n.name, ''), COALESCE(NULLIF(p.contact_phone, ''), u.phone, ''), COALESCE(NULLIF(p.contact_email, ''), u.email, ''),
		       COALESCE(u.full_name, ''),
		       COALESCE((SELECT role FROM institutions_institutionmembership WHERE institution_id = i.id AND user_id = $2 ORDER BY status = 'active' DESC, id LIMIT 1), '')
		FROM institutions_institution i LEFT JOIN network_profiles p ON p.school_id = i.id LEFT JOIN curriculum_country n ON n.code = i.country_code
		LEFT JOIN accounts_user u ON u.id = $2 WHERE i.id = $1`, school, sender).
		Scan(&s.Name, &s.Slug, &s.Type, &s.Ownership, &s.Levels, &s.Town, &s.District, &s.Country, &s.Phone, &s.Email, &by.By, &by.Role)
	if err != nil {
		return s, by, fmt.Errorf("the school %d: %w", school, err)
	}
	return s, by, nil
}

// roundsOf collects what Maple answered before, the latest first.
func roundsOf(ctx context.Context, tx pgx.Tx, query string, args ...any) ([]Round, error) {
	rows, err := tx.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("earlier rounds: %w", err)
	}
	list, err := pgx.AppendRows([]Round{}, rows, pgx.RowToStructByPos[Round])
	if err != nil {
		return nil, fmt.Errorf("earlier rounds: %w", err)
	}
	return list, nil
}

func (h *Handler) loadProfiles(ctx context.Context, tx pgx.Tx) ([]Profile, error) {
	waiting, err := prospectus.Waiting(ctx, tx, h.links, queueLimit)
	if err != nil {
		return nil, err
	}
	out := make([]Profile, 0, len(waiting))
	for _, x := range waiting {
		p := Profile{ID: x.ID, Content: x.Content, Shown: x.Shown}
		if p.School, p.Sent, err = schoolOf(ctx, tx, x.School, x.SubmittedBy, x.SubmittedAt); err != nil {
			return nil, err
		}
		if p.Rounds, err = roundsOf(ctx, tx, `SELECT x.status, x.note, x.submitted_at, x.decided_at, COALESCE(u.full_name, '') FROM network_prospectus_submissions x
			LEFT JOIN accounts_user u ON u.id = x.decided_by WHERE x.school_id = $1 AND x.status <> 'submitted' ORDER BY x.id DESC LIMIT 5`, x.School); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, nil
}
