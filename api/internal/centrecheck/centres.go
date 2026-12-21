package centrecheck

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const maxBoardRef = 60

// Venue is where candidates sit.
type Venue struct {
	Code     string `json:"code"`
	Name     string `json:"name"`
	Kind     string `json:"kind"`
	Hall     string `json:"hall"`
	Address  string `json:"address"`
	Places   int    `json:"places"`
	Verified bool   `json:"verified"`
}

// Certificate is what the centre's registration certificate says, as someone at Maple read it.
type Certificate struct {
	Ref   string `json:"ref"`
	From  string `json:"valid_from"`
	Until string `json:"valid_until"`
}

// Checked is who read the certificate and the documents, and when.
type Checked struct {
	By string    `json:"by"`
	At time.Time `json:"at"`
}

// Document is one of the files the sitting asks its centres for.
type Document struct {
	ID    int64  `json:"id"`
	Key   string `json:"key"`
	Label string `json:"label"`
	File
	Status string `json:"status"`
}

// Centre is an examination centre as its school sent it for a sitting.
type Centre struct {
	ID           int64  `json:"id"`
	School       School `json:"school"`
	Sent         Sent   `json:"sent"`
	CentreNumber string `json:"centre_number"`
	// Verified is whether Maple has approved the centre before.
	Verified bool    `json:"verified"`
	External bool    `json:"external"`
	Exam     string  `json:"exam"`
	Year     int     `json:"year"`
	Board    string  `json:"board"`
	StartsOn *string `json:"starts_on"`
	EndsOn   *string `json:"ends_on"`
	Venues   []Venue `json:"venues"`
	// InspectionAt is the time the school proposes.
	InspectionAt *time.Time   `json:"inspection_at"`
	Certificate  *Certificate `json:"certificate"`
	Checked      *Checked     `json:"checked"`
	Documents    []Document   `json:"documents"`
	Rounds       []Round      `json:"rounds"`
}

// centreRow is a submission before what hangs on it is read.
type centreRow struct {
	centre         Centre
	school, sender int64
	at             time.Time
}

func (h *Handler) loadCentres(ctx context.Context, tx pgx.Tx) ([]Centre, error) {
	rows, err := tx.Query(ctx, `SELECT s.id, s.school_id, s.submitted_by, s.submitted_at,
		       COALESCE(c.centre_number, (SELECT code FROM exam_sitting_centres v WHERE v.school_id = s.school_id AND v.kind = 'main'), ''),
		       c.verified_at IS NOT NULL, c.external, s.exam_code, s.exam_year::int, t.board, to_char(q.exams_start_on, 'YYYY-MM-DD'),
		       (SELECT to_char(max(p.sits_on), 'YYYY-MM-DD') FROM national_exam_papers p WHERE p.exam_code = s.exam_code AND p.exam_year = s.exam_year),
		       (SELECT starts_at FROM exam_centre_visits v WHERE v.school_id = s.school_id AND v.exam_code = s.exam_code AND v.exam_year = s.exam_year AND v.kind = 'inspection'),
		       COALESCE(NULLIF(s.board_ref, ''), c.board_ref), to_char(COALESCE(s.valid_from, c.valid_from), 'YYYY-MM-DD'), to_char(COALESCE(s.valid_until, c.valid_until), 'YYYY-MM-DD'),
		       s.checked_at, COALESCE(k.full_name, '')
		FROM exam_centre_submissions s JOIN network_exam_centres c USING (school_id) JOIN national_exam_types t ON t.code = s.exam_code
		LEFT JOIN national_exam_requirements q ON q.exam_code = s.exam_code AND q.exam_year = s.exam_year AND q.candidate_category = 'private' AND q.active
		LEFT JOIN accounts_user k ON k.id = s.checked_by
		WHERE s.status = 'submitted' ORDER BY s.submitted_at, s.id LIMIT $1`, queueLimit)
	if err != nil {
		return nil, fmt.Errorf("the centres: %w", err)
	}
	list, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (centreRow, error) {
		var x centreRow
		var ref, checker string
		var from, until *string
		var checked *time.Time
		c := &x.centre
		err := row.Scan(&c.ID, &x.school, &x.sender, &x.at, &c.CentreNumber, &c.Verified, &c.External, &c.Exam, &c.Year, &c.Board, &c.StartsOn, &c.EndsOn, &c.InspectionAt,
			&ref, &from, &until, &checked, &checker)
		if from != nil && until != nil {
			c.Certificate = &Certificate{Ref: ref, From: *from, Until: *until}
		}
		if checked != nil {
			c.Checked = &Checked{By: checker, At: *checked}
		}
		return x, err
	})
	if err != nil {
		return nil, fmt.Errorf("the centres: %w", err)
	}
	out := make([]Centre, 0, len(list))
	for _, x := range list {
		c := x.centre
		if c.School, c.Sent, err = schoolOf(ctx, tx, x.school, x.sender, x.at); err != nil {
			return nil, err
		}
		if err := c.loadParts(ctx, tx); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, nil
}

func (c *Centre) loadParts(ctx context.Context, tx pgx.Tx) error {
	// A venue added since it was sent isn't part of it, so it is neither shown nor verified with it.
	rows, err := tx.Query(ctx, `SELECT v.code, v.name, v.kind, v.hall, v.address, COALESCE(p.places, 0), v.verified_at IS NOT NULL
		FROM exam_sitting_centres v LEFT JOIN exam_offer_venues p ON p.sitting_centre_id = v.id AND p.exam_code = $2 AND p.exam_year = $3
		WHERE v.school_id = $1 AND (v.verified_at IS NOT NULL OR v.created_at <= $4) ORDER BY v.kind <> 'main', v.code`, c.School.ID, c.Exam, c.Year, c.Sent.At)
	if err != nil {
		return fmt.Errorf("its venues: %w", err)
	}
	if c.Venues, err = pgx.AppendRows([]Venue{}, rows, pgx.RowToStructByPos[Venue]); err != nil {
		return fmt.Errorf("its venues: %w", err)
	}
	// The files come in the order the sitting asks for them.
	rows, err = tx.Query(ctx, `SELECT d.id, d.doc_key, COALESCE(q.label, d.doc_key), d.file_name, d.mime_type, d.size_bytes, d.status
		FROM exam_centre_documents d LEFT JOIN LATERAL (SELECT x.value->>'label' AS label, x.ordinality FROM national_exam_requirements r, jsonb_array_elements(r.centre_documents) WITH ORDINALITY x
		  WHERE r.exam_code = d.exam_code AND r.exam_year = d.exam_year AND r.candidate_category = 'private' AND r.active AND x.value->>'key' = d.doc_key) q ON true
		WHERE d.school_id = $1 AND d.exam_code = $2 AND d.exam_year = $3 AND d.status <> 'replaced' ORDER BY d.doc_key <> 'certificate', q.ordinality NULLS LAST, d.id`, c.School.ID, c.Exam, c.Year)
	if err != nil {
		return fmt.Errorf("its documents: %w", err)
	}
	if c.Documents, err = pgx.AppendRows([]Document{}, rows, func(row pgx.CollectableRow) (Document, error) {
		var d Document
		err := row.Scan(&d.ID, &d.Key, &d.Label, &d.Name, &d.Type, &d.Size, &d.Status)
		d.URL = fmt.Sprintf(basePath+"centres/%d/documents/%d/file/", c.ID, d.ID)
		return d, err
	}); err != nil {
		return fmt.Errorf("its documents: %w", err)
	}
	c.Rounds, err = roundsOf(ctx, tx, `SELECT x.status, x.note, x.submitted_at, x.decided_at, COALESCE(u.full_name, '') FROM exam_centre_submissions x
		LEFT JOIN accounts_user u ON u.id = x.decided_by WHERE x.school_id = $1 AND x.exam_code = $2 AND x.exam_year = $3 AND x.status <> 'submitted' ORDER BY x.id DESC LIMIT 5`,
		c.School.ID, c.Exam, c.Year)
	return err
}

// held is a waiting submission, kept from anyone else while it is decided.
type held struct {
	school, id int64
	exam       string
	year       int
	checked    bool
	startsOn   time.Time
}

func holdCentre(ctx context.Context, tx pgx.Tx, id int64) (held, error) {
	x := held{id: id}
	err := tx.QueryRow(ctx, `SELECT s.school_id, s.exam_code, s.exam_year::int, s.checked_at IS NOT NULL, COALESCE(q.exams_start_on, q.closes_on, make_date(s.exam_year::int, 1, 1))
		FROM exam_centre_submissions s JOIN network_exam_centres c USING (school_id)
		LEFT JOIN national_exam_requirements q ON q.exam_code = s.exam_code AND q.exam_year = s.exam_year AND q.candidate_category = 'private' AND q.active
		WHERE s.id = $1 AND s.status = 'submitted' FOR UPDATE OF s, c`, id).Scan(&x.school, &x.exam, &x.year, &x.checked, &x.startsOn)
	if errors.Is(err, pgx.ErrNoRows) {
		return x, errDecided
	}
	if err != nil {
		return x, fmt.Errorf("the submission: %w", err)
	}
	return x, nil
}

// checkCentre is the initial check: the documents were read, and this is what the certificate says.
func (h *Handler) checkCentre(w http.ResponseWriter, r *http.Request) {
	var in struct {
		BoardRef string `json:"board_ref"`
		From     string `json:"valid_from"`
		Until    string `json:"valid_until"`
	}
	h.decide(w, r, "check", &in, func(ctx context.Context, tx pgx.Tx, id, by int64) error {
		ref, from, until := strings.TrimSpace(in.BoardRef), day(in.From), day(in.Until)
		switch {
		case ref == "" || utf8.RuneCountInString(ref) > maxBoardRef:
			return invalid("Give the board's reference as the certificate has it.")
		case from == nil || until == nil || !until.After(*from):
			return invalid("Give the first and last day the certificate is valid.")
		}
		x, err := holdCentre(ctx, tx, id)
		if err != nil {
			return err
		}
		if x.startsOn.Before(*from) || x.startsOn.After(*until) {
			return conflict("not_valid", fmt.Sprintf("That certificate isn't valid on %s, when the %s %d papers start. Request a correction instead.", x.startsOn.Format("2 January 2006"), x.exam, x.year))
		}
		if _, err := tx.Exec(ctx, `UPDATE exam_centre_submissions SET board_ref = $2, valid_from = $3, valid_until = $4, checked_by = $5, checked_at = now() WHERE id = $1`, id, ref, from, until, by); err != nil {
			return fmt.Errorf("the check: %w", err)
		}
		if _, err := tx.Exec(ctx, `UPDATE exam_centre_documents SET status = 'accepted', review_note = '', reviewed_by = $4
			WHERE school_id = $1 AND exam_code = $2 AND exam_year = $3 AND status = 'pending'`, x.school, x.exam, x.year, by); err != nil {
			return fmt.Errorf("the documents: %w", err)
		}
		return nil
	})
}

// approveCentre verifies the centre and its venues, on the certificate the check recorded.
func (h *Handler) approveCentre(w http.ResponseWriter, r *http.Request) {
	h.decide(w, r, "approve centre", nil, func(ctx context.Context, tx pgx.Tx, id, by int64) error {
		x, err := holdCentre(ctx, tx, id)
		if err != nil {
			return err
		}
		if !x.checked {
			return conflict("not_checked", "Complete the initial check first: read the documents and record what the certificate says.")
		}
		for _, step := range []struct {
			what, sql string
			args      []any
		}{
			{"the centre", `UPDATE network_exam_centres c SET verified_at = COALESCE(c.verified_at, now()), verified_by = COALESCE(c.verified_by, $2),
				centre_number = COALESCE(c.centre_number, (SELECT code FROM exam_sitting_centres v WHERE v.school_id = c.school_id AND v.kind = 'main')),
				board_ref = s.board_ref, valid_from = s.valid_from, valid_until = s.valid_until
				FROM exam_centre_submissions s WHERE s.id = $1 AND c.school_id = s.school_id`, []any{id, by}},
			{"its venues", `UPDATE exam_sitting_centres v SET verified_at = now(), verified_by = $2
				FROM exam_centre_submissions s WHERE s.id = $1 AND v.school_id = s.school_id AND v.verified_at IS NULL AND v.created_at <= s.submitted_at`, []any{id, by}},
			{"the submission", `UPDATE exam_centre_submissions SET status = 'approved', decided_by = $2, decided_at = now() WHERE id = $1`, []any{id, by}},
		} {
			if _, err := tx.Exec(ctx, step.sql, step.args...); err != nil {
				return fmt.Errorf("approve %s: %w", step.what, err)
			}
		}
		return tell(ctx, tx, x.school, "Maple verified your exam centre", fmt.Sprintf("Your centre and its sitting centres are verified for %s %d.", x.exam, x.year), centreLink)
	})
}

// returnCentre asks the school for a correction, naming the documents to replace.
func (h *Handler) returnCentre(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Note      string  `json:"note"`
		Documents []int64 `json:"documents"`
	}
	h.decide(w, r, "return centre", &in, func(ctx context.Context, tx pgx.Tx, id, by int64) error {
		note, err := noteOf(in.Note)
		if err != nil {
			return err
		}
		x, err := holdCentre(ctx, tx, id)
		if err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, `UPDATE exam_centre_documents SET status = 'rejected', review_note = $5, reviewed_by = $6
			WHERE id = ANY($1) AND school_id = $2 AND exam_code = $3 AND exam_year = $4 AND status <> 'replaced'`, in.Documents, x.school, x.exam, x.year, note, by)
		if err != nil {
			return fmt.Errorf("the documents: %w", err)
		}
		if tag.RowsAffected() != int64(len(in.Documents)) {
			return invalid("Choose from the documents this centre sent.")
		}
		if _, err := tx.Exec(ctx, `UPDATE exam_centre_submissions SET status = 'returned', note = $2, decided_by = $3, decided_at = now() WHERE id = $1`, id, note, by); err != nil {
			return fmt.Errorf("return: %w", err)
		}
		return tell(ctx, tx, x.school, "Maple needs a correction to your exam centre", note, centreLink)
	})
}

// centreFile opens a document of a centre that is waiting for Maple.
func (h *Handler) centreFile(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	doc, _ := strconv.ParseInt(chi.URLParam(r, "doc"), 10, 64)
	var blob, mime, name string
	err := h.pool.QueryRow(r.Context(), `SELECT d.blob_key, d.mime_type, d.file_name FROM exam_centre_documents d
		JOIN exam_centre_submissions s ON s.school_id = d.school_id AND s.exam_code = d.exam_code AND s.exam_year = d.exam_year
		WHERE s.id = $1 AND d.id = $2 AND s.status = 'submitted'`, id, doc).Scan(&blob, &mime, &name)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That document wasn't found.")
		return
	}
	if err != nil {
		answer(w, "document", err)
		return
	}
	data, err := h.blobs.Get(r.Context(), blob)
	if err != nil {
		answer(w, "document", err)
		return
	}
	w.Header().Set("Content-Type", mime)
	w.Header().Set("Content-Disposition", "attachment; filename="+strconv.Quote(name))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = w.Write(data)
}
