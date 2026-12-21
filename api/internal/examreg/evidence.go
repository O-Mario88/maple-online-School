package examreg

// Official registration (Edwin's mockup 17): the centre keeps the file the examination board gave it, a member of its
// staff opens and checks that file, and only then is the candidate's registration recorded, with the board's reference
// and date. Maple has no link with the board: the evidence is the school's to hold, and its staff's names stay on it.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// evidenceKey is the board's evidence among an application's files; it is the school's, not one of the learner's documents.
const evidenceKey = "registration_evidence"

// awaitsBoard is an application whose evidence the school can record.
var awaitsBoard = []string{stVerified, stOfficialWait}

// evidenceFor is the board's evidence held for each application that has some.
func evidenceFor(ctx context.Context, db dbgen.DBTX, ids []int64) (map[int64]*document, error) {
	rows, err := db.Query(ctx, `SELECT application_id, id, doc_key, file_name, mime_type, size_bytes, status, review_note, created_at
		FROM exam_application_documents WHERE application_id = ANY($1) AND doc_key = $2 AND status <> 'replaced'`, ids, evidenceKey)
	if err != nil {
		return nil, fmt.Errorf("evidence: %w", err)
	}
	defer rows.Close()
	out := map[int64]*document{}
	for rows.Next() {
		var app int64
		var d document
		if err := rows.Scan(&app, &d.ID, &d.Key, &d.FileName, &d.MimeType, &d.Size, &d.Status, &d.Note, &d.At); err != nil {
			return nil, fmt.Errorf("evidence: %w", err)
		}
		out[app] = &d
	}
	return out, rows.Err()
}

// addEvidence is POST /schools/{school}/exam-applications/{app}/evidence/: the board's file, which replaces an earlier one.
func (h *Handler) addEvidence(w http.ResponseWriter, r *http.Request) {
	u, school, ok := h.staff(w, r)
	if !ok {
		return
	}
	f, err := readFile(w, r)
	if err != nil {
		fail(w, r, err)
		return
	}
	app := pathID(r, "app")
	ctx := r.Context()
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var status string
		err := tx.QueryRow(ctx, `SELECT status FROM exam_registration_applications WHERE id = $1 AND school_id = $2 AND status <> 'draft' FOR UPDATE`, app, school).Scan(&status)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("application: %w", err)
		}
		ok, err := takesEvidence(ctx, tx, app, status)
		if err != nil {
			return err
		}
		if !ok {
			return conflict("The board's evidence is added from the candidate's visit, once they are checked in, until registration is confirmed.")
		}
		_, err = h.keepDocument(ctx, tx, app, u.ID, evidenceKey, f)
		return err
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	h.writeVisit(w, r, http.StatusCreated, school)
}

// takesEvidence is whether the school can add the board's evidence: from the visit, once the candidate is checked in.
func takesEvidence(ctx context.Context, tx pgx.Tx, app int64, status string) (bool, error) {
	if slices.Contains(awaitsBoard, status) {
		return true, nil
	}
	if !slices.Contains(atVisit, status) {
		return false, nil
	}
	return checkedIn(ctx, tx, app)
}

// checkedEvidence is the evidence a member of staff has checked, or the reason registration can't be confirmed yet.
func checkedEvidence(ctx context.Context, tx pgx.Tx, app int64) (int64, error) {
	held, err := evidenceFor(ctx, tx, []int64{app})
	if err != nil {
		return 0, err
	}
	e := held[app]
	if e == nil {
		return 0, conflict("Add the board's evidence first.")
	}
	if e.Status != "accepted" {
		return 0, conflict("Open the board's evidence and check it first.")
	}
	return e.ID, nil
}

// checkEvidence checks what a confirmation says of the board's evidence, as far as it can without the application.
func (in *decision) checkEvidence() error {
	in.EvidenceRef = strings.TrimSpace(in.EvidenceRef)
	if !slices.Contains(evidenceKinds, in.EvidenceKind) || in.EvidenceRef == "" || len(in.EvidenceRef) > maxEvidence {
		return bad("Record the board's evidence: the candidate's index number, the registration receipt or the board's letter, with its reference.")
	}
	on, err := time.ParseInLocation(time.DateOnly, in.EvidenceOn, eat)
	if err != nil || on.After(time.Now()) {
		return bad("Give the date on the board's evidence, not one to come.")
	}
	return nil
}

// sameCentres refuses evidence for another centre: the numbers on it are the ones Maple holds for this application.
func (in *decision) sameCentres(ctx context.Context, tx pgx.Tx, app int64) error {
	a, err := load(ctx, tx, "a.id = $1", app)
	if err != nil {
		return err
	}
	if a.CentreNumber != "" && !strings.EqualFold(strings.TrimSpace(in.RegistrationCentre), a.CentreNumber) {
		return bad("The registration centre on the evidence isn't " + a.CentreNumber + ", so it doesn't match this application.")
	}
	sits := a.CentreNumber
	if a.Sitting != nil {
		sits = a.Sitting.Code
	}
	if sits != "" && !strings.EqualFold(strings.TrimSpace(in.SittingCentre), sits) {
		return bad("The sitting centre on the evidence isn't " + sits + ", so it doesn't match this application.")
	}
	return nil
}

// confirmOfficial records the board's registration of the candidate, with the evidence for it.
func confirmOfficial(ctx context.Context, tx pgx.Tx, app int64, in decision, by int64) error {
	doc, err := checkedEvidence(ctx, tx, app)
	if err != nil {
		return err
	}
	if err := in.sameCentres(ctx, tx, app); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE exam_registration_applications SET status = $2, evidence_kind = $3, evidence_ref = $4, evidence_on = $5::text::date,
		evidence_document_id = $6, confirmed_by = $7, confirmed_at = now(), correction_due_at = NULL, updated_at = now() WHERE id = $1`,
		app, stOfficial, in.EvidenceKind, in.EvidenceRef, in.EvidenceOn, doc, by); err != nil {
		return fmt.Errorf("confirm: %w", err)
	}
	return nil
}
