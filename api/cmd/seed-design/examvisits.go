package main

// The school's physical verification as the design draws it (mock schoolAdmin.examVisits, Edwin's mockup 17): eight
// candidates who come to the exam office on one day, the first of them checked in and signed for, with the board's
// evidence still to be checked. The visits fall on the day the seeder runs, so the page opens on them; everything
// before the visit keeps the design's dates. Run again, it puts every one of them back.

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
)

type sampleVisitChecks struct {
	CheckedInAt       time.Time `json:"checkedInAt"`
	Originals         []string  `json:"originals"`
	IdentityMatchedAt time.Time `json:"identityMatchedAt"`
	Signature         struct {
		Name         string    `json:"name"`
		Relationship string    `json:"relationship"`
		Strokes      [][]int   `json:"strokes"`
		SignedAt     time.Time `json:"signedAt"`
	} `json:"signature"`
	Evidence struct {
		FileName string    `json:"fileName"`
		At       time.Time `json:"at"`
	} `json:"evidence"`
}

type sampleVisitCandidate struct {
	sampleMyApplication
	sampleExamCandidate
	Learner struct {
		Name string `json:"name"`
	} `json:"learner"`
	Slot sampleExamSlot `json:"slot"`
	// Checked is what the office has checked of the candidate so far; nil until they come.
	Checked *sampleVisitChecks `json:"checked"`
}

type sampleExamVisits struct {
	Candidates []sampleVisitCandidate `json:"candidates"`
	Day        struct {
		Day string `json:"day"`
	} `json:"day"`
}

// visitNote is how the timeline records a booked time.
func visitNote(at time.Time) string { return "Appointment " + at.In(commsZone).Format(time.RFC3339) }

// examVisitsFromExport reads the sample and refuses one that disagrees with itself.
func examVisitsFromExport(raw json.RawMessage) (sampleExamVisits, error) {
	var x sampleExamVisits
	if err := json.Unmarshal(raw, &x); err != nil {
		return x, fmt.Errorf("the exam visits sample: %w", err)
	}
	if len(x.Candidates) == 0 {
		return x, errors.New("the exam visits sample has no candidates")
	}
	ids, times := map[int64]bool{}, map[int64]bool{}
	for _, c := range x.Candidates {
		if ids[c.ID] {
			return x, fmt.Errorf("application %d is in the visits sample twice", c.ID)
		}
		ids[c.ID] = true
		at := c.Slot.StartsAt.Unix()
		if times[at] {
			return x, fmt.Errorf("application %d comes at the same time as another", c.ID)
		}
		times[at] = true
		if err := c.checkVisit(x.Day.Day); err != nil {
			return x, err
		}
	}
	return x, nil
}

func (c sampleVisitCandidate) checkVisit(day string) error {
	if err := c.check(); err != nil {
		return err
	}
	if c.Status != "appointment_scheduled" {
		return fmt.Errorf("application %d is %s, not booked for a visit", c.ID, c.Status)
	}
	if got := c.Slot.StartsAt.In(commsZone).Format(time.DateOnly); got != day || !c.Slot.EndsAt.After(c.Slot.StartsAt) {
		return fmt.Errorf("application %d's visit is on %s, not a time on %s", c.ID, got, day)
	}
	if note := c.Events[len(c.Events)-1].Note; note != visitNote(c.Slot.StartsAt) {
		return fmt.Errorf("application %d's timeline books %q, not its visit's time", c.ID, note)
	}
	if c.Checked == nil {
		return nil
	}
	for _, key := range c.Checked.Originals {
		if !slices.ContainsFunc(c.Documents, func(d sampleExamDocument) bool { return d.Key == key }) {
			return fmt.Errorf("application %d: the original of %q was seen, but it was never sent", c.ID, key)
		}
	}
	return nil
}

// on is the sample with its visits on the day now falls on in East Africa.
func (x sampleExamVisits) on(now time.Time) sampleExamVisits {
	today := now.In(commsZone)
	move := func(t time.Time) time.Time {
		at := t.In(commsZone)
		return time.Date(today.Year(), today.Month(), today.Day(), at.Hour(), at.Minute(), at.Second(), 0, commsZone)
	}
	moved := x
	moved.Day.Day = today.Format(time.DateOnly)
	moved.Candidates = make([]sampleVisitCandidate, len(x.Candidates))
	for i, c := range x.Candidates {
		c.Slot.StartsAt, c.Slot.EndsAt = move(c.Slot.StartsAt), move(c.Slot.EndsAt)
		c.Events = slices.Clone(c.Events)
		c.Events[len(c.Events)-1].Note = visitNote(c.Slot.StartsAt)
		if c.Checked != nil {
			k := *c.Checked
			k.CheckedInAt, k.IdentityMatchedAt = move(k.CheckedInAt), move(k.IdentityMatchedAt)
			k.Signature.SignedAt, k.Evidence.At = move(k.Signature.SignedAt), move(k.Evidence.At)
			c.Checked = &k
		}
		moved.Candidates[i] = c
	}
	return moved
}

// seedExamVisits stores the day's candidates as if each had applied, been accepted and booked, and the office had
// begun with the first.
func seedExamVisits(s *seeder, pages pagesExport, appRoot string, now time.Time) error {
	var learner struct {
		ExamRegistration json.RawMessage `json:"examRegistration"`
	}
	var admin struct {
		ExamVisits json.RawMessage `json:"examVisits"`
	}
	if err := errors.Join(json.Unmarshal(pages.Pages["learner"], &learner), json.Unmarshal(pages.Pages["schoolAdmin"], &admin)); err != nil {
		return fmt.Errorf("the exam visits sample: %w", err)
	}
	exams, err := examRegistrationFromExport(learner.ExamRegistration)
	if err != nil {
		return err
	}
	sample, err := examVisitsFromExport(admin.ExamVisits)
	if err != nil {
		return err
	}
	x, r := sample.on(now), exams.Requirement
	learners := make([]int64, len(x.Candidates))
	for i, c := range x.Candidates {
		if learners[i], err = s.person(c.Learner.Name, "student", ""); err != nil {
			return err
		}
	}
	return pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		var officer, req int64
		if err := tx.QueryRow(s.ctx, `SELECT o.id, q.id FROM accounts_user o, national_exam_requirements q
			WHERE o.email = $1 AND q.exam_code = $2 AND q.exam_year = $3 AND q.candidate_category = 'private' AND q.active`,
			s.accountEmails["exam_officer"], r.Exam, r.Year).Scan(&officer, &req); err != nil {
			return fmt.Errorf("the exam officer and the sitting: %w", err)
		}
		for i, c := range x.Candidates {
			if err := storeVisitCandidate(s, tx, appRoot, c, r, req, learners[i], officer); err != nil {
				return fmt.Errorf("application %d: %w", c.ID, err)
			}
		}
		return nil
	})
}

func storeVisitCandidate(s *seeder, tx pgx.Tx, appRoot string, c sampleVisitCandidate, r sampleExamRequirement, req, learner, officer int64) error {
	slot, err := storeVisitTime(s, tx, c.Slug, c.Slot, officer)
	if err != nil {
		return err
	}
	if err := storeMyApplication(s, tx, c.sampleMyApplication, r, req, learner, officer, applicationProof{slot: &slot}); err != nil {
		return err
	}
	if err := storeExamCandidate(s, tx, c.ID, learner, c.sampleExamCandidate); err != nil {
		return err
	}
	if err := storeExamDocuments(s, tx, appRoot, c.ID, learner, officer, c.Documents); err != nil {
		return err
	}
	if err := storeVisitChecks(s, tx, c.ID, officer, c.Checked); err != nil {
		return err
	}
	if c.Checked == nil {
		return nil
	}
	return storeVisitEvidence(s, tx, c, r, officer)
}

// storeVisitTime adds a time when the office sees candidates, unless it has one then, and says which it is.
func storeVisitTime(s *seeder, tx pgx.Tx, slug string, t sampleExamSlot, officer int64) (int64, error) {
	if _, err := tx.Exec(s.ctx, `INSERT INTO exam_appointment_slots (school_id, starts_at, ends_at, places, location, office, created_by)
		SELECT p.school_id, $2, $3, $4, $5, $6, $7 FROM network_profiles p WHERE p.slug = $1
		  AND NOT EXISTS (SELECT 1 FROM exam_appointment_slots e WHERE e.school_id = p.school_id AND e.starts_at = $2)`,
		slug, t.StartsAt, t.EndsAt, t.Places, t.Location, t.Office, officer); err != nil {
		return 0, fmt.Errorf("the visit time at %s: %w", t.StartsAt, err)
	}
	var id int64
	if err := tx.QueryRow(s.ctx, `SELECT e.id FROM exam_appointment_slots e JOIN network_profiles p USING (school_id)
		WHERE p.slug = $1 AND e.starts_at = $2 ORDER BY e.id LIMIT 1`, slug, t.StartsAt).Scan(&id); err != nil {
		return 0, fmt.Errorf("the visit time at %s: %w", t.StartsAt, err)
	}
	return id, nil
}

// storeVisitChecks records what the office checked, or that it has checked nothing yet.
func storeVisitChecks(s *seeder, tx pgx.Tx, app, officer int64, k *sampleVisitChecks) error {
	var by, checkedIn, matched, signedAt, strokes any
	var name, relationship string
	originals := []string{}
	if k != nil {
		drawn, err := json.Marshal(k.Signature.Strokes)
		if err != nil {
			return fmt.Errorf("the signature: %w", err)
		}
		by, checkedIn, matched, signedAt, strokes = officer, k.CheckedInAt, k.IdentityMatchedAt, k.Signature.SignedAt, drawn
		name, relationship, originals = k.Signature.Name, k.Signature.Relationship, k.Originals
	}
	if _, err := tx.Exec(s.ctx, `INSERT INTO exam_visit_checks (application_id, checked_in_at, checked_in_by, originals, identity_matched_at,
			identity_matched_by, signature, signed_name, signed_relationship, signed_at, witnessed_by)
		VALUES ($1, $2, $3, $4, $5, $3, $6, $7, $8, $9, $3)
		ON CONFLICT (application_id) DO UPDATE SET checked_in_at = EXCLUDED.checked_in_at, checked_in_by = EXCLUDED.checked_in_by,
		  originals = EXCLUDED.originals, identity_matched_at = EXCLUDED.identity_matched_at,
		  identity_matched_by = EXCLUDED.identity_matched_by, signature = EXCLUDED.signature, signed_name = EXCLUDED.signed_name,
		  signed_relationship = EXCLUDED.signed_relationship, signed_at = EXCLUDED.signed_at, witnessed_by = EXCLUDED.witnessed_by,
		  updated_at = now()`,
		app, checkedIn, by, originals, matched, strokes, name, relationship, signedAt); err != nil {
		return fmt.Errorf("the visit's checks: %w", err)
	}
	return nil
}

// storeVisitEvidence keeps the board's evidence the family brought, still to be checked by the office.
func storeVisitEvidence(s *seeder, tx pgx.Tx, c sampleVisitCandidate, r sampleExamRequirement, officer int64) error {
	e := c.Checked.Evidence
	data := visitEvidencePDF(c, r)
	blob := fmt.Sprintf("exam-documents/%d/design-registration_evidence", c.ID)
	if err := mediaBlobs().Put(s.ctx, blob, data); err != nil {
		return fmt.Errorf("the registration evidence: %w", err)
	}
	tag, err := tx.Exec(s.ctx, `UPDATE exam_application_documents SET status = 'pending', review_note = '', reviewed_by = NULL,
		file_name = $3, size_bytes = $4, uploaded_by = $5, created_at = $6 WHERE application_id = $1 AND blob_key = $2`,
		c.ID, blob, e.FileName, len(data), officer, e.At)
	if err == nil && tag.RowsAffected() == 0 {
		_, err = tx.Exec(s.ctx, `INSERT INTO exam_application_documents (application_id, doc_key, file_name, mime_type, size_bytes,
			blob_key, uploaded_by, created_at) VALUES ($1, 'registration_evidence', $2, 'application/pdf', $3, $4, $5, $6)`,
			c.ID, e.FileName, len(data), blob, officer, e.At)
	}
	if err != nil {
		return fmt.Errorf("the registration evidence: %w", err)
	}
	return nil
}

func visitEvidencePDF(c sampleVisitCandidate, r sampleExamRequirement) []byte {
	p := pdfdoc.New()
	p.Text(pdfdoc.MarginX, "Registration evidence", true, 18)
	p.Next(24)
	p.Rule()
	p.Next(16)
	for _, line := range []string{
		fmt.Sprintf("%s (EX-%d), %s %d", c.Learner.Name, c.ID, r.Exam, r.Year),
		"Sample document of Maple's design database, not issued by any examination board.",
	} {
		p.Text(pdfdoc.MarginX, line, false, 11)
		p.Next(18)
	}
	return p.Bytes()
}
