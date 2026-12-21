package examreg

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

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	maxSlotPlaces = 500
	maxRooms      = 500
	maxRoomSeats  = 1000
	maxEvidence   = 100
	maxNote       = 1000
)

var evidenceKinds = []string{"index_number", "registration_receipt", "board_letter"}

func admissionsRoles() []string { return roles.Admissions }

// verifiedCentre is whether Maple verified the school as an examination centre; a school can't award itself that.
func verifiedCentre(ctx context.Context, db pgx.Tx, school int64) (bool, error) {
	var ok bool
	err := db.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM network_exam_centres WHERE school_id = $1 AND verified_at IS NOT NULL)`, school).Scan(&ok)
	return ok, err
}

// setOffer is the centre's places and own charge for a sitting.
func (h *Handler) setOffer(w http.ResponseWriter, r *http.Request) {
	u, school, ok := h.staff(w, r)
	var in struct {
		Exam            string `json:"exam"`
		Year            int    `json:"year"`
		Capacity        int    `json:"capacity"`
		CentreChargeUGX int64  `json:"centre_charge_ugx"`
		RegisterBy      string `json:"register_by"`
		// Rooms and RoomCapacity make the places, when the school gives them.
		Rooms        *int `json:"rooms"`
		RoomCapacity *int `json:"room_capacity"`
		// PracticalSubjects are the practicals the centre can run for the sitting, by curriculum code.
		PracticalSubjects []string `json:"practical_subjects"`
	}
	if !ok || !decode(w, r, &in) {
		return
	}
	in.Exam = strings.ToUpper(in.Exam)
	if (in.Rooms == nil) != (in.RoomCapacity == nil) || (in.Rooms != nil && (*in.Rooms < 1 || *in.Rooms > maxRooms || *in.RoomCapacity < 1 || *in.RoomCapacity > maxRoomSeats)) {
		fail(w, r, bad("Give the number of rooms and how many candidates each seats."))
		return
	}
	if in.Rooms != nil {
		in.Capacity = *in.Rooms * *in.RoomCapacity
	}
	if in.Capacity < 0 || in.CentreChargeUGX < 0 || in.Year < 2020 || in.Year > 2100 {
		fail(w, r, bad("Give the sitting, a number of places and the centre's charge."))
		return
	}
	if in.RegisterBy != "" {
		if _, err := time.Parse(time.DateOnly, in.RegisterBy); err != nil {
			fail(w, r, bad("Dates are YYYY-MM-DD."))
			return
		}
	}
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		verified, err := verifiedCentre(ctx, tx, school)
		if err != nil {
			return fmt.Errorf("centre: %w", err)
		}
		if !verified {
			return conflict("Maple hasn't verified your school as an examination centre yet.")
		}
		var offered bool
		if err := tx.QueryRow(ctx, `SELECT $2 = ANY(exams) FROM network_exam_centres WHERE school_id = $1`, school, in.Exam).Scan(&offered); err != nil {
			return fmt.Errorf("exams: %w", err)
		}
		if !offered {
			return conflict("Your centre isn't verified for that examination.")
		}
		if err := placesHeld(ctx, tx, school, in.Exam, in.Year, in.Capacity); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `INSERT INTO exam_centre_offers (school_id, exam_code, exam_year, capacity, centre_charge_ugx, register_by,
			    updated_by, practical_subjects, rooms, room_capacity)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
			ON CONFLICT (school_id, exam_code, exam_year) DO UPDATE SET capacity = EXCLUDED.capacity,
			    centre_charge_ugx = EXCLUDED.centre_charge_ugx, register_by = EXCLUDED.register_by,
			    practical_subjects = EXCLUDED.practical_subjects, rooms = EXCLUDED.rooms, room_capacity = EXCLUDED.room_capacity, updated_by = EXCLUDED.updated_by, updated_at = now()`,
			school, in.Exam, in.Year, in.Capacity, in.CentreChargeUGX, optDate(in.RegisterBy), u.ID, subjectCodes(in.PracticalSubjects), in.Rooms, in.RoomCapacity)
		return err
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"saved": true})
}

// placesHeld refuses fewer places than the candidates the centre has accepted. The offer stays locked until it is saved.
func placesHeld(ctx context.Context, tx pgx.Tx, school int64, exam string, year, capacity int) error {
	if _, err := tx.Exec(ctx, `SELECT 1 FROM exam_centre_offers WHERE school_id = $1 AND exam_code = $2 AND exam_year = $3 FOR UPDATE`, school, exam, year); err != nil {
		return fmt.Errorf("offer: %w", err)
	}
	var taken int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM exam_registration_applications WHERE school_id = $1 AND exam_code = $2 AND exam_year = $3 AND status = ANY($4)`,
		school, exam, year, holdsPlace).Scan(&taken); err != nil {
		return fmt.Errorf("places held: %w", err)
	}
	if capacity < taken {
		return conflict(fmt.Sprintf("Your centre has accepted %s candidates for this sitting, so it needs at least as many places.", grouped(taken)))
	}
	return nil
}

// centre is the school's examination centre as its staff manage it: verification, offers and times.
func (h *Handler) centre(w http.ResponseWriter, r *http.Request) {
	_, school, ok := h.staff(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	var verifiedAt *time.Time
	var exams []string
	var external bool
	err := h.pool.QueryRow(ctx, `SELECT verified_at, exams, external FROM network_exam_centres WHERE school_id = $1`, school).Scan(&verifiedAt, &exams, &external)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"centre": nil, "offers": []any{}, "slots": []any{}})
		return
	}
	if err != nil {
		fail(w, r, err)
		return
	}
	offers, err := h.rows(ctx, `SELECT jsonb_build_object('exam', o.exam_code, 'year', o.exam_year, 'capacity', o.capacity,
		'centre_charge_ugx', o.centre_charge_ugx, 'register_by', o.register_by,
		'taken', (SELECT count(*) FROM exam_registration_applications a WHERE a.school_id = o.school_id AND a.exam_code = o.exam_code
		          AND a.exam_year = o.exam_year AND a.status = ANY($2)))
		FROM exam_centre_offers o WHERE o.school_id = $1 ORDER BY o.exam_year DESC, o.exam_code`, school, holdsPlace)
	if err != nil {
		fail(w, r, err)
		return
	}
	slots, err := h.rows(ctx, `SELECT jsonb_build_object('id', s.id, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'places', s.places,
		'location', s.location, 'office', s.office,
		'booked', (SELECT count(*) FROM exam_registration_applications a WHERE a.slot_id = s.id AND a.status = $2))
		FROM exam_appointment_slots s WHERE s.school_id = $1 AND s.ends_at > now() ORDER BY s.starts_at`, school, stScheduled)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"centre": map[string]any{"verified": verifiedAt != nil, "verified_at": verifiedAt, "exams": exams, "external": external},
		"offers": offers, "slots": slots,
	})
}

// rows is a list of JSON objects from a query that selects one per row.
func (h *Handler) rows(ctx context.Context, query string, args ...any) ([]map[string]any, error) {
	rows, err := h.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("query: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowTo[map[string]any])
	if err != nil {
		return nil, fmt.Errorf("rows: %w", err)
	}
	return nonNil(out), nil
}

// addSlot adds a time when the centre sees candidates in person.
func (h *Handler) addSlot(w http.ResponseWriter, r *http.Request) {
	u, school, ok := h.staff(w, r)
	var in struct {
		StartsAt time.Time `json:"starts_at"`
		EndsAt   time.Time `json:"ends_at"`
		Places   int       `json:"places"`
		Location string    `json:"location"`
		Office   string    `json:"office"`
	}
	if !ok || !decode(w, r, &in) {
		return
	}
	if !in.EndsAt.After(in.StartsAt) || !in.StartsAt.After(time.Now()) || in.Places < 1 || in.Places > maxSlotPlaces || strings.TrimSpace(in.Location) == "" {
		fail(w, r, bad("Give a future time, its end, from 1 to 500 places and where to come."))
		return
	}
	ctx := r.Context()
	var id int64
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		verified, err := verifiedCentre(ctx, tx, school)
		if err != nil {
			return err
		}
		if !verified {
			return conflict("Maple hasn't verified your school as an examination centre yet.")
		}
		return tx.QueryRow(ctx, `INSERT INTO exam_appointment_slots (school_id, starts_at, ends_at, places, location, office, created_by)
			VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, school, in.StartsAt, in.EndsAt, in.Places, strings.TrimSpace(in.Location),
			strings.TrimSpace(in.Office), u.ID).Scan(&id)
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id})
}

// schoolApps lists the applications sent to the centre (never a learner's unsent draft).
func (h *Handler) schoolApps(w http.ResponseWriter, r *http.Request) {
	_, school, ok := h.staff(w, r)
	if !ok {
		return
	}
	where := "a.school_id = $1 AND a.status <> 'draft'"
	args := []any{school}
	if st := r.URL.Query().Get("status"); st != "" {
		where += " AND a.status = $2"
		args = append(args, st)
	}
	out, err := loadAll(r.Context(), h.pool, where+" ORDER BY a.submitted_at DESC NULLS LAST, a.id DESC LIMIT 500", args...)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}

func (h *Handler) schoolApp(w http.ResponseWriter, r *http.Request) {
	_, school, ok := h.staff(w, r)
	if ok {
		h.writeApp(w, r, http.StatusOK, "a.id = $1 AND a.school_id = $2 AND a.status <> 'draft'", pathID(r, "app"), school)
	}
}

type decision struct {
	Note         string `json:"note"`
	EvidenceKind string `json:"evidence_kind"`
	EvidenceRef  string `json:"evidence_ref"`
	EvidenceDoc  *int64 `json:"evidence_document"`
	// CorrectionDue is when the school needs a correction by, when it asks for one.
	CorrectionDue *time.Time `json:"correction_due"`
}

// decide moves an application on as the centre decides. Accepting holds one of the sitting's places, and
// official registration needs the board's evidence.
func (h *Handler) decide(w http.ResponseWriter, r *http.Request) {
	u, school, ok := h.staff(w, r)
	var in decision
	if !ok || (r.ContentLength != 0 && !decode(w, r, &in)) {
		return
	}
	name := chi.URLParam(r, "action")
	act, known := schoolActions[name]
	if !known {
		fail(w, r, errNotFound)
		return
	}
	in.Note = strings.TrimSpace(in.Note)
	if len(in.Note) > maxNote {
		fail(w, r, bad("The note is too long."))
		return
	}
	if name == "confirm" {
		in.EvidenceRef = strings.TrimSpace(in.EvidenceRef)
		if !slices.Contains(evidenceKinds, in.EvidenceKind) || in.EvidenceRef == "" || len(in.EvidenceRef) > maxEvidence {
			fail(w, r, bad("Record the board's evidence: the candidate's index number, the registration receipt or the board's letter, with its reference."))
			return
		}
	}
	app := pathID(r, "app")
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var status, exam string
		var learnerID int64
		var year int
		err := tx.QueryRow(ctx, `SELECT status, learner_id, exam_code, exam_year FROM exam_registration_applications
			WHERE id = $1 AND school_id = $2 AND status <> 'draft' FOR UPDATE`, app, school).Scan(&status, &learnerID, &exam, &year)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("load: %w", err)
		}
		if !slices.Contains(act.from, status) {
			return conflict(fmt.Sprintf("An application that is %s can't be moved that way.", strings.ReplaceAll(status, "_", " ")))
		}
		if in.CorrectionDue != nil {
			if err := correctionDate(ctx, tx, app, act.to, *in.CorrectionDue); err != nil {
				return err
			}
		}
		if act.to == stAccepted {
			if err := placeLeft(ctx, tx, school, exam, year); err != nil {
				return err
			}
		}
		if err := h.apply(ctx, tx, app, act.to, in, u.ID); err != nil {
			return err
		}
		if err := event(ctx, tx, app, status, act.to, u.ID, in.Note); err != nil {
			return err
		}
		body := act.text
		if in.Note != "" {
			body += " " + in.Note
		}
		family := act.to == stOfficial || act.to == stInfoRequired || act.to == stAccepted
		return tellLearner(ctx, tx, learnerID, app, fmt.Sprintf("%s %d application", exam, year), body, family)
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	h.writeApp(w, r, http.StatusOK, "a.id = $1", app)
}

// correctionDate checks the date a school sets for a correction: still to come, and while registration is open.
func correctionDate(ctx context.Context, tx pgx.Tx, app int64, to string, due time.Time) error {
	if to != stInfoRequired && to != stReturned {
		return bad("Only a correction has a date to send it by.")
	}
	var inTime bool
	if err := tx.QueryRow(ctx, `SELECT $2::timestamptz > now() AND $2::timestamptz < COALESCE(q.late_closes_on, q.closes_on) + 1
		FROM exam_registration_applications a JOIN national_exam_requirements q ON q.id = a.requirement_id WHERE a.id = $1`, app, due).Scan(&inTime); err != nil {
		return fmt.Errorf("correction date: %w", err)
	}
	if !inTime {
		return bad("Give a date to come, before registration for the sitting closes.")
	}
	return nil
}

// placeLeft locks the centre's offer for the sitting and refuses when its places are all held.
func placeLeft(ctx context.Context, tx pgx.Tx, school int64, exam string, year int) error {
	var capacity, taken int
	err := tx.QueryRow(ctx, `SELECT capacity FROM exam_centre_offers WHERE school_id = $1 AND exam_code = $2 AND exam_year = $3 FOR UPDATE`,
		school, exam, year).Scan(&capacity)
	if errors.Is(err, pgx.ErrNoRows) {
		return conflict("Your centre has no places set for this sitting.")
	}
	if err != nil {
		return fmt.Errorf("offer: %w", err)
	}
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM exam_registration_applications WHERE school_id = $1 AND exam_code = $2 AND exam_year = $3 AND status = ANY($4)`,
		school, exam, year, holdsPlace).Scan(&taken); err != nil {
		return fmt.Errorf("places: %w", err)
	}
	if taken >= capacity {
		return conflict("Your centre's places for this sitting are full. Put the application on the waiting list instead.")
	}
	return nil
}

func (h *Handler) apply(ctx context.Context, tx pgx.Tx, app int64, to string, in decision, by int64) error {
	if to == stOfficial {
		if in.EvidenceDoc != nil {
			var ours bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM exam_application_documents WHERE id = $1 AND application_id = $2)`, *in.EvidenceDoc, app).Scan(&ours); err != nil {
				return fmt.Errorf("evidence document: %w", err)
			}
			if !ours {
				return bad("That evidence document isn't part of this application.")
			}
		}
		_, err := tx.Exec(ctx, `UPDATE exam_registration_applications SET status = $2, evidence_kind = $3, evidence_ref = $4,
			evidence_document_id = $5, confirmed_by = $6, confirmed_at = now(), correction_due_at = NULL, updated_at = now() WHERE id = $1`,
			app, to, in.EvidenceKind, in.EvidenceRef, in.EvidenceDoc, by)
		return err
	}
	_, err := tx.Exec(ctx, `UPDATE exam_registration_applications SET status = $2, updated_at = now(),
		school_note = CASE WHEN $3 = '' THEN school_note ELSE $3 END, correction_due_at = $4 WHERE id = $1`, app, to, in.Note, in.CorrectionDue)
	return err
}
