package main

// School Connect's national examination registration as the design draws it (mock learner.examRegistration,
// Edwin's mockups 01 and 06–14): the sample's verified centres get their board centre numbers, sitting venues and
// places for the sitting; Maple's record of the sitting's requirements; and Ruth Nakimuli, an independent learner, with
// her saved schools and her draft application at the centre's annex. Run again, it leaves the same.

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"slices"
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
	// Practicals are the practicals the centre runs for the sitting, by curriculum subject code.
	Practicals []string `json:"practicals"`
	// ChargeUGX is what the centre adds to the board's fee, when it isn't the sitting's usual charge.
	ChargeUGX *int64 `json:"chargeUGX"`
	// Rates are its pass rates in the examination, a year each from the sample's first year.
	Rates []int `json:"rates"`
}

func (c sampleExamCentre) charge(r sampleExamRequirement) int64 {
	if c.ChargeUGX != nil {
		return *c.ChargeUGX
	}
	return r.CentreChargeUGX
}

type sampleExamRequirement struct {
	Exam     string `json:"exam"`
	Year     int    `json:"year"`
	Category string `json:"category"`
	OpensOn  string `json:"opensOn"`
	ClosesOn string `json:"closesOn"`
	// ExamsStartOn is the day of the first paper.
	ExamsStartOn *string `json:"examsStartOn"`
	BoardFeeUGX  int64   `json:"boardFeeUGX"`
	// RegistrationFeeUGX is the part of the board's fee its notice calls the registration fee.
	RegistrationFeeUGX int64 `json:"registrationFeeUGX"`
	CentreChargeUGX    int64 `json:"centreChargeUGX"`
	// PracticalSubjects are the sitting's subjects with a practical paper.
	PracticalSubjects []string `json:"practicalSubjects"`
	// Documents are what the sitting asks each candidate to send, stored as they are.
	Documents []sampleExamDocumentSpec `json:"documents"`
}

type sampleExamDocumentSpec struct {
	Key      string `json:"key"`
	Label    string `json:"label"`
	Required bool   `json:"required"`
}

// sampleExamDocument is a file the candidate sent for one of the sitting's documents.
type sampleExamDocument struct {
	Key      string    `json:"key"`
	FileName string    `json:"fileName"`
	At       time.Time `json:"at"`
	File     struct {
		Path string `json:"$asset"`
	} `json:"file"`
	// Status and Note are the centre's answer on it; a file nobody has checked yet leaves them out.
	Status string `json:"status"`
	Note   string `json:"note"`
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

// sampleExamCandidate is what the candidate typed on the Candidate step, and their guardian's consent, which the
// seeder records as given by the guardian's own parent account, linked to the candidate.
type sampleExamCandidate struct {
	Personal json.RawMessage `json:"personal"`
	Academic json.RawMessage `json:"academic"`
	Guardian json.RawMessage `json:"guardian"`
	Consent  *struct {
		By          string    `json:"by"`
		At          time.Time `json:"at"`
		RequestedAt time.Time `json:"requestedAt"`
	} `json:"consent"`
	// Subjects are her subjects for the sitting, by curriculum code.
	Subjects []string `json:"subjects"`
	// Documents are the files she sent on the Documents step.
	Documents []sampleExamDocument `json:"documents"`
}

type sampleGuardian struct {
	Name         string `json:"name"`
	Relationship string `json:"relationship"`
}

func (c sampleExamCandidate) guardian() sampleGuardian {
	var g sampleGuardian
	_ = json.Unmarshal(c.Guardian, &g)
	return g
}

func (c sampleExamCandidate) guardianName() string { return c.guardian().Name }

// relationship is what the parent who gave consent is to the candidate.
func (c sampleExamCandidate) relationship() string {
	return cmp.Or(c.guardian().Relationship, "mother")
}

type sampleExamRegistration struct {
	Learner struct {
		Name string `json:"name"`
	} `json:"learner"`
	Centres []sampleExamCentre `json:"centres"`
	// CentresAbroad are verified centres in other countries, listed in the International Exam Centre Directory.
	CentresAbroad []sampleExamCentre `json:"centresAbroad"`
	// CentreResults is where the centres' yearly pass rates start, and their evidence.
	CentreResults sampleCentreResults   `json:"centreResults"`
	Requirement   sampleExamRequirement `json:"requirement"`
	Home          struct {
		Application *sampleExamApplication `json:"application"`
		Saved       []struct {
			Slug string `json:"slug"`
		} `json:"saved"`
	} `json:"home"`
	// Discover holds the district the candidate measures distances from.
	Discover struct {
		Near string `json:"near"`
	} `json:"discover"`
	Candidate      *sampleExamCandidate `json:"candidate"`
	MyApplications json.RawMessage      `json:"myApplications"`
	Visit          json.RawMessage      `json:"visit"`
	Confirmed      json.RawMessage      `json:"confirmed"`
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
	if c := x.Candidate; c != nil && c.Consent != nil && c.Consent.By != c.guardianName() {
		return x, fmt.Errorf("the sample's consent is from %q, not the guardian she named, %q", c.Consent.By, c.guardianName())
	}
	if x.Candidate != nil {
		for _, d := range x.Candidate.Documents {
			if !slices.ContainsFunc(x.Requirement.Documents, func(s sampleExamDocumentSpec) bool { return s.Key == d.Key }) {
				return x, fmt.Errorf("the candidate sent %q, which the sitting doesn't ask for", d.Key)
			}
			if d.File.Path == "" {
				return x, fmt.Errorf("the candidate's %q has no file", d.Key)
			}
		}
	}
	if app := x.Home.Application; app != nil {
		c, ok := x.centre(app.School.Slug)
		if !ok {
			return x, fmt.Errorf("the sample's application is through %q, which isn't one of its centres", app.School.Slug)
		}
		if x.Candidate != nil {
			for _, code := range x.Candidate.Subjects {
				if slices.Contains(x.Requirement.PracticalSubjects, code) && !slices.Contains(c.Practicals, code) {
					return x, fmt.Errorf("the candidate takes %s, whose practical %s doesn't run", code, c.Slug)
				}
			}
		}
	}
	return x, nil
}

// seedExamRegistration stores the sample, and lists its independent learner among the design's sign-ins.
func seedExamRegistration(s *seeder, pages pagesExport, appRoot string, now time.Time) error {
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
	mine, err := myApplicationsFromExport(x.MyApplications)
	if err != nil {
		return err
	}
	people, err := myApplicationsPeople(s, mine, admin)
	if err != nil {
		return err
	}
	visit, err := examVisitFromExport(x.Visit)
	if err != nil {
		return err
	}
	visitor, err := examVisitor(s, visit)
	if err != nil {
		return err
	}
	confirmed, err := examConfirmedFromExport(x.Confirmed)
	if err != nil {
		return err
	}
	registered, err := examRegistered(s, confirmed)
	if err != nil {
		return err
	}
	prospectuses, err := sampleProspectuses(pages)
	if err != nil {
		return err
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
			if err := storeCentreResults(s.ctx, tx, mediaBlobs(), appRoot, x.Requirement.Exam, c, x.CentreResults, prospectuses[c.Slug].Grades, admin); err != nil {
				return fmt.Errorf("the centre %s: %w", c.Slug, err)
			}
		}
		for _, c := range x.CentresAbroad {
			if _, err := storeCentreVenues(s, tx, c, admin); err != nil {
				return fmt.Errorf("the centre %s: %w", c.Slug, err)
			}
		}
		if _, err := tx.Exec(s.ctx, `INSERT INTO network_prefs (user_id, district) VALUES ($1, $2)
			ON CONFLICT (user_id) DO UPDATE SET district = EXCLUDED.district`, candidate, x.Discover.Near); err != nil {
			return fmt.Errorf("her district: %w", err)
		}
		if _, err := tx.Exec(s.ctx, `INSERT INTO network_saves (user_id, school_id)
			SELECT $1, school_id FROM network_profiles WHERE slug = ANY($2) ON CONFLICT DO NOTHING`, candidate, x.savedSlugs()); err != nil {
			return fmt.Errorf("her saved schools: %w", err)
		}
		if err := storeMyApplications(s, tx, appRoot, mine, x.Requirement, req, people); err != nil {
			return err
		}
		if err := storeExamVisit(s, tx, appRoot, visit, x.Requirement, req, visitor, people.officer); err != nil {
			return fmt.Errorf("the exam visit: %w", err)
		}
		if err := storeExamConfirmed(s, tx, appRoot, confirmed, x.Requirement, req, registered, people.officer, admin, now); err != nil {
			return fmt.Errorf("the confirmed registration: %w", err)
		}
		if x.Home.Application == nil {
			return nil
		}
		if err := storeExamApplication(s, tx, *x.Home.Application, candidate, req); err != nil {
			return err
		}
		if x.Candidate == nil {
			return nil
		}
		if err := storeExamCandidate(s, tx, x.Home.Application.ID, candidate, *x.Candidate); err != nil {
			return err
		}
		return storeExamDocuments(s, tx, appRoot, x.Home.Application.ID, candidate, admin, x.Candidate.Documents)
	})
}

// storeExamRequirement keeps the sitting's live requirements as Maple's first checked version.
func storeExamRequirement(s *seeder, tx pgx.Tx, r sampleExamRequirement, admin int64, now time.Time) (int64, error) {
	documents, err := json.Marshal(append([]sampleExamDocumentSpec{}, r.Documents...))
	if err != nil {
		return 0, fmt.Errorf("the sitting's documents: %w", err)
	}
	var id int64
	err = tx.QueryRow(s.ctx, `SELECT id FROM national_exam_requirements WHERE exam_code = $1 AND exam_year = $2
		AND candidate_category = $3 AND active`, r.Exam, r.Year, r.Category).Scan(&id)
	if err == nil {
		// A design database seeded before the fee split keeps its version and gains the split, practicals, documents and exam day.
		if _, err := tx.Exec(s.ctx, `UPDATE national_exam_requirements SET registration_fee_ugx = $2, practical_subjects = $3, documents = $4,
			exams_start_on = $5 WHERE id = $1`, id, r.RegistrationFeeUGX, nonNilCodes(r.PracticalSubjects), documents, r.ExamsStartOn); err != nil {
			return 0, fmt.Errorf("the board's registration fee: %w", err)
		}
		return id, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return 0, fmt.Errorf("the sitting's requirements: %w", err)
	}
	err = tx.QueryRow(s.ctx, `INSERT INTO national_exam_requirements (exam_code, exam_year, candidate_category, version,
			opens_on, closes_on, board_fee_ugx, registration_fee_ugx, source_url, verified_on, verified_by, practical_subjects, documents, exams_start_on)
		VALUES ($1, $2, $3, 1, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
		r.Exam, r.Year, r.Category, r.OpensOn, r.ClosesOn, r.BoardFeeUGX, r.RegistrationFeeUGX, examBoardNotice,
		now.Format("2006-01-02"), admin, nonNilCodes(r.PracticalSubjects), documents, r.ExamsStartOn).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("the sitting's requirements: %w", err)
	}
	return id, nil
}

func storeExamCentre(s *seeder, tx pgx.Tx, c sampleExamCentre, r sampleExamRequirement, admin int64) error {
	school, err := storeCentreVenues(s, tx, c, admin)
	if err != nil {
		return err
	}
	_, err = tx.Exec(s.ctx, `INSERT INTO exam_centre_offers (school_id, exam_code, exam_year, capacity, centre_charge_ugx, register_by,
		  updated_by, practical_subjects)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		ON CONFLICT (school_id, exam_code, exam_year) DO UPDATE SET capacity = EXCLUDED.capacity, rooms = NULL, room_capacity = NULL,
		  centre_charge_ugx = EXCLUDED.centre_charge_ugx, register_by = EXCLUDED.register_by,
		  practical_subjects = EXCLUDED.practical_subjects, updated_at = now()`,
		school, r.Exam, r.Year, c.Capacity, c.charge(r), r.ClosesOn, admin, nonNilCodes(c.Practicals))
	if err != nil {
		return fmt.Errorf("its places for the sitting: %w", err)
	}
	return nil
}

// storeCentreVenues keeps a verified centre's number and where its candidates sit, and returns its school.
func storeCentreVenues(s *seeder, tx pgx.Tx, c sampleExamCentre, admin int64) (int64, error) {
	var school int64
	err := tx.QueryRow(s.ctx, `UPDATE network_exam_centres SET centre_number = $2, external = true
		WHERE school_id = (SELECT school_id FROM network_profiles WHERE slug = $1) RETURNING school_id`, c.Slug, c.CentreNumber).Scan(&school)
	if err != nil {
		return 0, fmt.Errorf("its centre number (is it a verified centre?): %w", err)
	}
	for _, v := range c.Venues {
		if _, err := tx.Exec(s.ctx, `INSERT INTO exam_sitting_centres (school_id, code, name, kind, hall, address, capacity,
			  map_lat, map_lng, created_by, verified_at, verified_by)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now(), $10)
			ON CONFLICT (code) DO UPDATE SET school_id = EXCLUDED.school_id, name = EXCLUDED.name, kind = EXCLUDED.kind,
			  hall = EXCLUDED.hall, address = EXCLUDED.address, capacity = EXCLUDED.capacity,
			  map_lat = EXCLUDED.map_lat, map_lng = EXCLUDED.map_lng,
			  verified_at = COALESCE(exam_sitting_centres.verified_at, EXCLUDED.verified_at), verified_by = COALESCE(exam_sitting_centres.verified_by, EXCLUDED.verified_by)`,
			school, v.Code, v.Name, v.Kind, v.Hall, v.Address, v.Capacity, v.Lat, v.Lng, admin); err != nil {
			return 0, fmt.Errorf("the venue %s: %w", v.Code, err)
		}
	}
	return school, nil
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

// storeExamCandidate keeps the candidate's typed details on the application and, when the sample's guardian
// consented, links the guardian's parent account to the candidate and records the consent as theirs.
func storeExamCandidate(s *seeder, tx pgx.Tx, app, learner int64, c sampleExamCandidate) error {
	obj := func(raw json.RawMessage) []byte {
		if len(raw) == 0 {
			return []byte("{}")
		}
		return raw
	}
	if _, err := tx.Exec(s.ctx, `UPDATE exam_registration_applications SET personal = $2, academic = $3, guardian = $4, subjects = $5 WHERE id = $1`,
		app, obj(c.Personal), obj(c.Academic), obj(c.Guardian), nonNilCodes(c.Subjects)); err != nil {
		return fmt.Errorf("her details: %w", err)
	}
	if c.Consent == nil {
		return nil
	}
	parent, err := s.person(c.Consent.By, "parent", "")
	if err != nil {
		return err
	}
	if _, err := tx.Exec(s.ctx, `INSERT INTO parent_portal_parentstudentlink (relationship_type, consent_status, linked_at, parent_profile_id, student_profile_id)
		SELECT $3, 'approved', now(), pp.id, sp.id FROM accounts_parentprofile pp, accounts_studentprofile sp
		WHERE pp.user_id = $1 AND sp.user_id = $2
		  AND NOT EXISTS (SELECT 1 FROM parent_portal_parentstudentlink l WHERE l.parent_profile_id = pp.id AND l.student_profile_id = sp.id)`,
		parent, learner, c.relationship()); err != nil {
		return fmt.Errorf("the parent's link: %w", err)
	}
	if _, err := tx.Exec(s.ctx, `UPDATE exam_registration_applications SET guardian_consent_requested_at = $2,
		guardian_consent_decision = 'approved', guardian_consent_by = $3, guardian_consent_at = $4 WHERE id = $1`,
		app, c.Consent.RequestedAt, parent, c.Consent.At); err != nil {
		return fmt.Errorf("the parent's consent: %w", err)
	}
	return nil
}

// storeExamDocuments keeps the files she sent, each as the current one for its document. A file sent since the last
// seeding is marked replaced, as a newer upload would. The reviewer is who answered on the files the centre checked.
func storeExamDocuments(s *seeder, tx pgx.Tx, appRoot string, app, learner, reviewer int64, docs []sampleExamDocument) error {
	if _, err := tx.Exec(s.ctx, `UPDATE exam_application_documents SET status = 'replaced' WHERE application_id = $1`, app); err != nil {
		return fmt.Errorf("her earlier documents: %w", err)
	}
	blobs := mediaBlobs()
	for _, d := range docs {
		file, err := assetFile(appRoot, d.File.Path)
		if err != nil {
			return err
		}
		data, err := os.ReadFile(file) // #nosec G304 -- a sample file inside the app folder (assetFile)
		if err != nil {
			return fmt.Errorf("her %s: %w", d.Key, err)
		}
		blob := fmt.Sprintf("exam-documents/%d/design-%s", app, d.Key)
		if err := blobs.Put(s.ctx, blob, data); err != nil {
			return fmt.Errorf("her %s: %w", d.Key, err)
		}
		mime := http.DetectContentType(data)
		tag, err := tx.Exec(s.ctx, `UPDATE exam_application_documents SET status = 'pending', review_note = '', reviewed_by = NULL,
			file_name = $3, mime_type = $4, size_bytes = $5, created_at = $6 WHERE application_id = $1 AND blob_key = $2`,
			app, blob, d.FileName, mime, len(data), d.At)
		if err == nil && tag.RowsAffected() == 0 {
			_, err = tx.Exec(s.ctx, `INSERT INTO exam_application_documents (application_id, doc_key, file_name, mime_type, size_bytes,
				blob_key, uploaded_by, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
				app, d.Key, d.FileName, mime, len(data), blob, learner, d.At)
		}
		if err == nil && d.Status != "" {
			_, err = tx.Exec(s.ctx, `UPDATE exam_application_documents SET status = $3, review_note = $4, reviewed_by = $5
				WHERE application_id = $1 AND blob_key = $2`, app, blob, d.Status, d.Note, reviewer)
		}
		if err != nil {
			return fmt.Errorf("her %s: %w", d.Key, err)
		}
	}
	return nil
}

func nonNilCodes(codes []string) []string {
	if codes == nil {
		return []string{}
	}
	return codes
}
