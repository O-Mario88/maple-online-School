package main

// The school's application review as the design draws it (mock schoolAdmin.examReview, Edwin's mockup 16): the
// candidates whose applications wait at Lakeview, each with a parent who gave consent, the files they sent and their
// timeline. Asha Namutebi's application is one of the queue too, stored with her own page (myapplications.go). Run
// again, it puts every one of them back as the design has them.

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

type sampleReviewCandidate struct {
	sampleMyApplication
	sampleExamCandidate
	Learner struct {
		Name string `json:"name"`
	} `json:"learner"`
	CorrectionDueAt *time.Time `json:"correctionDueAt"`
}

type sampleExamReview struct {
	Candidates []sampleReviewCandidate `json:"candidates"`
	Queue      struct {
		Exam  string `json:"exam"`
		Year  int    `json:"year"`
		Count int    `json:"count"`
	} `json:"queue"`
}

// inReview are the states the page's queue holds.
var inReview = []string{"submitted", "under_review", "info_required", "returned"}

// examReviewFromExport reads the sample and refuses one that disagrees with itself or with the learners' exam pages.
func examReviewFromExport(raw json.RawMessage, exams sampleExamRegistration, mine sampleMyApplications) (sampleExamReview, error) {
	var x sampleExamReview
	if err := json.Unmarshal(raw, &x); err != nil {
		return x, fmt.Errorf("the application review sample: %w", err)
	}
	if x.Queue.Exam != exams.Requirement.Exam || x.Queue.Year != exams.Requirement.Year {
		return x, errors.New("the application review sample's sitting isn't the one the learners' pages show")
	}
	waiting := 0
	for _, a := range mine.Applications {
		if a.Slug == mine.Candidate.Office.Slug && slices.Contains(inReview, a.Status) {
			waiting++
		}
	}
	seen := map[int64]bool{}
	for _, c := range x.Candidates {
		if err := c.check(); err != nil {
			return x, err
		}
		if seen[c.ID] || slices.ContainsFunc(mine.Applications, func(a sampleMyApplication) bool { return a.ID == c.ID }) {
			return x, fmt.Errorf("application %d is in the samples twice", c.ID)
		}
		seen[c.ID] = true
		if (c.Status == "returned") != (c.CorrectionDueAt != nil) {
			return x, fmt.Errorf("application %d: a correction has a date, and nothing else does", c.ID)
		}
		if slices.Contains(inReview, c.Status) {
			waiting++
		}
	}
	if waiting != x.Queue.Count {
		return x, fmt.Errorf("the application review sample counts %d in its queue, but its candidates make %d", x.Queue.Count, waiting)
	}
	return x, nil
}

// seedExamReview stores the queue's candidates as if each had applied, and the centre's exam officer had answered.
func seedExamReview(s *seeder, pages pagesExport, appRoot string) error {
	var learner struct {
		ExamRegistration json.RawMessage `json:"examRegistration"`
	}
	var admin struct {
		ExamReview json.RawMessage `json:"examReview"`
	}
	if err := errors.Join(json.Unmarshal(pages.Pages["learner"], &learner), json.Unmarshal(pages.Pages["schoolAdmin"], &admin)); err != nil {
		return fmt.Errorf("the application review sample: %w", err)
	}
	exams, err := examRegistrationFromExport(learner.ExamRegistration)
	if err != nil {
		return err
	}
	mine, err := myApplicationsFromExport(exams.MyApplications)
	if err != nil {
		return err
	}
	x, err := examReviewFromExport(admin.ExamReview, exams, mine)
	if err != nil {
		return err
	}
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
			s.accountEmails["exam_officer"], x.Queue.Exam, x.Queue.Year).Scan(&officer, &req); err != nil {
			return fmt.Errorf("the exam officer and the sitting: %w", err)
		}
		for i, c := range x.Candidates {
			if err := storeReviewCandidate(s, tx, appRoot, c, exams.Requirement, req, learners[i], officer); err != nil {
				return fmt.Errorf("application %d: %w", c.ID, err)
			}
		}
		// Later applications are numbered after the design's.
		if _, err := tx.Exec(s.ctx, `SELECT setval(pg_get_serial_sequence('exam_registration_applications', 'id'),
			(SELECT max(id) FROM exam_registration_applications))`); err != nil {
			return fmt.Errorf("the application numbers: %w", err)
		}
		return nil
	})
}

func storeReviewCandidate(s *seeder, tx pgx.Tx, appRoot string, c sampleReviewCandidate, r sampleExamRequirement, req, learner, officer int64) error {
	if err := storeMyApplication(s, tx, c.sampleMyApplication, r, req, learner, officer, applicationProof{}); err != nil {
		return err
	}
	if err := storeExamCandidate(s, tx, c.ID, learner, c.sampleExamCandidate); err != nil {
		return err
	}
	if err := storeExamDocuments(s, tx, appRoot, c.ID, learner, officer, c.Documents); err != nil {
		return err
	}
	if c.CorrectionDueAt == nil {
		return nil
	}
	if _, err := tx.Exec(s.ctx, `UPDATE exam_registration_applications SET correction_due_at = $2, school_note = $3 WHERE id = $1`,
		c.ID, c.CorrectionDueAt, c.Events[len(c.Events)-1].Note); err != nil {
		return fmt.Errorf("the correction: %w", err)
	}
	return nil
}
