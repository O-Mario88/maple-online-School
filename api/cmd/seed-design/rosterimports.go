package main

// The Roster Manager's sample (school admin › Rosters): the file being imported, open at Kampala Hill School, with
// the rows the design shows; the rest of its 320 rows are counted by status, brought forward, as Maple holds no copy
// of them. The learner the design calls a duplicate is already at the school with the same birthday, which is the
// evidence the API reads. The school's finished imports are stored as done.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/rosterimport"
)

const rosterSchool = "Kampala Hill School"

type rosterExport struct {
	Roster struct {
		File struct {
			Name string `json:"name"`
			Size string `json:"size"`
			Rows int    `json:"rows"`
		} `json:"file"`
		Mapping [][2]string `json:"mapping"`
		Summary struct {
			Total      int `json:"total"`
			Ready      int `json:"ready"`
			Review     int `json:"review"`
			Duplicates int `json:"duplicates"`
			Missing    int `json:"missing"`
		} `json:"summary"`
		Rows   []rosterSampleRow `json:"rows"`
		Recent []struct {
			Name   string `json:"name"`
			When   string `json:"when"`
			Status string `json:"status"`
			Detail string `json:"detail"`
		} `json:"recent"`
	} `json:"roster"`
}

// rosterSampleRow is a row as the design shows it.
type rosterSampleRow struct {
	N      int    `json:"n"`
	First  string `json:"first"`
	Last   string `json:"last"`
	Cls    string `json:"cls"`
	Dob    string `json:"dob"`
	Gender string `json:"gender"`
	Phone  string `json:"phone"`
	Email  string `json:"email"`
	Status string `json:"status"`
}

type rosterDuplicate struct{ name, birth string }

type rosterDone struct {
	file             string
	done             time.Time
	imported, errors int
}

type rosterSeed struct {
	file                            string
	bytes                           int64
	total                           int
	columns, mapping                []string
	rows                            [][]string
	bfReady, bfReview, bfDuplicates int
	duplicates                      []rosterDuplicate
	recent                          []rosterDone
}

// The design's statuses, and what the API calls them.
var rosterStatuses = map[string]string{
	"Ready": rosterimport.StatusReady, "Missing email": rosterimport.StatusNoEmail, "Duplicate": rosterimport.StatusDuplicate,
}

var (
	kilobytes = regexp.MustCompile(`^([\d,]+) KB$`)
	counted   = regexp.MustCompile(`^(\d+) (records?|errors?)$`)
)

func rosterFromExport(pages pagesExport, now time.Time) (rosterSeed, error) {
	raw := pages.Pages["schoolAdmin"]
	if len(raw) == 0 {
		return rosterSeed{}, errors.New("the export has no school admin samples")
	}
	var x rosterExport
	if err := json.Unmarshal(raw, &x); err != nil {
		return rosterSeed{}, fmt.Errorf("roster: %w", err)
	}
	r := x.Roster
	m := kilobytes.FindStringSubmatch(r.File.Size)
	if m == nil {
		return rosterSeed{}, fmt.Errorf("roster file size %q", r.File.Size)
	}
	kb, _ := strconv.ParseInt(strings.ReplaceAll(m[1], ",", ""), 10, 64)
	s := rosterSeed{file: r.File.Name, bytes: kb * 1024, total: r.Summary.Total}
	if r.File.Rows != r.Summary.Total {
		return s, fmt.Errorf("roster file has %d rows but its summary %d", r.File.Rows, r.Summary.Total)
	}
	for _, pair := range r.Mapping {
		s.columns = append(s.columns, pair[0])
		s.mapping = append(s.mapping, pair[1])
	}
	if !slices.Equal(rosterimport.DetectMapping(s.columns), s.mapping) {
		return s, fmt.Errorf("maple would match the roster's columns %v as %v, not %v", s.columns, rosterimport.DetectMapping(s.columns), s.mapping)
	}
	held, err := s.readRows(r.Rows)
	if err != nil {
		return s, err
	}
	sum := r.Summary
	s.bfReady = sum.Ready - held[rosterimport.StatusReady]
	s.bfReview = sum.Review - held[rosterimport.StatusNoEmail]
	s.bfDuplicates = sum.Duplicates - held[rosterimport.StatusDuplicate]
	if s.bfReady < 0 || s.bfReview < 0 || s.bfDuplicates < 0 || sum.Missing != 0 {
		return s, fmt.Errorf("the roster's summary %+v doesn't cover the rows it shows", sum)
	}
	if sum.Ready+sum.Review+sum.Duplicates+sum.Missing != sum.Total {
		return s, fmt.Errorf("the roster's summary %+v doesn't add up", sum)
	}
	for _, d := range r.Recent {
		item, err := rosterFinished(d.Name, d.When, d.Status, d.Detail, now)
		if err != nil {
			return s, err
		}
		s.recent = append(s.recent, item)
	}
	return s, nil
}

// readRows keeps the sample's rows as the file had them, checking Maple reads each with the design's status; it
// counts them by status.
func (s *rosterSeed) readRows(rows []rosterSampleRow) (map[string]int, error) {
	held := map[string]int{}
	for i, row := range rows {
		if row.N != i+1 {
			return nil, fmt.Errorf("roster row %d is numbered %d", i+1, row.N)
		}
		raw, err := rosterRow(s.columns, map[string]string{"First Name": row.First, "Last Name": row.Last, "Date of Birth": row.Dob,
			"Gender": row.Gender, "Class": row.Cls, "Parent Phone": row.Phone, "Parent Email": row.Email})
		if err != nil {
			return nil, err
		}
		want, ok := rosterStatuses[row.Status]
		if !ok {
			return nil, fmt.Errorf("roster row %d: status %q", row.N, row.Status)
		}
		p := rosterimport.PersonFrom(s.mapping, raw, nil)
		problems := p.Problems(rosterimport.AudienceStudents, rosterimport.ClassNames{}, time.Now())
		if got := p.Status(want == rosterimport.StatusDuplicate, problems); got != want {
			return nil, fmt.Errorf("roster row %d is %q in the design but Maple reads it as %q", row.N, want, got)
		}
		if want == rosterimport.StatusDuplicate {
			s.duplicates = append(s.duplicates, rosterDuplicate{p.FullName(), p.Birth})
		}
		held[want]++
		s.rows = append(s.rows, raw)
	}
	return held, nil
}

// rosterRow is the row as the file has it, its values in the order of its columns.
func rosterRow(columns []string, values map[string]string) ([]string, error) {
	out := make([]string, 0, len(columns))
	for _, c := range columns {
		v, ok := values[c]
		if !ok {
			return nil, fmt.Errorf("roster column %q has no value in the sample rows", c)
		}
		out = append(out, v)
	}
	return out, nil
}

// rosterFinished is one of the school's finished imports: "120 records" imported, or "3 errors".
func rosterFinished(name, when, status, detail string, now time.Time) (rosterDone, error) {
	done, err := rosterWhen(when, now)
	if err != nil {
		return rosterDone{}, err
	}
	c := counted.FindStringSubmatch(detail)
	if c == nil {
		return rosterDone{}, fmt.Errorf("recent import %q: detail %q", name, detail)
	}
	n, _ := strconv.Atoi(c[1])
	item := rosterDone{file: name, done: done}
	if strings.HasPrefix(c[2], "error") {
		item.errors = n
	} else {
		item.imported = n
	}
	if (item.errors > 0) != strings.Contains(status, "with errors") {
		return rosterDone{}, fmt.Errorf("recent import %q is %q but has %d errors", name, status, item.errors)
	}
	return item, nil
}

// rosterWhen reads "Today, 10:24 AM" or "Oct 25, 2026" (at noon) in Kampala.
func rosterWhen(when string, now time.Time) (time.Time, error) {
	if clock, ok := strings.CutPrefix(when, "Today, "); ok {
		t, err := time.ParseInLocation("3:04 PM", clock, eat)
		if err != nil {
			return time.Time{}, fmt.Errorf("recent import time %q: %w", when, err)
		}
		today := now.In(eat)
		return time.Date(today.Year(), today.Month(), today.Day(), t.Hour(), t.Minute(), 0, 0, eat), nil
	}
	d, err := time.ParseInLocation("Jan 2, 2006", when, eat)
	if err != nil {
		return time.Time{}, fmt.Errorf("recent import date %q: %w", when, err)
	}
	return d.Add(12 * time.Hour), nil
}

// seedRosterImports stores the sample import and the school's finished ones; it returns the rows shown.
func seedRosterImports(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, adminEmail string, now time.Time) (int, error) {
	r, err := rosterFromExport(pages, now)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var school, admin int64
		if err := tx.QueryRow(ctx, `SELECT id FROM institutions_institution WHERE name = $1 ORDER BY id LIMIT 1`, rosterSchool).Scan(&school); err != nil {
			return fmt.Errorf("find %s: %w", rosterSchool, err)
		}
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, adminEmail).Scan(&admin); err != nil {
			return fmt.Errorf("find the school admin: %w", err)
		}
		for _, d := range r.duplicates {
			if err := markRosterDuplicate(ctx, tx, school, d); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(ctx, `DELETE FROM roster_imports WHERE school_id = $1`, school); err != nil {
			return fmt.Errorf("clear the roster imports: %w", err)
		}
		if err := storeOpenRoster(ctx, tx, school, admin, r, now); err != nil {
			return err
		}
		for _, d := range r.recent {
			if _, err := tx.Exec(ctx, `
				INSERT INTO roster_imports (school_id, audience, file_name, columns, detected, mapping, total_rows, status,
				  imported_count, error_count, created_by, created_at, completed_at)
				VALUES ($1, 'students', $2, '[]', '[]', '[]', $3, 'completed', $4, $5, $6, $7, $7)`,
				school, d.file, d.imported+d.errors, d.imported, d.errors, admin, d.done); err != nil {
				return fmt.Errorf("finished import %q: %w", d.file, err)
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(r.rows), nil
}

// markRosterDuplicate gives the learner already at the school the birthday the roster has for them.
func markRosterDuplicate(ctx context.Context, tx pgx.Tx, school int64, d rosterDuplicate) error {
	tag, err := tx.Exec(ctx, `
		UPDATE accounts_user u SET date_of_birth = $3
		WHERE lower(u.full_name) = lower($2) AND EXISTS (
		  SELECT 1 FROM institutions_institutionmembership m
		  WHERE m.institution_id = $1 AND m.user_id = u.id AND m.role = 'student' AND m.status = 'active')`, school, d.name, d.birth)
	if err != nil {
		return fmt.Errorf("birthday of %s: %w", d.name, err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("the roster calls %s a duplicate, but they are not a learner at %s", d.name, rosterSchool)
	}
	return nil
}

func storeOpenRoster(ctx context.Context, tx pgx.Tx, school, admin int64, r rosterSeed, now time.Time) error {
	columns, err := json.Marshal(r.columns)
	if err != nil {
		return fmt.Errorf("roster columns: %w", err)
	}
	mapping, err := json.Marshal(r.mapping)
	if err != nil {
		return fmt.Errorf("roster mapping: %w", err)
	}
	var id int64
	if err := tx.QueryRow(ctx, `
		INSERT INTO roster_imports (school_id, audience, file_name, file_bytes, columns, detected, mapping, total_rows,
		  bf_ready, bf_review, bf_duplicates, created_by, created_at)
		VALUES ($1, 'students', $2, $3, $4, $5, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
		school, r.file, r.bytes, columns, mapping, r.total, r.bfReady, r.bfReview, r.bfDuplicates, admin, now).Scan(&id); err != nil {
		return fmt.Errorf("the open import: %w", err)
	}
	for i, row := range r.rows {
		raw, err := json.Marshal(row)
		if err != nil {
			return fmt.Errorf("roster row %d: %w", i+1, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO roster_import_rows (import_id, n, raw) VALUES ($1, $2, $3)`, id, i+1, raw); err != nil {
			return fmt.Errorf("roster row %d: %w", i+1, err)
		}
	}
	return nil
}
