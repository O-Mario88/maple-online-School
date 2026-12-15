package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

// The design's set-up wizard (publicPages.onboardingWizard, /get-started), stored as the design
// learner's saved set-up (internal/curriculum/setup.go): the country, class and subjects the wizard
// opens on, taken from the seeded Uganda curriculum. The real page then draws the sample's choices.

type setupExport struct {
	Countries []struct {
		Name string `json:"name"`
	} `json:"countries"`
	DefaultGrade string `json:"defaultGrade"`
	Subjects     []struct {
		Name string `json:"name"`
	} `json:"subjects"`
}

type setupSeed struct {
	country, class string
	subjects       []string
}

// classOf is a design grade ("Primary 7", "Senior 1") as the curriculum names its class ("P7", "S1").
func classOf(grade string) string {
	for long, short := range map[string]string{"Primary ": "P", "Senior ": "S"} {
		if n, ok := strings.CutPrefix(grade, long); ok {
			return short + n
		}
	}
	return grade
}

// setupFromExport reads what the wizard opens on: its first country, its default grade and its first
// subject, the one it ticks.
func setupFromExport(raw json.RawMessage) (setupSeed, error) {
	var e setupExport
	if err := json.Unmarshal(raw, &e); err != nil {
		return setupSeed{}, fmt.Errorf("read the sample wizard: %w", err)
	}
	if len(e.Countries) == 0 || e.DefaultGrade == "" || len(e.Subjects) == 0 {
		return setupSeed{}, errors.New("the sample wizard names no country, grade or subject")
	}
	return setupSeed{country: e.Countries[0].Name, class: classOf(e.DefaultGrade), subjects: []string{e.Subjects[0].Name}}, nil
}

// seedSetup saves the sample's set-up for the account with email; it returns the class.
func seedSetup(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, email string) (string, error) {
	var public struct {
		Wizard json.RawMessage `json:"onboardingWizard"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil || len(public.Wizard) == 0 {
		return "", fmt.Errorf("the sample pages have no set-up wizard (publicPages.onboardingWizard): %v", err)
	}
	s, err := setupFromExport(public.Wizard)
	if err != nil {
		return "", err
	}
	var account, track, class int64
	if err := pool.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, email).Scan(&account); err != nil {
		return "", fmt.Errorf("the design learner %s: %w", email, err)
	}
	err = pool.QueryRow(ctx, `
		SELECT t.id, cl.id FROM curriculum_classlevel cl
		JOIN curriculum_educationlevel el ON el.id = cl.level_id
		JOIN curriculum_curriculumtrack t ON t.id = el.track_id
		JOIN curriculum_country c ON c.id = t.country_id
		WHERE c.name = $1 AND cl.name = $2
		ORDER BY t.id LIMIT 1`, s.country, s.class).Scan(&track, &class)
	if err != nil {
		return "", fmt.Errorf("class %s in %s's curriculum: %w", s.class, s.country, err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO account_setups (account_id, track_id, class_level_id) VALUES ($1, $2, $3)`, account, track, class); err != nil {
		return "", fmt.Errorf("save the set-up: %w", err)
	}
	tag, err := pool.Exec(ctx, `
		INSERT INTO account_setup_subjects (account_id, subject_id)
		SELECT $1, sc.subject_id FROM curriculum_subjectcombination sc
		JOIN curriculum_subject sub ON sub.id = sc.subject_id
		WHERE sc.class_level_id = $2 AND sub.name = ANY($3)`, account, class, s.subjects)
	if err != nil {
		return "", fmt.Errorf("save the set-up's subjects: %w", err)
	}
	if int(tag.RowsAffected()) != len(s.subjects) {
		return "", fmt.Errorf("%s doesn't offer all of %v", s.class, s.subjects)
	}
	return s.class, nil
}
