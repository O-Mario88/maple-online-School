package examreg

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// The learner's National exam registration page (Edwin's mockup 01): the sittings Maple has verified requirements
// for, the learner's current application with its centre number and sitting venue, the step of the journey it is at
// (choose a centre, apply to the school, visit in person, await official confirmation), and their saved schools.

const (
	stepChoose  = "choose"
	stepApply   = "apply"
	stepVisit   = "visit"
	stepConfirm = "confirm"
)

// journeyStep is the step of the page's four an application is at.
func journeyStep(status string) string {
	switch status {
	case stAccepted, stScheduled, stVerified, stMissed:
		return stepVisit
	case stOfficialWait, stOfficial:
		return stepConfirm
	}
	return stepApply
}

type homeExam struct {
	Code    string `json:"code"`
	Name    string `json:"name"`
	Board   string `json:"board"`
	Country string `json:"country"`
	Level   string `json:"level"`
	Years   []int  `json:"years"`
}

type homeSchool struct {
	ID           int64   `json:"id"`
	Slug         string  `json:"slug"`
	Name         string  `json:"name"`
	Place        string  `json:"place"`
	CentreNumber string  `json:"centre_number"`
	Photo        *string `json:"photo"`
}

type homeApplication struct {
	ID        int64          `json:"id"`
	Reference string         `json:"reference"`
	Exam      string         `json:"exam"`
	Year      int            `json:"year"`
	Status    string         `json:"status"`
	Step      string         `json:"step"`
	DraftStep string         `json:"draft_step"`
	School    homeSchool     `json:"school"`
	Sitting   *sittingCentre `json:"sitting"`
}

func (h *Handler) home(w http.ResponseWriter, r *http.Request) {
	u, ok := learner(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	exams, err := homeExams(ctx, h.pool)
	if err != nil {
		fail(w, r, err)
		return
	}
	saved, err := savedSchools(ctx, h.pool, u.ID)
	if err != nil {
		fail(w, r, err)
		return
	}
	current, err := currentApplication(ctx, h.pool, u.ID)
	if err != nil {
		fail(w, r, err)
		return
	}
	step := stepChoose
	if current != nil {
		step = current.Step
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"exams": exams, "application": current, "step": step, "saved": saved})
}

// currentApplication is the learner's most recently changed application still under way, or nil.
func currentApplication(ctx context.Context, db dbgen.DBTX, learnerID int64) (*homeApplication, error) {
	a, err := load(ctx, db, "a.learner_id = $1 AND NOT a.status = ANY($2) ORDER BY a.updated_at DESC, a.id DESC LIMIT 1", learnerID, closed)
	if errors.Is(err, errNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	school, err := schoolCard(ctx, db, a.School)
	if err != nil {
		return nil, err
	}
	return &homeApplication{ID: a.ID, Reference: a.Reference, Exam: a.Exam, Year: a.Year, Status: a.Status,
		Step: journeyStep(a.Status), DraftStep: a.DraftStep, School: school, Sitting: a.Sitting}, nil
}

// homeExams are the examinations with the years Maple has verified requirements for that are still open.
func homeExams(ctx context.Context, db dbgen.DBTX) ([]homeExam, error) {
	rows, err := db.Query(ctx, `
		SELECT t.code, t.name, t.board, t.country, t.level,
		       COALESCE(array_agg(DISTINCT q.exam_year::int ORDER BY q.exam_year::int) FILTER (WHERE q.id IS NOT NULL), '{}')
		FROM national_exam_types t
		LEFT JOIN national_exam_requirements q ON q.exam_code = t.code AND q.active
		    AND COALESCE(q.late_closes_on, q.closes_on) >= current_date
		GROUP BY t.code ORDER BY min(t.sort)`)
	if err != nil {
		return nil, fmt.Errorf("examinations: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (homeExam, error) {
		var e homeExam
		err := row.Scan(&e.Code, &e.Name, &e.Board, &e.Country, &e.Level, &e.Years)
		return e, err
	})
}

const schoolCardSelect = `
	SELECT i.id, COALESCE(p.slug, ''), i.name,
	       concat_ws(', ', NULLIF(p.town, ''), COALESCE(NULLIF(p.country, ''), 'Uganda')),
	       COALESCE(c.centre_number, ''), p.gallery[1]
	FROM institutions_institution i
	LEFT JOIN network_profiles p ON p.school_id = i.id
	LEFT JOIN network_exam_centres c ON c.school_id = i.id`

func scanSchoolCard(row pgx.Row) (homeSchool, error) {
	var s homeSchool
	var photo *string
	if err := row.Scan(&s.ID, &s.Slug, &s.Name, &s.Place, &s.CentreNumber, &photo); err != nil {
		return s, fmt.Errorf("school: %w", err)
	}
	if photo != nil && *photo != "" {
		link := site.AssetURL(*photo)
		s.Photo = &link
	}
	return s, nil
}

func schoolCard(ctx context.Context, db dbgen.DBTX, school int64) (homeSchool, error) {
	return scanSchoolCard(db.QueryRow(ctx, schoolCardSelect+" WHERE i.id = $1", school))
}

// savedSchools are the schools the learner saved in discovery, newest first.
func savedSchools(ctx context.Context, db dbgen.DBTX, user int64) ([]homeSchool, error) {
	rows, err := db.Query(ctx, schoolCardSelect+` JOIN network_saves sv ON sv.school_id = i.id
		WHERE sv.user_id = $1 ORDER BY sv.created_at DESC, i.id`, user)
	if err != nil {
		return nil, fmt.Errorf("saved schools: %w", err)
	}
	defer rows.Close()
	out := []homeSchool{}
	for rows.Next() {
		s, err := scanSchoolCard(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}
