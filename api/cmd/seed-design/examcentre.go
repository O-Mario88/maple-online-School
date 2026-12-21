package main

// The school's Exam centre setup as the design draws it (mock schoolAdmin.examCentre, Edwin's mockup 15): Lakeview's
// rooms, how its venues share them, the documents Maple accepted and the dates it proposes. The centre, its venues and
// the sitting are already stored (examregistration.go); the two samples must tell the same story. Run again, it leaves
// the same.

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
)

type sampleCentreFile struct {
	FileName   string    `json:"file_name"`
	SizeBytes  int       `json:"size_bytes"`
	Status     string    `json:"status"`
	Note       string    `json:"note"`
	UploadedAt time.Time `json:"uploaded_at"`
}

type sampleCentreSetup struct {
	Centre struct {
		Name         string `json:"name"`
		CentreNumber string `json:"centre_number"`
	} `json:"centre"`
	Exam   string `json:"exam"`
	Year   int    `json:"year"`
	Window struct {
		ClosesOn string `json:"closes_on"`
	} `json:"window"`
	Fees struct {
		Board      int64 `json:"board_ugx"`
		Inspection int64 `json:"inspection_ugx"`
		Annex      int64 `json:"annex_ugx"`
	} `json:"fees"`
	Offer struct {
		Rooms        int    `json:"rooms"`
		RoomCapacity int    `json:"room_capacity"`
		Capacity     int    `json:"capacity"`
		Charge       int64  `json:"centre_charge_ugx"`
		RegisterBy   string `json:"register_by"`
	} `json:"offer"`
	Venues []struct {
		ID     int64  `json:"id"`
		Code   string `json:"code"`
		Places int    `json:"places"`
	} `json:"venues"`
	Documents []struct {
		sampleExamDocumentSpec
		File *sampleCentreFile `json:"file"`
	} `json:"documents"`
	Visits []struct {
		Kind     string    `json:"kind"`
		Venue    *int64    `json:"venue"`
		StartsAt time.Time `json:"starts_at"`
	} `json:"visits"`
}

func (x sampleCentreSetup) venueCode(id int64) string {
	for _, v := range x.Venues {
		if v.ID == id {
			return v.Code
		}
	}
	return ""
}

// centreSetupFromExport reads the sample and refuses one that disagrees with itself or with the learners' exam pages.
func centreSetupFromExport(raw json.RawMessage, exams sampleExamRegistration) (sampleCentreSetup, error) {
	var x sampleCentreSetup
	if err := json.Unmarshal(raw, &x); err != nil {
		return x, fmt.Errorf("the exam centre sample: %w", err)
	}
	var centre *sampleExamCentre
	for i, c := range exams.Centres {
		if c.CentreNumber == x.Centre.CentreNumber {
			centre = &exams.Centres[i]
		}
	}
	if centre == nil {
		return x, fmt.Errorf("the exam centre sample is %q, which isn't one of the learners' centres", x.Centre.CentreNumber)
	}
	r, o := exams.Requirement, x.Offer
	if x.Exam != r.Exam || x.Year != r.Year || x.Window.ClosesOn != r.ClosesOn || x.Fees.Board != r.BoardFeeUGX {
		return x, errors.New("the exam centre sample's sitting isn't the one the learners' pages show")
	}
	if o.Rooms*o.RoomCapacity != o.Capacity || o.Capacity != centre.Capacity || o.Charge != centre.charge(r) {
		return x, fmt.Errorf("the exam centre sample has %d rooms of %d at %d, but the learners see %d places at %d", o.Rooms, o.RoomCapacity, o.Charge, centre.Capacity, centre.charge(r))
	}
	shared := 0
	for _, v := range x.Venues {
		shared += v.Places
	}
	if shared != o.Capacity {
		return x, fmt.Errorf("the exam centre sample's venues share %d of its %d places", shared, o.Capacity)
	}
	for _, v := range x.Visits {
		if v.Venue != nil && x.venueCode(*v.Venue) == "" {
			return x, fmt.Errorf("the exam centre sample proposes a visit to venue %d, which it doesn't have", *v.Venue)
		}
	}
	return x, nil
}

// seedExamCentreSetup stores the setup as the centre's own exam officer would have, and Maple's answer on its files.
func seedExamCentreSetup(s *seeder, pages pagesExport) error {
	var learner struct {
		ExamRegistration json.RawMessage `json:"examRegistration"`
	}
	var admin struct {
		ExamCentre json.RawMessage `json:"examCentre"`
	}
	if err := errors.Join(json.Unmarshal(pages.Pages["learner"], &learner), json.Unmarshal(pages.Pages["schoolAdmin"], &admin)); err != nil {
		return fmt.Errorf("the exam centre sample: %w", err)
	}
	exams, err := examRegistrationFromExport(learner.ExamRegistration)
	if err != nil {
		return err
	}
	x, err := centreSetupFromExport(admin.ExamCentre, exams)
	if err != nil {
		return err
	}
	return pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		var school, officer, maple int64
		if err := tx.QueryRow(s.ctx, `SELECT c.school_id, o.id, m.id FROM network_exam_centres c, accounts_user o, accounts_user m
			WHERE c.centre_number = $1 AND o.email = $2 AND m.email = $3`, x.Centre.CentreNumber, s.accountEmails["exam_officer"], s.accountEmails["admin"]).
			Scan(&school, &officer, &maple); err != nil {
			return fmt.Errorf("the centre and its officer: %w", err)
		}
		if err := storeCentreRequirement(s, tx, x); err != nil {
			return err
		}
		if err := storeCentreRooms(s, tx, x, school); err != nil {
			return err
		}
		if err := storeCentreFiles(s, tx, x, school, officer, maple); err != nil {
			return err
		}
		for _, v := range x.Visits {
			var code *string
			if v.Venue != nil {
				c := x.venueCode(*v.Venue)
				code = &c
			}
			if _, err := tx.Exec(s.ctx, `INSERT INTO exam_centre_visits (school_id, exam_code, exam_year, kind, sitting_centre_id, starts_at, proposed_by)
				VALUES ($1, $2, $3, $4, (SELECT id FROM exam_sitting_centres WHERE code = $5), $6, $7)
				ON CONFLICT (school_id, exam_code, exam_year, kind, sitting_centre_id) DO UPDATE SET starts_at = EXCLUDED.starts_at`,
				school, x.Exam, x.Year, v.Kind, code, v.StartsAt, officer); err != nil {
				return fmt.Errorf("the centre's %s: %w", v.Kind, err)
			}
		}
		// The sample has nothing waiting: what a trial of the page sent is answered.
		if _, err := tx.Exec(s.ctx, `UPDATE exam_centre_submissions SET status = 'approved', decided_by = $4, decided_at = now()
			WHERE school_id = $1 AND exam_code = $2 AND exam_year = $3 AND status = 'submitted'`, school, x.Exam, x.Year, maple); err != nil {
			return fmt.Errorf("the centre's submissions: %w", err)
		}
		return nil
	})
}

func storeCentreRequirement(s *seeder, tx pgx.Tx, x sampleCentreSetup) error {
	specs := []sampleExamDocumentSpec{}
	for _, d := range x.Documents {
		specs = append(specs, d.sampleExamDocumentSpec)
	}
	documents, err := json.Marshal(specs)
	if err != nil {
		return fmt.Errorf("the centre's documents: %w", err)
	}
	if _, err := tx.Exec(s.ctx, `UPDATE national_exam_requirements SET centre_documents = $3, centre_inspection_fee_ugx = $4, annex_fee_ugx = $5
		WHERE exam_code = $1 AND exam_year = $2 AND candidate_category = 'private' AND active`, x.Exam, x.Year, documents, x.Fees.Inspection, x.Fees.Annex); err != nil {
		return fmt.Errorf("what the sitting asks of centres: %w", err)
	}
	return nil
}

func storeCentreRooms(s *seeder, tx pgx.Tx, x sampleCentreSetup, school int64) error {
	if _, err := tx.Exec(s.ctx, `UPDATE exam_centre_offers SET rooms = $4, room_capacity = $5, capacity = $6, register_by = $7
		WHERE school_id = $1 AND exam_code = $2 AND exam_year = $3`, school, x.Exam, x.Year, x.Offer.Rooms, x.Offer.RoomCapacity, x.Offer.Capacity, x.Offer.RegisterBy); err != nil {
		return fmt.Errorf("the centre's rooms: %w", err)
	}
	for _, v := range x.Venues {
		if _, err := tx.Exec(s.ctx, `INSERT INTO exam_offer_venues (school_id, exam_code, exam_year, sitting_centre_id, places)
			SELECT $1, $2, $3, id, $5 FROM exam_sitting_centres WHERE code = $4 AND school_id = $1
			ON CONFLICT (school_id, exam_code, exam_year, sitting_centre_id) DO UPDATE SET places = EXCLUDED.places`,
			school, x.Exam, x.Year, v.Code, v.Places); err != nil {
			return fmt.Errorf("the places at %s: %w", v.Code, err)
		}
	}
	return nil
}

// storeCentreFiles writes each sample document as a one-page PDF, the current one for its kind.
func storeCentreFiles(s *seeder, tx pgx.Tx, x sampleCentreSetup, school, officer, maple int64) error {
	if _, err := tx.Exec(s.ctx, `UPDATE exam_centre_documents SET status = 'replaced' WHERE school_id = $1 AND exam_code = $2 AND exam_year = $3`,
		school, x.Exam, x.Year); err != nil {
		return fmt.Errorf("the centre's earlier files: %w", err)
	}
	blobs := mediaBlobs()
	for _, d := range x.Documents {
		if d.File == nil {
			continue
		}
		data := centreFilePDF(d.Label, x)
		blob := fmt.Sprintf("exam-centres/%d/design-%s-%d-%s", school, x.Exam, x.Year, d.Key)
		if err := blobs.Put(s.ctx, blob, data); err != nil {
			return fmt.Errorf("the centre's %s: %w", d.Key, err)
		}
		if _, err := tx.Exec(s.ctx, `INSERT INTO exam_centre_documents (school_id, exam_code, exam_year, doc_key, file_name, mime_type, size_bytes,
				blob_key, status, review_note, reviewed_by, uploaded_by, created_at)
			VALUES ($1, $2, $3, $4, $5, 'application/pdf', $6, $7, $8, $9, $10, $11, $12)
			ON CONFLICT (blob_key) DO UPDATE SET file_name = EXCLUDED.file_name, size_bytes = EXCLUDED.size_bytes, status = EXCLUDED.status,
			  review_note = EXCLUDED.review_note, reviewed_by = EXCLUDED.reviewed_by, created_at = EXCLUDED.created_at`,
			school, x.Exam, x.Year, d.Key, d.File.FileName, len(data), blob, d.File.Status, d.File.Note, maple, officer, d.File.UploadedAt); err != nil {
			return fmt.Errorf("the centre's %s: %w", d.Key, err)
		}
	}
	return nil
}

func centreFilePDF(label string, x sampleCentreSetup) []byte {
	return samplePagePDF(label,
		fmt.Sprintf("%s (%s)", x.Centre.Name, x.Centre.CentreNumber),
		fmt.Sprintf("%s %d: %d rooms of %d candidates", x.Exam, x.Year, x.Offer.Rooms, x.Offer.RoomCapacity))
}

// samplePagePDF is a one-page document with a title and a few lines, which says it is a sample.
func samplePagePDF(title string, lines ...string) []byte {
	p := pdfdoc.New()
	p.Text(pdfdoc.MarginX, title, true, 18)
	p.Next(24)
	p.Rule()
	p.Next(16)
	for _, line := range append(slices.Clone(lines), "Sample document of Maple's design database.") {
		p.Text(pdfdoc.MarginX, line, false, 11)
		p.Next(18)
	}
	return p.Bytes()
}
