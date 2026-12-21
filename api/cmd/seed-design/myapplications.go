package main

// The My applications page's sample (mock learner.examRegistration.myApplications, Edwin's mockup 11): a second
// independent candidate with an application the centre returned for a new passport photo and two closed ones, each with
// its timeline, and the exam officer at the centre who reviewed it. Run again, it puts them back as the design has them.

import (
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

type sampleExamEvent struct {
	From *string   `json:"from"`
	To   string    `json:"to"`
	Note string    `json:"note"`
	At   time.Time `json:"at"`
	By   string    `json:"by"`
}

type sampleMyApplication struct {
	ID      int64             `json:"id"`
	Slug    string            `json:"slug"`
	Status  string            `json:"status"`
	Sitting *string           `json:"sitting"`
	Events  []sampleExamEvent `json:"events"`
}

// submittedAt is when it was last sent to the school, or nil when it never was.
func (a sampleMyApplication) submittedAt() *time.Time {
	for i := len(a.Events) - 1; i >= 0; i-- {
		if a.Events[i].To == "submitted" {
			return &a.Events[i].At
		}
	}
	return nil
}

// check refuses a timeline the application's status could not have come from.
func (a sampleMyApplication) check() error {
	if len(a.Events) == 0 {
		return fmt.Errorf("application %d has no timeline", a.ID)
	}
	for i, e := range a.Events {
		if e.By != "learner" && e.By != "school" {
			return fmt.Errorf("application %d: %q changed it, not the learner or the school", a.ID, e.By)
		}
		if i == 0 {
			continue
		}
		before := a.Events[i-1]
		if e.From == nil || *e.From != before.To {
			return fmt.Errorf("application %d: its timeline skips a step before %s", a.ID, e.To)
		}
		if e.At.Before(before.At) {
			return fmt.Errorf("application %d: %s comes before %s", a.ID, e.To, before.To)
		}
	}
	if last := a.Events[len(a.Events)-1]; last.To != a.Status {
		return fmt.Errorf("application %d is %s, but its timeline ends at %s", a.ID, a.Status, last.To)
	}
	return nil
}

type sampleMyApplications struct {
	Candidate struct {
		sampleExamCandidate
		Learner struct {
			Name string `json:"name"`
		} `json:"learner"`
		Office struct {
			Slug string `json:"slug"`
			Name string `json:"name"`
		} `json:"office"`
		CorrectionDueAt time.Time `json:"correctionDueAt"`
	} `json:"candidate"`
	Applications []sampleMyApplication `json:"applications"`
}

func myApplicationsFromExport(raw json.RawMessage) (sampleMyApplications, error) {
	var x sampleMyApplications
	if err := json.Unmarshal(raw, &x); err != nil {
		return x, fmt.Errorf("the My applications sample: %w", err)
	}
	if x.Candidate.Learner.Name == "" || x.Candidate.Office.Name == "" {
		return x, errors.New("the My applications sample names no candidate or no exam officer")
	}
	for _, a := range x.Applications {
		if err := a.check(); err != nil {
			return x, err
		}
	}
	return x, nil
}

// examPeople are who the sample's applications belong to and who acts on them.
type examPeople struct {
	learner, officer, admin int64
}

// myApplicationsPeople finds or makes the candidate, with a sign-in of her own, and the centre's exam officer, who is
// a registrar there so the school's own pages let them review applications.
func myApplicationsPeople(s *seeder, x sampleMyApplications, admin int64) (examPeople, error) {
	learner, err := s.person(x.Candidate.Learner.Name, "student", "")
	if err != nil {
		return examPeople{}, err
	}
	officer, err := s.person(x.Candidate.Office.Name, "teacher", "")
	if err != nil {
		return examPeople{}, err
	}
	for key, id := range map[string]int64{"exam_candidate": learner, "exam_officer": officer} {
		var email string
		if err := s.pool.QueryRow(s.ctx, `SELECT email FROM accounts_user WHERE id = $1`, id).Scan(&email); err != nil {
			return examPeople{}, fmt.Errorf("the %s's sign-in: %w", key, err)
		}
		s.accountEmails[key] = email
	}
	var school int64
	if err := s.pool.QueryRow(s.ctx, `SELECT school_id FROM network_profiles WHERE slug = $1`, x.Candidate.Office.Slug).Scan(&school); err != nil {
		return examPeople{}, fmt.Errorf("the exam officer's school %q: %w", x.Candidate.Office.Slug, err)
	}
	if err := s.member(officer, school, "registrar"); err != nil {
		return examPeople{}, fmt.Errorf("the exam officer's place at the school: %w", err)
	}
	return examPeople{learner: learner, officer: officer, admin: admin}, nil
}

func storeMyApplications(s *seeder, tx pgx.Tx, appRoot string, x sampleMyApplications, r sampleExamRequirement, req int64, who examPeople) error {
	for _, a := range x.Applications {
		// Only the centre with an exam officer in the sample acts under its own name; Maple's administrator stands in
		// for the others, whom the page never names.
		reviewer := who.admin
		if a.Slug == x.Candidate.Office.Slug {
			reviewer = who.officer
		}
		if err := storeMyApplication(s, tx, a, r, req, who.learner, reviewer, applicationProof{}); err != nil {
			return fmt.Errorf("application %d: %w", a.ID, err)
		}
		if err := storeExamCandidate(s, tx, a.ID, who.learner, x.Candidate.sampleExamCandidate); err != nil {
			return fmt.Errorf("application %d: %w", a.ID, err)
		}
		if a.Status != "returned" {
			continue
		}
		if err := storeExamDocuments(s, tx, appRoot, a.ID, who.learner, reviewer, x.Candidate.Documents); err != nil {
			return fmt.Errorf("application %d: %w", a.ID, err)
		}
		if _, err := tx.Exec(s.ctx, `UPDATE exam_registration_applications SET correction_due_at = $2, school_note = $3 WHERE id = $1`,
			a.ID, x.Candidate.CorrectionDueAt, a.Events[len(a.Events)-1].Note); err != nil {
			return fmt.Errorf("application %d's correction date: %w", a.ID, err)
		}
	}
	// Later applications are numbered after the design's.
	if _, err := tx.Exec(s.ctx, `SELECT setval(pg_get_serial_sequence('exam_registration_applications', 'id'),
		GREATEST((SELECT max(id) FROM exam_registration_applications), 1))`); err != nil {
		return fmt.Errorf("the application numbers: %w", err)
	}
	return nil
}

// applicationProof is what an application's status rests on: the time of its booked visit, or the board's evidence.
type applicationProof struct {
	slot     *int64
	evidence *sampleExamEvidence
}

// storeMyApplication keeps one application under the design's number, with exactly the design's timeline and what its
// status rests on.
func storeMyApplication(s *seeder, tx pgx.Tx, a sampleMyApplication, r sampleExamRequirement, req, learner, reviewer int64, proof applicationProof) error {
	first, last := a.Events[0].At, a.Events[len(a.Events)-1].At
	var kind, ref, evidenceOn, confirmedBy, confirmedAt any
	if e := proof.evidence; e != nil {
		kind, ref, evidenceOn, confirmedBy, confirmedAt = e.Kind, e.Ref, e.On, reviewer, last
	}
	tag, err := tx.Exec(s.ctx, `INSERT INTO exam_registration_applications (id, learner_id, school_id, exam_code, exam_year,
			requirement_id, status, draft_step, sitting_centre_id, submitted_at, created_at, updated_at, slot_id,
			evidence_kind, evidence_ref, confirmed_by, confirmed_at, evidence_on)
		SELECT $1, $2, p.school_id, $4, $5, $6, $7, 'review', (SELECT id FROM exam_sitting_centres WHERE code = $8), $9, $10, $11, $12,
		       $13, $14, $15, $16, $17::date
		FROM network_profiles p WHERE p.slug = $3
		ON CONFLICT (id) DO UPDATE SET learner_id = EXCLUDED.learner_id, school_id = EXCLUDED.school_id,
		  exam_code = EXCLUDED.exam_code, exam_year = EXCLUDED.exam_year, requirement_id = EXCLUDED.requirement_id,
		  status = EXCLUDED.status, draft_step = EXCLUDED.draft_step, sitting_centre_id = EXCLUDED.sitting_centre_id,
		  submitted_at = EXCLUDED.submitted_at, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at,
		  correction_due_at = NULL, school_note = '', slot_id = EXCLUDED.slot_id,
		  evidence_kind = EXCLUDED.evidence_kind, evidence_ref = EXCLUDED.evidence_ref, confirmed_by = EXCLUDED.confirmed_by,
		  confirmed_at = EXCLUDED.confirmed_at, evidence_on = EXCLUDED.evidence_on`,
		a.ID, learner, a.Slug, r.Exam, r.Year, req, a.Status, a.Sitting, a.submittedAt(), first, last, proof.slot,
		kind, ref, confirmedBy, confirmedAt, evidenceOn)
	if err != nil {
		return fmt.Errorf("the application: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("no school %q in the School Network", a.Slug)
	}
	if _, err := tx.Exec(s.ctx, `DELETE FROM exam_application_events WHERE application_id = $1`, a.ID); err != nil {
		return fmt.Errorf("its earlier timeline: %w", err)
	}
	for _, e := range a.Events {
		actor := learner
		if e.By == "school" {
			actor = reviewer
		}
		if _, err := tx.Exec(s.ctx, `INSERT INTO exam_application_events (application_id, from_status, to_status, actor_id, note, created_at)
			VALUES ($1, $2, $3, $4, $5, $6)`, a.ID, e.From, e.To, actor, e.Note, e.At); err != nil {
			return fmt.Errorf("its timeline: %w", err)
		}
	}
	return nil
}
