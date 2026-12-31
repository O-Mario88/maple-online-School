package schoolacademics

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/schoolterm"
)

// Campuses, academic years and terms.

var (
	schoolTypes = []string{"primary", "secondary", "combined"}
	boardings   = []string{"day", "boarding", "day_boarding"}
)

const (
	maxYearDays = 550 // a year may run past twelve months, as Uganda's third term does
	maxTermDays = 200
	maxBreaks   = 6
)

type campusInput struct {
	Name       *string `json:"name"`
	District   *string `json:"district"`
	SchoolType *string `json:"school_type"`
	Boarding   *string `json:"boarding"`
	IsMain     *bool   `json:"is_main"`
	IsActive   *bool   `json:"is_active"`
}

func (in campusInput) check() error {
	switch {
	case in.District != nil && len(strings.TrimSpace(*in.District)) > 80:
		return invalid("%s", "Keep the location to 80 characters.")
	case in.SchoolType != nil && !slices.Contains(schoolTypes, *in.SchoolType):
		return invalid("%s", "A campus is Primary, Secondary or Combined.")
	case in.Boarding != nil && !slices.Contains(boardings, *in.Boarding):
		return invalid("%s", "A campus is Day, Boarding or Day and Boarding.")
	}
	return nil
}

func (h *Handler) addCampus(r *http.Request, tx pgx.Tx, school, _ int64) (int64, error) {
	var in campusInput
	if err := decode(r, &in); err != nil {
		return 0, err
	}
	name, err := cleanName(deref(in.Name), "the campus", 80)
	if err != nil {
		return 0, err
	}
	if err := in.check(); err != nil {
		return 0, err
	}
	main := in.IsMain != nil && *in.IsMain
	if main {
		if err := clearMainCampus(r.Context(), tx, school); err != nil {
			return 0, err
		}
	}
	var id int64
	err = tx.QueryRow(r.Context(), `INSERT INTO school_campuses (institution_id, name, district, school_type, boarding, is_main, is_active)
		VALUES ($1, $2, $3, COALESCE($4, 'combined'), COALESCE($5, 'day'), $6, COALESCE($7, true)) RETURNING id`,
		school, name, strings.TrimSpace(deref(in.District)), in.SchoolType, in.Boarding, main, in.IsActive).Scan(&id)
	if isUnique(err) {
		return 0, duplicate("This school already has a campus with that name.")
	}
	if err != nil {
		return 0, fmt.Errorf("add campus: %w", err)
	}
	return id, nil
}

func (h *Handler) editCampus(r *http.Request, tx pgx.Tx, school, _ int64) (int64, error) {
	id := positive(chi.URLParam(r, "id"))
	var in campusInput
	if err := decode(r, &in); err != nil {
		return 0, err
	}
	if err := in.check(); err != nil {
		return 0, err
	}
	if in.Name != nil {
		name, err := cleanName(*in.Name, "the campus", 80)
		if err != nil {
			return 0, err
		}
		in.Name = &name
	}
	if in.IsMain != nil && *in.IsMain {
		if err := clearMainCampus(r.Context(), tx, school); err != nil {
			return 0, err
		}
	}
	tag, err := tx.Exec(r.Context(), `UPDATE school_campuses SET name = COALESCE($3, name), district = COALESCE($4, district),
		  school_type = COALESCE($5, school_type), boarding = COALESCE($6, boarding), is_main = COALESCE($7, is_main),
		  is_active = COALESCE($8, is_active)
		WHERE id = $1 AND institution_id = $2`, id, school, in.Name, trimmed(in.District), in.SchoolType, in.Boarding, in.IsMain, in.IsActive)
	if isUnique(err) {
		return 0, duplicate("This school already has a campus with that name.")
	}
	if err != nil {
		return 0, fmt.Errorf("edit campus: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return 0, errNotFound
	}
	return id, nil
}

func clearMainCampus(ctx context.Context, tx pgx.Tx, school int64) error {
	if _, err := tx.Exec(ctx, `UPDATE school_campuses SET is_main = false WHERE institution_id = $1 AND is_main`, school); err != nil {
		return fmt.Errorf("clear main campus: %w", err)
	}
	return nil
}

func deref(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

func trimmed(p *string) *string {
	if p == nil {
		return nil
	}
	s := strings.TrimSpace(*p)
	return &s
}

type yearInput struct {
	Name      *string `json:"name"`
	StartDate *string `json:"start_date"`
	EndDate   *string `json:"end_date"`
	IsCurrent *bool   `json:"is_current"`
}

// span reads a start and an end date and checks the end comes after the start, within maxDays.
func span(start, end string, maxDays int, what string) (time.Time, time.Time, error) {
	s, err := day(start)
	if err != nil {
		return s, s, err
	}
	e, err := day(end)
	if err != nil {
		return s, e, err
	}
	if !e.After(s) || e.Sub(s) > time.Duration(maxDays)*24*time.Hour {
		return s, e, invalid("%s must end after it starts, within %d days.", what, maxDays)
	}
	return s, e, nil
}

func (h *Handler) addYear(r *http.Request, tx pgx.Tx, school, _ int64) (int64, error) {
	var in yearInput
	if err := decode(r, &in); err != nil {
		return 0, err
	}
	name, err := cleanName(deref(in.Name), "the academic year", 40)
	if err != nil {
		return 0, err
	}
	start, end, err := span(deref(in.StartDate), deref(in.EndDate), maxYearDays, "An academic year")
	if err != nil {
		return 0, err
	}
	current := in.IsCurrent != nil && *in.IsCurrent
	if current {
		if err := clearCurrentYear(r.Context(), tx, school); err != nil {
			return 0, err
		}
	}
	var id int64
	err = tx.QueryRow(r.Context(), `INSERT INTO school_academic_years (institution_id, name, start_date, end_date, is_current)
		VALUES ($1, $2, $3, $4, $5) RETURNING id`, school, name, start, end, current).Scan(&id)
	if isUnique(err) {
		return 0, duplicate("This school already has an academic year with that name.")
	}
	if err != nil {
		return 0, fmt.Errorf("add year: %w", err)
	}
	return id, nil
}

func (h *Handler) editYear(r *http.Request, tx pgx.Tx, school, _ int64) (int64, error) {
	ctx := r.Context()
	id := positive(chi.URLParam(r, "id"))
	var in yearInput
	if err := decode(r, &in); err != nil {
		return 0, err
	}
	var name string
	var start, end time.Time
	err := tx.QueryRow(ctx, `SELECT name, start_date, end_date FROM school_academic_years WHERE id = $1 AND institution_id = $2 FOR UPDATE`, id, school).
		Scan(&name, &start, &end)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, errNotFound
	}
	if err != nil {
		return 0, fmt.Errorf("year: %w", err)
	}
	if in.Name != nil {
		if name, err = cleanName(*in.Name, "the academic year", 40); err != nil {
			return 0, err
		}
	}
	if in.StartDate != nil || in.EndDate != nil {
		from, to := start.Format(time.DateOnly), end.Format(time.DateOnly)
		if in.StartDate != nil {
			from = *in.StartDate
		}
		if in.EndDate != nil {
			to = *in.EndDate
		}
		if start, end, err = span(from, to, maxYearDays, "An academic year"); err != nil {
			return 0, err
		}
		var outside bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM scheduling_academicterm WHERE academic_year_id = $1 AND (start_date < $2 OR end_date > $3))`,
			id, start, end).Scan(&outside); err != nil {
			return 0, fmt.Errorf("year terms: %w", err)
		}
		if outside {
			return 0, invalid("%s", "The year's dates must still cover its terms.")
		}
	}
	if in.IsCurrent != nil && *in.IsCurrent {
		if err := clearCurrentYear(ctx, tx, school); err != nil {
			return 0, err
		}
	}
	_, err = tx.Exec(ctx, `UPDATE school_academic_years SET name = $2, start_date = $3, end_date = $4, is_current = COALESCE($5, is_current) WHERE id = $1`,
		id, name, start, end, in.IsCurrent)
	if isUnique(err) {
		return 0, duplicate("This school already has an academic year with that name.")
	}
	if err != nil {
		return 0, fmt.Errorf("edit year: %w", err)
	}
	return id, nil
}

// clearCurrentYear ends the current year's turn. Its terms, report cards and ledger periods are not touched.
func clearCurrentYear(ctx context.Context, tx pgx.Tx, school int64) error {
	if _, err := tx.Exec(ctx, `UPDATE school_academic_years SET is_current = false WHERE institution_id = $1 AND is_current`, school); err != nil {
		return fmt.Errorf("clear current year: %w", err)
	}
	return nil
}

type breakInput struct {
	Name      string `json:"name"`
	StartDate string `json:"start_date"`
	EndDate   string `json:"end_date"`
}

type termInput struct {
	Name      *string       `json:"name"`
	YearID    *int64        `json:"year_id"`
	StartDate *string       `json:"start_date"`
	EndDate   *string       `json:"end_date"`
	IsCurrent *bool         `json:"is_current"`
	Breaks    *[]breakInput `json:"breaks"`
}

// term is a term as it will be saved.
type termRow struct {
	id, year   int64
	name       string
	start, end time.Time
	running    bool
	closed     bool
}

// checkTerm checks a term sits inside its year, which must be the school's, and shares no day with another term.
func checkTerm(ctx context.Context, tx pgx.Tx, school int64, t termRow) error {
	var from, to time.Time
	err := tx.QueryRow(ctx, `SELECT start_date, end_date FROM school_academic_years WHERE id = $1 AND institution_id = $2`, t.year, school).Scan(&from, &to)
	if errors.Is(err, pgx.ErrNoRows) {
		return invalid("%s", "Choose one of the school's academic years.")
	}
	if err != nil {
		return fmt.Errorf("term year: %w", err)
	}
	if t.start.Before(from) || t.end.After(to) {
		return invalid("A term sits inside its academic year (%s to %s). Change the year's dates first.", from.Format(time.DateOnly), to.Format(time.DateOnly))
	}
	other, err := schoolterm.Overlap(ctx, tx, school, t.id, t.start, t.end)
	if err != nil {
		return err
	}
	if other != "" {
		return invalid("%s already covers some of those days. A school runs one term at a time.", other)
	}
	return nil
}

// saveBreaks replaces a term's holiday breaks; each must sit inside the term.
func saveBreaks(ctx context.Context, tx pgx.Tx, t termRow, breaks []breakInput) error {
	if len(breaks) > maxBreaks {
		return invalid("A term has up to %d breaks.", maxBreaks)
	}
	if _, err := tx.Exec(ctx, clearTermBreaks, t.id); err != nil {
		return fmt.Errorf("clear breaks: %w", err)
	}
	for _, b := range breaks {
		name, err := cleanName(b.Name, "the break", 80)
		if err != nil {
			return err
		}
		start, err := day(b.StartDate)
		if err != nil {
			return err
		}
		end, err := day(b.EndDate)
		if err != nil {
			return err
		}
		if end.Before(start) || start.Before(t.start) || end.After(t.end) {
			return invalid("%s must sit inside the term's dates.", name)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO school_term_breaks (term_id, name, start_date, end_date) VALUES ($1, $2, $3, $4)`, t.id, name, start, end); err != nil {
			return fmt.Errorf("add break: %w", err)
		}
	}
	return nil
}

// makeCurrent makes a term the school's running term, and its year the current year.
func makeCurrent(ctx context.Context, tx pgx.Tx, school int64, t termRow) error {
	if _, err := tx.Exec(ctx, `UPDATE scheduling_academicterm SET is_active = (id = $2) WHERE institution_id = $1 AND (is_active OR id = $2)`, school, t.id); err != nil {
		return fmt.Errorf("make term current: %w", err)
	}
	if err := clearCurrentYear(ctx, tx, school); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE school_academic_years SET is_current = true WHERE id = $1 AND institution_id = $2`, t.year, school); err != nil {
		return fmt.Errorf("make year current: %w", err)
	}
	return nil
}

func (h *Handler) addTerm(r *http.Request, tx pgx.Tx, school, _ int64) (int64, error) {
	ctx := r.Context()
	var in termInput
	if err := decode(r, &in); err != nil {
		return 0, err
	}
	name, err := cleanName(deref(in.Name), "the term", 100)
	if err != nil {
		return 0, err
	}
	t := termRow{name: name}
	if in.YearID != nil {
		t.year = *in.YearID
	}
	if t.start, t.end, err = span(deref(in.StartDate), deref(in.EndDate), maxTermDays, "A term"); err != nil {
		return 0, err
	}
	if err := checkTerm(ctx, tx, school, t); err != nil {
		return 0, err
	}
	err = tx.QueryRow(ctx, `INSERT INTO scheduling_academicterm (institution_id, name, start_date, end_date, is_active, academic_year_id)
		VALUES ($1, $2, $3, $4, false, $5) RETURNING id`, school, t.name, t.start, t.end, t.year).Scan(&t.id)
	if isUnique(err) {
		return 0, duplicate("This school already has a term with that name.")
	}
	if err != nil {
		return 0, fmt.Errorf("add term: %w", err)
	}
	if in.Breaks != nil {
		if err := saveBreaks(ctx, tx, t, *in.Breaks); err != nil {
			return 0, err
		}
	}
	current := in.IsCurrent != nil && *in.IsCurrent
	if !current {
		// A school whose last term is closed, with none to follow it, was waiting for this one.
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM scheduling_academicterm WHERE institution_id = $1 AND is_active AND closed_at IS NOT NULL AND start_date < $2)`,
			school, t.start).Scan(&current); err != nil {
			return 0, fmt.Errorf("the term that is running: %w", err)
		}
	}
	if current {
		if err := makeCurrent(ctx, tx, school, t); err != nil {
			return 0, err
		}
	}
	return t.id, nil
}

func (h *Handler) editTerm(r *http.Request, tx pgx.Tx, school, _ int64) (int64, error) {
	ctx := r.Context()
	var in termInput
	if err := decode(r, &in); err != nil {
		return 0, err
	}
	t, err := findTerm(ctx, tx, school, positive(chi.URLParam(r, "id")), " FOR UPDATE")
	if err != nil {
		return 0, err
	}
	if t.closed {
		return 0, refusal{http.StatusConflict, "term_closed", t.name + " is closed, so it can't be changed."}
	}
	if in.Name != nil {
		if t.name, err = cleanName(*in.Name, "the term", 100); err != nil {
			return 0, err
		}
	}
	if in.YearID != nil {
		t.year = *in.YearID
	}
	if in.StartDate != nil || in.EndDate != nil {
		from, to := t.start.Format(time.DateOnly), t.end.Format(time.DateOnly)
		if in.StartDate != nil {
			from = *in.StartDate
		}
		if in.EndDate != nil {
			to = *in.EndDate
		}
		if t.start, t.end, err = span(from, to, maxTermDays, "A term"); err != nil {
			return 0, err
		}
	}
	if in.YearID != nil || in.StartDate != nil || in.EndDate != nil {
		if err := checkTerm(ctx, tx, school, t); err != nil {
			return 0, err
		}
	}
	_, err = tx.Exec(ctx, `UPDATE scheduling_academicterm SET name = $2, start_date = $3, end_date = $4, academic_year_id = NULLIF($5, 0) WHERE id = $1`,
		t.id, t.name, t.start, t.end, t.year)
	if isUnique(err) {
		return 0, duplicate("This school already has a term with that name.")
	}
	if err != nil {
		return 0, fmt.Errorf("edit term: %w", err)
	}
	if in.Breaks != nil {
		if err := saveBreaks(ctx, tx, t, *in.Breaks); err != nil {
			return 0, err
		}
	} else if in.StartDate != nil || in.EndDate != nil {
		var outside bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM school_term_breaks WHERE term_id = $1 AND (start_date < $2 OR end_date > $3))`,
			t.id, t.start, t.end).Scan(&outside); err != nil {
			return 0, fmt.Errorf("term breaks: %w", err)
		}
		if outside {
			return 0, invalid("%s", "The term's dates must still cover its breaks.")
		}
	}
	if in.IsCurrent != nil && *in.IsCurrent {
		if t.year == 0 {
			return 0, invalid("%s", "Give the term an academic year before making it the running term.")
		}
		if err := makeCurrent(ctx, tx, school, t); err != nil {
			return 0, err
		}
	}
	return t.id, nil
}
