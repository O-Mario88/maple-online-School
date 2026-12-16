package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
)

// The School Network sample's half-filled application (learner.schoolNetwork.apply.draft, /learn/apply):
// the design learner's started application to that school, with the form as the draft Maple keeps for
// the learner (network_applications.draft). Nothing of it reaches the school until it is submitted.

type sampleDraft struct {
	SchoolID string          `json:"schoolId"`
	Form     json.RawMessage `json:"form"`
}

// draftStepSample is the step the sample's draft is on: its first step is filled, as in the reference.
const draftStepSample = "applicant"

// draftFromExport reads the sample's draft application.
func draftFromExport(pages pagesExport) (sampleDraft, error) {
	var learner struct {
		SchoolNetwork struct {
			Apply struct {
				Draft *sampleDraft `json:"draft"`
			} `json:"apply"`
		} `json:"schoolNetwork"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil {
		return sampleDraft{}, fmt.Errorf("read the learner sample: %w", err)
	}
	d := learner.SchoolNetwork.Apply.Draft
	if d == nil || d.SchoolID == "" {
		return sampleDraft{}, errors.New("the School Network sample has no draft application")
	}
	if form := bytes.TrimSpace(d.Form); len(form) == 0 || form[0] != '{' {
		return sampleDraft{}, errors.New("the sample's draft application has no form")
	}
	return *d, nil
}

// seedApplicationDraft stores the sample's draft as the learner's started application, after the network's
// sample schools are listed. It keeps an application the learner has already sent as it is.
func seedApplicationDraft(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, learnerEmail string) (string, error) {
	d, err := draftFromExport(pages)
	if err != nil {
		return "", err
	}
	var school, learner int64
	err = pool.QueryRow(ctx, `SELECT p.school_id, u.id FROM network_profiles p, accounts_user u WHERE p.slug = $1 AND u.email = $2`,
		d.SchoolID, learnerEmail).Scan(&school, &learner)
	if err != nil {
		return "", fmt.Errorf("find the listed school %q and learner %s for the draft application: %w", d.SchoolID, learnerEmail, err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO network_applications (school_id, user_id, draft, draft_step) VALUES ($1, $2, $3, $4)
		ON CONFLICT (school_id, user_id) DO UPDATE SET draft = EXCLUDED.draft, draft_step = EXCLUDED.draft_step
		WHERE network_applications.status = 'started'`, school, learner, []byte(d.Form), draftStepSample); err != nil {
		return "", fmt.Errorf("store the draft application: %w", err)
	}
	return d.SchoolID, nil
}
