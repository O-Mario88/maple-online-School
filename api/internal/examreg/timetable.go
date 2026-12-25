package examreg

// A sitting's timetable (Edwin's mockup 14): each paper's day and time as Maple's administrators checked it against
// the board's notice, and, for a candidate, the papers of the subjects they chose.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	clockLayout  = "15:04"
	maxPapers    = 300
	maxPaperName = 120
	minMinutes   = 10
	maxMinutes   = 600
)

var subjectCode = regexp.MustCompile(`^[A-Z]{2,8}$`)

type paperIn struct {
	Subject string `json:"subject"`
	Name    string `json:"name"`
	SitsOn  string `json:"sits_on"`
	Starts  string `json:"starts"`
	Minutes int    `json:"minutes"`
}

type timetableIn struct {
	Exam       string    `json:"exam"`
	Year       int       `json:"year"`
	SourceURL  string    `json:"source_url"`
	VerifiedOn string    `json:"verified_on"`
	Papers     []paperIn `json:"papers"`
}

func (p paperIn) check(year int) error {
	if !subjectCode.MatchString(p.Subject) || p.Name == "" || len(p.Name) > maxPaperName {
		return bad("Every paper needs its subject's code and a name.")
	}
	day, err := time.Parse(time.DateOnly, p.SitsOn)
	if err != nil || day.Year() != year {
		return bad(fmt.Sprintf("Give the day in %d that %s is sat, as YYYY-MM-DD.", year, p.Name))
	}
	if _, err := time.Parse(clockLayout, p.Starts); err != nil {
		return bad(fmt.Sprintf("Give the time %s starts, such as 09:00.", p.Name))
	}
	if p.Minutes < minMinutes || p.Minutes > maxMinutes {
		return bad(fmt.Sprintf("Give how many minutes %s lasts.", p.Name))
	}
	return nil
}

// clean trims the timetable and answers it, or why it can't be kept.
func (in timetableIn) clean() (timetableIn, error) {
	out := in
	out.Exam = strings.ToUpper(strings.TrimSpace(in.Exam))
	if !strings.HasPrefix(in.SourceURL, "https://") {
		return out, bad("Give the https address of the board's notice you checked.")
	}
	if _, err := time.Parse(time.DateOnly, in.VerifiedOn); err != nil {
		return out, bad("Dates are YYYY-MM-DD.")
	}
	if len(in.Papers) == 0 || len(in.Papers) > maxPapers {
		return out, bad("Give the sitting's papers.")
	}
	seen := map[string]bool{}
	out.Papers = make([]paperIn, 0, len(in.Papers))
	for _, p := range in.Papers {
		p.Subject, p.Name = strings.ToUpper(strings.TrimSpace(p.Subject)), strings.TrimSpace(p.Name)
		if err := p.check(in.Year); err != nil {
			return out, err
		}
		key := p.Subject + "\n" + p.Name
		if seen[key] {
			return out, bad(p.Name + " is listed twice.")
		}
		seen[key] = true
		out.Papers = append(out.Papers, p)
	}
	return out, nil
}

// setTimetable is PUT /national-exams/timetable/: it replaces the sitting's papers.
func (h *Handler) setTimetable(w http.ResponseWriter, r *http.Request) {
	u := identity.UserFrom(r.Context())
	if u.Role != "admin" {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only Maple's administrators set examination timetables.")
		return
	}
	var in timetableIn
	if !decode(w, r, &in) {
		return
	}
	in, err := in.clean()
	if err != nil {
		fail(w, r, err)
		return
	}
	ctx := r.Context()
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var code string
		err := tx.QueryRow(ctx, `SELECT code FROM national_exam_types WHERE code = $1 FOR UPDATE`, in.Exam).Scan(&code)
		if errors.Is(err, pgx.ErrNoRows) {
			return bad("Choose one of the examinations Maple registers for.")
		}
		if err != nil {
			return fmt.Errorf("examination: %w", err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM national_exam_papers WHERE exam_code = $1 AND exam_year = $2`, in.Exam, in.Year); err != nil {
			return fmt.Errorf("earlier timetable: %w", err)
		}
		for _, p := range in.Papers {
			if _, err := tx.Exec(ctx, `INSERT INTO national_exam_papers (exam_code, exam_year, subject_code, name, sits_on, starts_at, minutes,
					source_url, verified_on, verified_by) VALUES ($1, $2, $3, $4, $5, $6::text::time, $7, $8, $9, $10)`,
				in.Exam, in.Year, p.Subject, p.Name, p.SitsOn, p.Starts, p.Minutes, in.SourceURL, in.VerifiedOn, u.ID); err != nil {
				return fmt.Errorf("paper %s: %w", p.Name, err)
			}
		}
		return nil
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"papers": len(in.Papers)})
}

type paper struct {
	Subject string `json:"subject"`
	Name    string `json:"name"`
	SitsOn  string `json:"sits_on"`
	Starts  string `json:"starts"`
	Ends    string `json:"ends"`
	Minutes int    `json:"minutes"`
}

// papersOf are the papers of the subjects an application chose, in the order they are sat.
func (h *Handler) papersOf(ctx context.Context, app int64) ([]paper, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT p.subject_code, p.name, to_char(p.sits_on, 'YYYY-MM-DD'), to_char(p.starts_at, 'HH24:MI'),
		       to_char(p.starts_at + make_interval(mins => p.minutes), 'HH24:MI'), p.minutes::int
		FROM exam_registration_applications a
		JOIN national_exam_papers p ON p.exam_code = a.exam_code AND p.exam_year = a.exam_year AND p.subject_code = ANY(a.subjects)
		WHERE a.id = $1 ORDER BY p.sits_on, p.starts_at, p.name`, app)
	if err != nil {
		return nil, fmt.Errorf("timetable: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[paper])
	if err != nil {
		return nil, fmt.Errorf("timetable: %w", err)
	}
	if out == nil {
		out = []paper{}
	}
	return out, nil
}

// timetable is GET /national-exams/applications/{app}/timetable/, the learner's own application only.
func (h *Handler) timetable(w http.ResponseWriter, r *http.Request) {
	me, app, ok := h.own(w, r)
	if !ok {
		return
	}
	var mine bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM exam_registration_applications WHERE id = $1 AND learner_id = $2)`, app, me).Scan(&mine); err != nil {
		fail(w, r, fmt.Errorf("application: %w", err))
		return
	}
	if !mine {
		fail(w, r, errNotFound)
		return
	}
	papers, err := h.papersOf(r.Context(), app)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"papers": papers})
}
