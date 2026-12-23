package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/signup"
)

// The design's guardian consent link (/consent?token=…): the sample's child, a learner under 18 who signed up and
// asked a guardian, waiting for them to agree. Their account is kept apart from the schools' results cohort, which
// has a learner of the same name (consentEmail). A real link's token is random and only emailed; the design's is
// fixed, so the real-build crawl can open it (e2e/real/routes.json). It is never used outside a *_design database,
// and only its hash is stored. The child's account can't sign in (no password). The pictures the consent pages draw
// are stored with the site's (site_assets, consentPictureKeys).
const designConsentToken = "MCA5NtU2Yyga7KUe8L2vSoywPcevS9LaV7ZmYyU_F68"

// consentPictureKeys names each picture the consent pages draw (the sample's name → its site key). The sample's
// WhatsApp and phone pictures aren't stored: Maple sends the link by email only.
var consentPictureKeys = map[string]string{"panel": "consent/panel.jpg", "header": "consent/header.png", "email": "consent/email.png"}

// consentEmail is the sample child's account: their own, not the cohort learner who shares their name.
func consentEmail(child string) string { return emailFor("consent " + child) }

// consentLife is how long the design link opens: seven days, like a real one.
const consentLife = 7 * 24 * time.Hour

// consentSample is the sample's child (their whole name: the page shows the first, as a real link does), the school
// they are joining through, the learner's note to their guardian and the pages' pictures.
type consentSample struct {
	Child    string
	Age      int
	School   string
	Message  string
	Pictures map[string]string // site key → app file
}

func sampleConsent(pages pagesExport) (consentSample, error) {
	var public struct {
		Consent *struct {
			Child      string `json:"child"`
			FamilyName string `json:"familyName"`
			Age        int    `json:"age"`
			School     string `json:"school"`
		} `json:"consent"`
		GuardianConsent *struct {
			DefaultMessage string              `json:"defaultMessage"`
			Art            map[string]assetRef `json:"art"`
		} `json:"guardianConsent"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil {
		return consentSample{}, fmt.Errorf("the sample's public pages: %w", err)
	}
	if public.Consent == nil || public.Consent.Child == "" || public.Consent.Age <= 0 || public.Consent.Age >= 18 {
		return consentSample{}, errors.New("the sample's consent page has no child under 18 (publicPages.consent)")
	}
	if public.GuardianConsent == nil {
		return consentSample{}, errors.New("the sample has no guardian consent page (publicPages.guardianConsent)")
	}
	child := strings.TrimSpace(public.Consent.Child + " " + public.Consent.FamilyName)
	out := consentSample{Child: child, Age: public.Consent.Age, School: public.Consent.School, Message: public.GuardianConsent.DefaultMessage, Pictures: map[string]string{}}
	for name, key := range consentPictureKeys {
		pic := public.GuardianConsent.Art[name]
		if pic.Path == "" {
			return consentSample{}, fmt.Errorf("the sample's guardian consent page has no %s picture", name)
		}
		out.Pictures[key] = pic.Path
	}
	return out, nil
}

// birthdayFor is a birthday that makes someone age years old on now's date (a month past their birthday).
func birthdayFor(age int, now time.Time) time.Time {
	d := now.UTC().AddDate(-age, -1, 0)
	return time.Date(d.Year(), d.Month(), d.Day(), 0, 0, 0, 0, time.UTC)
}

// joinConsentSchool has the sample child asking to join the sample's school, so the link reads "Through <school>" as
// the design does. Where Maple doesn't have the school it is stored as one not yet live (is_active false), which
// keeps it off Command's tenant list and the site's counts; the child's membership waits, as their account does.
func joinConsentSchool(ctx context.Context, tx pgx.Tx, learner int64, school string, now time.Time) error {
	if school == "" {
		return nil
	}
	var id int64
	err := tx.QueryRow(ctx, `SELECT id FROM institutions_institution WHERE name = $1 ORDER BY id LIMIT 1`, school).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `INSERT INTO institutions_institution (name, primary_color, secondary_color, country_code, curriculum_track,
			  subscription_plan, is_active, created_at, grade_offerings, school_level, in_grace_period)
			VALUES ($1, '#2D4A6E', '#FFFFFF', 'UG', 'uganda', 'trial', false, $2, '[]', 'primary', false) RETURNING id`, school, now).Scan(&id)
	}
	if err != nil {
		return fmt.Errorf("the sample child's school %s: %w", school, err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		SELECT 'student', 'pending', $3, $1, $2
		WHERE NOT EXISTS (SELECT 1 FROM institutions_institutionmembership WHERE institution_id = $1 AND user_id = $2)`, id, learner, now); err != nil {
		return fmt.Errorf("the sample child joins %s: %w", school, err)
	}
	return nil
}

// seedConsent stores the consent pages' pictures, the sample child waiting for a guardian and the design link.
func seedConsent(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string, now time.Time) (string, error) {
	c, err := sampleConsent(pages)
	if err != nil {
		return "", err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, c.Pictures); err != nil {
			return err
		}
		var learner int64
		err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE lower(email) = lower($1)`, consentEmail(c.Child)).Scan(&learner)
		if errors.Is(err, pgx.ErrNoRows) {
			err = tx.QueryRow(ctx, `INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
				  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, date_of_birth, guardian_status)
				VALUES ('!', false, $1, $2, 'UG', 'student', false, true, false, now(), true, $3, 'pending') RETURNING id`,
				consentEmail(c.Child), c.Child, birthdayFor(c.Age, now)).Scan(&learner)
		}
		if err != nil {
			return fmt.Errorf("the sample child's account: %w", err)
		}
		if _, err := tx.Exec(ctx, `UPDATE accounts_user SET date_of_birth = $2, guardian_status = 'pending' WHERE id = $1`, learner, birthdayFor(c.Age, now)); err != nil {
			return fmt.Errorf("the sample child waits for a guardian: %w", err)
		}
		if err := joinConsentSchool(ctx, tx, learner, c.School, now); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE guardian_consent_requests SET replaced_at = now()
			WHERE learner_id = $1 AND token_hash <> $2 AND decided_at IS NULL AND replaced_at IS NULL`, learner, signup.HashConsentToken(designConsentToken)); err != nil {
			return fmt.Errorf("the sample child's older links: %w", err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO guardian_consent_requests (learner_id, guardian_email, message, token_hash, created_at, expires_at)
			VALUES ($1, $2, $3, $4, $5, $6)
			ON CONFLICT (token_hash) DO UPDATE SET learner_id = EXCLUDED.learner_id, message = EXCLUDED.message,
			  created_at = EXCLUDED.created_at, expires_at = EXCLUDED.expires_at, replaced_at = NULL, decided_at = NULL,
			  decision = NULL, guardian_name = '', terms_version = ''`,
			learner, emailFor(c.Child+" guardian"), c.Message, signup.HashConsentToken(designConsentToken), now, now.Add(consentLife)); err != nil {
			return fmt.Errorf("the design consent link: %w", err)
		}
		return nil
	})
	return c.Child, err
}
