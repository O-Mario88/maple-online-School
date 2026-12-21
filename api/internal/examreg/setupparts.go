package examreg

// The parts of an examination centre's setup its school changes: venues, documents and proposed inspection dates.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	maxVenueText    = 200
	uniqueViolation = "23505"
)

var venueCode = regexp.MustCompile(`^[A-Z0-9/-]{2,16}$`)

// venueIn is a sitting venue and the places it takes in the sitting. Left-out details stay as they are.
type venueIn struct {
	sitting
	Code    *string `json:"code"`
	Name    *string `json:"name"`
	Kind    string  `json:"kind"`
	Hall    *string `json:"hall"`
	Address *string `json:"address"`
	Places  int     `json:"places"`
}

func (in *venueIn) check() error {
	for _, p := range []*string{in.Code, in.Name, in.Hall, in.Address} {
		if p == nil {
			continue
		}
		*p = strings.TrimSpace(*p)
		if len(*p) > maxVenueText {
			return bad("That is too long.")
		}
	}
	if in.Code != nil {
		*in.Code = strings.ToUpper(*in.Code)
		if !venueCode.MatchString(*in.Code) {
			return bad("Give the board's code for the sitting centre, such as U0422.")
		}
	}
	if in.Name != nil && *in.Name == "" {
		return bad("Give the sitting centre's name.")
	}
	if in.Places < 0 {
		return bad("Places can't be less than none.")
	}
	return nil
}

// venueProblem turns a repeated board code into words the school can act on.
func venueProblem(err error) error {
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == uniqueViolation {
		return conflict("That code already belongs to a sitting centre.")
	}
	return fmt.Errorf("venue: %w", err)
}

// addVenue adds a sitting venue, which candidates see once Maple has verified it.
func (h *Handler) addVenue(w http.ResponseWriter, r *http.Request) {
	u, school, ok := h.staff(w, r)
	var in venueIn
	if !ok || !decode(w, r, &in) {
		return
	}
	if err := in.check(); err != nil {
		fail(w, r, err)
		return
	}
	if in.Code == nil || in.Name == nil || (in.Kind != "main" && in.Kind != "annex") {
		fail(w, r, bad("Give the sitting centre's name, the board's code and whether it is the main centre or an annex."))
		return
	}
	ctx := r.Context()
	var id int64
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if err := lockSetup(ctx, tx, school, &in.sitting, true); err != nil {
			return err
		}
		var second bool
		if err := tx.QueryRow(ctx, `SELECT $2 = 'main' AND EXISTS (SELECT 1 FROM exam_sitting_centres WHERE school_id = $1 AND kind = 'main')`, school, in.Kind).Scan(&second); err != nil {
			return fmt.Errorf("main venue: %w", err)
		}
		if second {
			return conflict("Your centre has its main sitting centre. Add this one as an annex.")
		}
		if err := tx.QueryRow(ctx, `INSERT INTO exam_sitting_centres (school_id, code, name, kind, hall, address, capacity, created_by)
			VALUES ($1, $2, $3, $4, COALESCE($5, ''), COALESCE($6, ''), $7, $8) RETURNING id`,
			school, in.Code, in.Name, in.Kind, in.Hall, in.Address, in.Places, u.ID).Scan(&id); err != nil {
			return venueProblem(err)
		}
		return sharePlaces(ctx, tx, school, id, in)
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id})
}

// setVenue changes a venue's places in the sitting, and its details while Maple hasn't verified them.
func (h *Handler) setVenue(w http.ResponseWriter, r *http.Request) {
	_, school, ok := h.staff(w, r)
	var in venueIn
	if !ok || !decode(w, r, &in) {
		return
	}
	if err := in.check(); err != nil {
		fail(w, r, err)
		return
	}
	details := in.Code != nil || in.Name != nil || in.Hall != nil || in.Address != nil
	ctx, venue := r.Context(), pathID(r, "venue")
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if err := lockSetup(ctx, tx, school, &in.sitting, details); err != nil {
			return err
		}
		var verified bool
		err := tx.QueryRow(ctx, `SELECT verified_at IS NOT NULL FROM exam_sitting_centres WHERE id = $1 AND school_id = $2`, venue, school).Scan(&verified)
		if errors.Is(err, pgx.ErrNoRows) {
			return problem{http.StatusNotFound, "That sitting centre wasn't found."}
		}
		if err != nil {
			return fmt.Errorf("venue: %w", err)
		}
		if details && verified {
			return conflict("Maple has verified this sitting centre, so only its places can change.")
		}
		if details {
			if _, err := tx.Exec(ctx, `UPDATE exam_sitting_centres SET code = COALESCE($2, code), name = COALESCE($3, name),
				hall = COALESCE($4, hall), address = COALESCE($5, address) WHERE id = $1`, venue, in.Code, in.Name, in.Hall, in.Address); err != nil {
				return venueProblem(err)
			}
		}
		return sharePlaces(ctx, tx, school, venue, in)
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"saved": true})
}

// sharePlaces gives a venue its part of the sitting's places, never more than the centre has.
func sharePlaces(ctx context.Context, tx pgx.Tx, school, venue int64, in venueIn) error {
	var capacity, others int
	err := tx.QueryRow(ctx, `SELECT o.capacity, (SELECT COALESCE(sum(p.places), 0) FROM exam_offer_venues p WHERE p.school_id = o.school_id
		    AND p.exam_code = o.exam_code AND p.exam_year = o.exam_year AND p.sitting_centre_id <> $4)::int
		FROM exam_centre_offers o WHERE o.school_id = $1 AND o.exam_code = $2 AND o.exam_year = $3`, school, in.Exam, in.Year, venue).Scan(&capacity, &others)
	if errors.Is(err, pgx.ErrNoRows) {
		if in.Places == 0 {
			return nil
		}
		return conflict("Set your rooms first, then share their places.")
	}
	if err != nil {
		return fmt.Errorf("places: %w", err)
	}
	if in.Places > capacity-others {
		return conflict(fmt.Sprintf("Your rooms leave %s places for this sitting centre.", grouped(max(capacity-others, 0))))
	}
	if _, err := tx.Exec(ctx, `INSERT INTO exam_offer_venues (school_id, exam_code, exam_year, sitting_centre_id, places) VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (school_id, exam_code, exam_year, sitting_centre_id) DO UPDATE SET places = EXCLUDED.places`,
		school, in.Exam, in.Year, venue, in.Places); err != nil {
		return fmt.Errorf("share places: %w", err)
	}
	return nil
}

// addCentreDocument keeps a file for one of the sitting's centre documents; it waits for Maple to check it.
func (h *Handler) addCentreDocument(w http.ResponseWriter, r *http.Request) {
	u, school, ok := h.staff(w, r)
	if !ok {
		return
	}
	f, err := readDocument(w, r)
	if err != nil {
		fail(w, r, err)
		return
	}
	year, err := strconv.Atoi(r.FormValue("year"))
	if err != nil {
		fail(w, r, bad("Give the year of the sitting."))
		return
	}
	in := sitting{Exam: r.FormValue("exam"), Year: year}
	ctx := r.Context()
	var id int64
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if err := lockSetup(ctx, tx, school, &in, true); err != nil {
			return err
		}
		var known bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM national_exam_requirements q, jsonb_array_elements(q.centre_documents) d
			WHERE q.exam_code = $1 AND q.exam_year = $2 AND q.candidate_category = $3 AND q.active AND d->>'key' = $4)`,
			in.Exam, in.Year, externalCategory, f.key).Scan(&known); err != nil {
			return fmt.Errorf("document kind: %w", err)
		}
		if !known {
			return bad("This sitting doesn't ask centres for that document.")
		}
		blob, err := newBlobKey("exam-centres", school)
		if err != nil {
			return err
		}
		if err := h.blobs.Put(ctx, blob, f.data); err != nil {
			return fmt.Errorf("store: %w", err)
		}
		if _, err := tx.Exec(ctx, `UPDATE exam_centre_documents SET status = 'replaced' WHERE school_id = $1 AND exam_code = $2
			AND exam_year = $3 AND doc_key = $4 AND status <> 'replaced'`, school, in.Exam, in.Year, f.key); err != nil {
			return fmt.Errorf("replace: %w", err)
		}
		return tx.QueryRow(ctx, `INSERT INTO exam_centre_documents (school_id, exam_code, exam_year, doc_key, file_name, mime_type, size_bytes, blob_key, uploaded_by)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`, school, in.Exam, in.Year, f.key, f.name, f.mime, len(f.data), blob, u.ID).Scan(&id)
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "key": f.key, "file_name": f.name, "status": "pending"})
}

func (h *Handler) centreFile(w http.ResponseWriter, r *http.Request) {
	_, school, ok := h.staff(w, r)
	if !ok {
		return
	}
	h.serveFile(w, r, `SELECT blob_key, mime_type, file_name FROM exam_centre_documents WHERE id = $1 AND school_id = $2`, pathID(r, "doc"), school)
}

// setVisit proposes a date: the main centre's inspection, an annex's, or the verification meeting.
func (h *Handler) setVisit(w http.ResponseWriter, r *http.Request) {
	u, school, ok := h.staff(w, r)
	var in struct {
		sitting
		Kind     string    `json:"kind"`
		Venue    *int64    `json:"venue"`
		StartsAt time.Time `json:"starts_at"`
	}
	if !ok || !decode(w, r, &in) {
		return
	}
	if !contains([]string{"inspection", "annex", "meeting"}, in.Kind) || (in.Kind == "annex") != (in.Venue != nil) {
		fail(w, r, bad("Choose the inspection, an annex's inspection or the verification meeting."))
		return
	}
	if !in.StartsAt.After(time.Now()) {
		fail(w, r, bad("Propose a time to come."))
		return
	}
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if err := lockSetup(ctx, tx, school, &in.sitting, false); err != nil {
			return err
		}
		if in.Venue != nil {
			var ours bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM exam_sitting_centres WHERE id = $1 AND school_id = $2 AND kind = 'annex')`, *in.Venue, school).Scan(&ours); err != nil {
				return fmt.Errorf("annex: %w", err)
			}
			if !ours {
				return bad("Choose one of your centre's annexes.")
			}
		}
		if _, err := tx.Exec(ctx, `INSERT INTO exam_centre_visits (school_id, exam_code, exam_year, kind, sitting_centre_id, starts_at, proposed_by)
			VALUES ($1, $2, $3, $4, $5, $6, $7)
			ON CONFLICT (school_id, exam_code, exam_year, kind, sitting_centre_id) DO UPDATE SET starts_at = EXCLUDED.starts_at,
			  proposed_by = EXCLUDED.proposed_by, updated_at = now()`, school, in.Exam, in.Year, in.Kind, in.Venue, in.StartsAt, u.ID); err != nil {
			return fmt.Errorf("propose: %w", err)
		}
		return nil
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"saved": true})
}
