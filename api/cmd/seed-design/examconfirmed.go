package main

// The confirmed registration's sample (mock learner.examRegistration.confirmed, Edwin's mockup 14): a candidate whose
// candidate number from the board the centre recorded, and the sitting's timetable. Run again, it puts them back as the
// design has them and leaves any other papers Maple recorded.

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// sampleExamEvidence is the board's evidence of a registration, as the centre recorded it.
type sampleExamEvidence struct {
	Kind string `json:"kind"`
	Ref  string `json:"ref"`
	// On is the date the board put on it.
	On string `json:"on"`
}

type sampleExamPaper struct {
	Subject string `json:"subject"`
	Name    string `json:"name"`
	SitsOn  string `json:"sits_on"`
	Starts  string `json:"starts"`
	Minutes int    `json:"minutes"`
}

type sampleExamConfirmed struct {
	Candidate struct {
		sampleExamCandidate
		Learner struct {
			Name string `json:"name"`
		} `json:"learner"`
	} `json:"candidate"`
	Application sampleMyApplication `json:"application"`
	Evidence    sampleExamEvidence  `json:"evidence"`
	Papers      []sampleExamPaper   `json:"papers"`
}

func examConfirmedFromExport(raw json.RawMessage) (sampleExamConfirmed, error) {
	var x sampleExamConfirmed
	if err := json.Unmarshal(raw, &x); err != nil {
		return x, fmt.Errorf("the confirmed registration sample: %w", err)
	}
	if x.Candidate.Learner.Name == "" {
		return x, errors.New("the confirmed registration sample names no candidate")
	}
	if err := x.Application.check(); err != nil {
		return x, err
	}
	if x.Application.Status != "official_confirmed" {
		return x, fmt.Errorf("the confirmed registration sample's application is %s", x.Application.Status)
	}
	if x.Evidence.Kind == "" || strings.TrimSpace(x.Evidence.Ref) == "" {
		return x, errors.New("the confirmed registration sample has no evidence from the board")
	}
	for _, code := range x.Candidate.Subjects {
		if !slices.ContainsFunc(x.Papers, func(p sampleExamPaper) bool { return p.Subject == code }) {
			return x, fmt.Errorf("the sample's timetable has no paper for %s, which the candidate sits", code)
		}
	}
	return x, nil
}

// examRegistered finds or makes the confirmed candidate, with a sign-in of their own.
func examRegistered(s *seeder, x sampleExamConfirmed) (int64, error) {
	return examSignIn(s, x.Candidate.Learner.Name, "exam_registered")
}

func storeExamConfirmed(s *seeder, tx pgx.Tx, appRoot string, x sampleExamConfirmed, r sampleExamRequirement, req, learner, officer, admin int64, now time.Time) error {
	for _, p := range x.Papers {
		if _, err := tx.Exec(s.ctx, `INSERT INTO national_exam_papers (exam_code, exam_year, subject_code, name, sits_on, starts_at, minutes,
				source_url, verified_on, verified_by) VALUES ($1, $2, $3, $4, $5, $6::text::time, $7, $8, $9, $10)
			ON CONFLICT (exam_code, exam_year, subject_code, name) DO UPDATE SET sits_on = EXCLUDED.sits_on,
			  starts_at = EXCLUDED.starts_at, minutes = EXCLUDED.minutes`,
			r.Exam, r.Year, p.Subject, p.Name, p.SitsOn, p.Starts, p.Minutes, examBoardNotice, now.Format(time.DateOnly), admin); err != nil {
			return fmt.Errorf("the %s paper: %w", p.Name, err)
		}
	}
	a := x.Application
	if err := storeMyApplication(s, tx, a, r, req, learner, officer, applicationProof{evidence: &x.Evidence}); err != nil {
		return err
	}
	if err := storeExamCandidate(s, tx, a.ID, learner, x.Candidate.sampleExamCandidate); err != nil {
		return err
	}
	return storeExamDocuments(s, tx, appRoot, a.ID, learner, officer, x.Candidate.Documents)
}
