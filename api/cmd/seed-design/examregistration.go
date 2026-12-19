package main

// School Connect's national excandidatetion registration as the design draws it (mock learner.examRegistration,
// Edwin's mockups 01 and 06–14): the sample's verified centres get their board centre numbers, sitting venues and
// places for the sitting; Maple's record of the sitting's requirements; and Ruth Nakimuli, an independent learner, with
// her saved schools and her draft application at the centre's annex. Run again, it leaves the same.

import (
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// examBoardNotice is where Maple checks the board's requirements; the sample is checked against it on seeding day.
const examBoardNotice = "https://uneb.ac.ug/"

type sampleExamVenue struct {
	Code     string `json:"code"`
	Name     string `json:"name"`
	Kind     string `json:"kind"`
	Hall     string `json:"hall"`
	Address  string `json:"address"`
	Capacity int    `json:"capacity"`
	// Lat and Lng place the venue on the application's centre plan, when the sample says where it is.
	Lat *float64 `json:"lat"`
	Lng *float64 `json:"lng"`
}

type sampleExamCentre struct {
	Slug         string            `json:"slug"`
	CentreNumber string            `json:"centreNumber"`
	Capacity     int               `json:"capacity"`
	Venues       []sampleExamVenue `json:"venues"`
}

type sampleExamRequirement struct {
	Exam        string `json:"exam"`
	Year        int    `json:"year"`
	Category    string `json:"category"`
	OpensOn     string `json:"opensOn"`
	ClosesOn    string `json:"closesOn"`
	BoardFeeUGX int64  `json:"boardFeeUGX"`
	// RegistrationFeeUGX is the part of the board's fee its notice calls the registration fee.
	RegistrationFeeUGX int64 `json:"registrationFeeUGX"`
	CentreChargeUGX    int64 `json:"centreChargeUGX"`
}

type sampleExamApplication struct {
	ID        int64  `json:"id"`
	Exam      string `json:"exam"`
	Year      int    `json:"year"`
	Status    string `json:"status"`
	DraftStep string `json:"draft_step"`
	School    struct {
		Slug string `json:"slug"`
	} `json:"school"`
	Sitting *struct {
		Code string `json:"code"`
	} `json:"sitting"`
}

type sampleExamRegistration struct {
	Learner struct {
		Name string `json:"name"`
	} `json:"learner"`
	Centres     []sampleExamCentre    `json:"centres"`
	Requirement sampleExamRequirement `json:"requirement"`
	Home        struct {
		Application *sampleExamApplication `json:"application"`
		Saved       []struct {
			Slug string `json:"slug"`
		} `json:"saved"`
	} `json:"home"`
}

func (x sampleExamRegistration) savedSlugs() []string {
	out := make([]string, 0, len(x.Home.Saved))
	for _, s := range x.Home.Saved {
		out = append(out, s.Slug)
	}
	return out
}

func (x sampleExamRegistration) centre(slug string) (sampleExamCentre, bool) {
	for _, c := range x.Centres {
		if c.Slug == slug {
			return c, true
		}
	}
	return sampleExamCentre{}, false
}

func examRegistrationFromExport(raw json.RawMessage) (sampleExamRegistration, error) {
	var x sampleExamRegistration
	if err := json.Unmarshal(raw, &x); err != nil {
		return x, fmt.Errorf("the exam registration sample: %w", err)
	}
	if x.Learner.Name == "" {
		return x, errors.New("the exam registration sample names no learner")
	}
	if app := x.Home.Application; app != nil {
		if _, ok := x.centre(app.School.Slug); !ok {
			return x, fmt.Errorf("the sample's application is through %q, which isn't one of its centres", app.School.Slug)
		}
	}
	return x, nil
}

// seedExamRegistration stores the sample, and lists its independent learner among the design's sign-ins.
func seedExamRegistration(s *seeder, pages pagesExport, now time.Time) error {
	var learner struct {
		ExamRegistration json.RawMessage `json:"examRegistration"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.ExamRegistration) == 0 {
		return fmt.Errorf("the export has no exam registration sample: %v", err)
	}
	x, err := examRegistrationFromExport(learner.ExamRegistration)
	if err != nil {
		return err
	}
	candidate, err := s.person(x.Learner.Name, "student", "")
	if err != nil {
		return err
	}
	// A sample name another design already gives a teacher or an administrator must not make them a candidate.
	var email, role string
	if err := s.pool.QueryRow(s.ctx, `SELECT email, role FROM accounts_user WHERE id = $1`, candidate).Scan(&email, &role); err != nil {
		return fmt.Errorf("the independent learner: %w", err)
	}
	if role != "student" {
		return fmt.Errorf("the exam candidate %q is already the designs' %s: give the candidate a name of their own", x.Learner.Name, role)
	}
	s.accountEmails["independent"] = email
	var admin int64
	if err := s.pool.QueryRow(s.ctx, `SELECT id FROM accounts_user WHERE email = $1`, s.accountEmails["admin"]).Scan(&admin); err != nil {
		return fmt.Errorf("maple's administrator: %w", err)
	}
	return pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		req, err := storeExamRequirement(s, tx, x.Requirement, admin, now)
		if err != nil {
			return err
		}
		for _, c := range x.Centres {
			if err := storeExamCentre(s, tx, c, x.Requirement, admin); err != nil {
				return fmt.Errorf("the centre %s: %w", c.Slug, err)
			}
		}
		if _, err := tx.Exec(s.ctx, `INSERT INTO network_saves (user_id, school_id)
			SELECT $1, school_id FROM network_profiles WHERE slug = ANY($2) ON CONFLICT DO NOTHING`, candidate, x.savedSlugs()); err != nil {
			return fmt.Errorf("her saved schools: %w", err)
		}
		if x.Home.Application == nil {
			return nil
		}
		return storeExamApplication(s, tx, *x.Home.Application, candidate, req)
	})
}

// storeExamRequirement keeps the sitting's live requirements as Maple's first checked version.
func storeExamRequirement(s *seeder, tx pgx.Tx, r sampleExamRequirement, admin int64, now time.Time) (int64, error) {
	var id int64
	err := tx.QueryRow(s.ctx, `SELECT id FROM national_exam_requirements WHERE exam_code = $1 AND exam_year = $2
		AND candidate_category = $3 AND active`, r.Exam, r.Year, r.Category).Scan(&id)
	if err == nil {
		// A design database seeded before the fee split keeps its version and gains the split.
		if _, err := tx.Exec(s.ctx, `UPDATE national_exam_requirements SET registration_fee_ugx = $2 WHERE id = $1`,
			id, r.RegistrationFeeUGX); err != nil {
			return 0, fmt.Errorf("the board's registration fee: %w", err)
		}
		return id, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return 0, fmt.Errorf("the sitting's requirements: %w", err)
	}
	err = tx.QueryRow(s.ctx, `INSERT INTO national_exam_requirements (exam_code, exam_year, candidate_category, version,
			opens_on, closes_on, board_fee_ugx, registration_fee_ugx, source_url, verified_on, verified_by)
		VALUES ($1, $2, $3, 1, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
		r.Exam, r.Year, r.Category, r.OpensOn, r.ClosesOn, r.BoardFeeUGX, r.RegistrationFeeUGX, examBoardNotice,
		now.Format("2006-01-02"), admin).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("the sitting's requirements: %w", err)
	}
	return id, nil
}

func storeExamCentre(s *seeder, tx pgx.Tx, c sampleExamCentre, r sampleExamRequirement, admin int64) error {
	var school int64
	err := tx.QueryRow(s.ctx, `UPDATE network_exam_centres SET centre_number = $2
		WHERE school_id = (SELECT school_id FROM network_profiles WHERE slug = $1) RETURNING school_id`, c.Slug, c.CentreNumber).Scan(&school)
	if err != nil {
		return fmt.Errorf("its centre number (is it a verified centre?): %w", err)
	}
	for _, v := range c.Venues {
		if _, err := tx.Exec(s.ctx, `INSERT INTO exam_sitting_centres (school_id, code, name, kind, hall, address, capacity,
			  map_lat, map_lng, created_by)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
			ON CONFLICT (code) DO UPDATE SET school_id = EXCLUDED.school_id, name = EXCLUDED.name, kind = EXCLUDED.kind,
			  hall = EXCLUDED.hall, address = EXCLUDED.address, capacity = EXCLUDED.capacity,
			  map_lat = EXCLUDED.map_lat, map_lng = EXCLUDED.map_lng`,
			school, v.Code, v.Name, v.Kind, v.Hall, v.Address, v.Capacity, v.Lat, v.Lng, admin); err != nil {
			return fmt.Errorf("the venue %s: %w", v.Code, err)
		}
	}
	_, err = tx.Exec(s.ctx, `INSERT INTO exam_centre_offers (school_id, exam_code, exam_year, capacity, centre_charge_ugx, register_by, updated_by)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		ON CONFLICT (school_id, exam_code, exam_year) DO UPDATE SET capacity = EXCLUDED.capacity,
		  centre_charge_ugx = EXCLUDED.centre_charge_ugx, register_by = EXCLUDED.register_by, updated_at = now()`,
		school, r.Exam, r.Year, c.Capacity, r.CentreChargeUGX, r.ClosesOn, admin)
	if err != nil {
		return fmt.Errorf("its places for the sitting: %w", err)
	}
	return nil
}

// storeExamApplication keeps the design's application under the design's own number.
func storeExamApplication(s *seeder, tx pgx.Tx, a sampleExamApplication, learner, req int64) error {
	var sitting *string
	if a.Sitting != nil {
		sitting = &a.Sitting.Code
	}
	_, err := tx.Exec(s.ctx, `INSERT INTO exam_registration_applications (id, learner_id, school_id, exam_code, exam_year,
			requirement_id, status, draft_step, sitting_centre_id)
		SELECT $1, $2, p.school_id, $4, $5, $6, $7, $8, (SELECT id FROM exam_sitting_centres WHERE code = $9)
		FROM network_profiles p WHERE p.slug = $3
		ON CONFLICT (id) DO UPDATE SET learner_id = EXCLUDED.learner_id, school_id = EXCLUDED.school_id,
		  exam_code = EXCLUDED.exam_code, exam_year = EXCLUDED.exam_year, requirement_id = EXCLUDED.requirement_id,
		  status = EXCLUDED.status, draft_step = EXCLUDED.draft_step, sitting_centre_id = EXCLUDED.sitting_centre_id, updated_at = now()`,
		a.ID, learner, a.School.Slug, a.Exam, a.Year, req, a.Status, a.DraftStep, sitting)
	if err != nil {
		return fmt.Errorf("her application: %w", err)
	}
	// Later applications are numbered after the design's.
	if _, err := tx.Exec(s.ctx, `SELECT setval(pg_get_serial_sequence('exam_registration_applications', 'id'),
		GREATEST((SELECT max(id) FROM exam_registration_applications), 1))`); err != nil {
		return fmt.Errorf("the application numbers: %w", err)
	}
	_, err = tx.Exec(s.ctx, `INSERT INTO exam_application_events (application_id, to_status, actor_id, note)
		SELECT $1, 'draft', $2, 'Application started.'
		WHERE NOT EXISTS (SELECT 1 FROM exam_application_events WHERE application_id = $1)`, a.ID, learner)
	if err != nil {
		return fmt.Errorf("her application's timeline: %w", err)
	}
	return nil
}
