package main

// The visit in person's sample (mock learner.examRegistration.visit, Edwin's mockups 12 and 13): the times the centre's
// exam office sees candidates, and an accepted candidate who booked one of them. Run again, it puts the candidate back
// on the design's time and leaves any other times the office added.

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

type sampleExamSlot struct {
	StartsAt time.Time `json:"startsAt"`
	EndsAt   time.Time `json:"endsAt"`
	Places   int       `json:"places"`
	Location string    `json:"location"`
	Office   string    `json:"office"`
}

type sampleExamVisit struct {
	Candidate struct {
		sampleExamCandidate
		Learner struct {
			Name string `json:"name"`
		} `json:"learner"`
	} `json:"candidate"`
	Application sampleMyApplication `json:"application"`
	Slots       []sampleExamSlot    `json:"slots"`
	Booked      time.Time           `json:"booked"`
}

func examVisitFromExport(raw json.RawMessage) (sampleExamVisit, error) {
	var x sampleExamVisit
	if err := json.Unmarshal(raw, &x); err != nil {
		return x, fmt.Errorf("the exam visit sample: %w", err)
	}
	if x.Candidate.Learner.Name == "" {
		return x, errors.New("the exam visit sample names no candidate")
	}
	if err := x.Application.check(); err != nil {
		return x, err
	}
	if x.Application.Status != "appointment_scheduled" {
		return x, fmt.Errorf("the exam visit sample's application is %s, not booked", x.Application.Status)
	}
	for _, t := range x.Slots {
		if !t.EndsAt.After(t.StartsAt) {
			return x, fmt.Errorf("the visit time at %s ends before it starts", t.StartsAt)
		}
	}
	if !slices.ContainsFunc(x.Slots, func(t sampleExamSlot) bool { return t.StartsAt.Equal(x.Booked) }) {
		return x, fmt.Errorf("the sample books %s, which isn't one of the office's times", x.Booked)
	}
	return x, nil
}

// examVisitor finds or makes the candidate, with a sign-in of their own.
func examVisitor(s *seeder, x sampleExamVisit) (int64, error) {
	return examSignIn(s, x.Candidate.Learner.Name, "exam_visitor")
}

// examSignIn finds or makes a sample candidate, and lists their sign-in under key.
func examSignIn(s *seeder, name, key string) (int64, error) {
	learner, err := s.person(name, "student", "")
	if err != nil {
		return 0, err
	}
	var email string
	if err := s.pool.QueryRow(s.ctx, `SELECT email FROM accounts_user WHERE id = $1`, learner).Scan(&email); err != nil {
		return 0, fmt.Errorf("the %s's sign-in: %w", key, err)
	}
	s.accountEmails[key] = email
	return learner, nil
}

func storeExamVisit(s *seeder, tx pgx.Tx, appRoot string, x sampleExamVisit, r sampleExamRequirement, req, learner, officer int64) error {
	a := x.Application
	for _, t := range x.Slots {
		if _, err := tx.Exec(s.ctx, `INSERT INTO exam_appointment_slots (school_id, starts_at, ends_at, places, location, office, created_by)
			SELECT p.school_id, $2, $3, $4, $5, $6, $7 FROM network_profiles p WHERE p.slug = $1
			  AND NOT EXISTS (SELECT 1 FROM exam_appointment_slots e WHERE e.school_id = p.school_id AND e.starts_at = $2)`,
			a.Slug, t.StartsAt, t.EndsAt, t.Places, t.Location, t.Office, officer); err != nil {
			return fmt.Errorf("the visit time at %s: %w", t.StartsAt, err)
		}
	}
	var slot int64
	if err := tx.QueryRow(s.ctx, `SELECT e.id FROM exam_appointment_slots e JOIN network_profiles p USING (school_id)
		WHERE p.slug = $1 AND e.starts_at = $2 ORDER BY e.id LIMIT 1`, a.Slug, x.Booked).Scan(&slot); err != nil {
		return fmt.Errorf("the booked time: %w", err)
	}
	if err := storeMyApplication(s, tx, a, r, req, learner, officer, applicationProof{slot: &slot}); err != nil {
		return err
	}
	if err := storeExamCandidate(s, tx, a.ID, learner, x.Candidate.sampleExamCandidate); err != nil {
		return err
	}
	return storeExamDocuments(s, tx, appRoot, a.ID, learner, officer, x.Candidate.Documents)
}
