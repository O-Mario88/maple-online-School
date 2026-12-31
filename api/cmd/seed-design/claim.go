package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/family"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// The design's Claim your child page (publicPages.claimChild), stored as a real open claim code
// (internal/family): the learner the design names, at its school and in its class, with the code
// the design shows, issued by the school's registrar (or head). A parent in the design database
// can then claim that learner on the real page. The page's photo and example card are site images.

const claimSampleLifetime = 30 * 24 * time.Hour

type claimExport struct {
	Art   map[string]assetRef `json:"art"`
	Code  string              `json:"code"`
	Match struct {
		Name   string `json:"name"`
		Class  string `json:"cls"`
		School string `json:"school"`
	} `json:"match"`
}

type claimSeed struct {
	code, learner, class, level, school string
	hash                                []byte
	assets                              map[string]string // site key → image path in the app
}

// claimArt are the pictures the real page draws; the scanner's is its scan frame until the camera opens.
var claimArt = []string{"panel", "scanner", "card"}

func claimFromExport(raw json.RawMessage) (claimSeed, error) {
	var e claimExport
	if err := json.Unmarshal(raw, &e); err != nil {
		return claimSeed{}, fmt.Errorf("read the sample claim: %w", err)
	}
	hash, err := family.ClaimHash(e.Code)
	if err != nil {
		return claimSeed{}, fmt.Errorf("the sample claim code %q: %w", e.Code, err)
	}
	if e.Match.Name == "" || e.Match.School == "" {
		return claimSeed{}, errors.New("the sample claim names no learner or school")
	}
	level, _, _ := strings.Cut(e.Match.Class, " ")
	c := claimSeed{
		code: e.Code, learner: e.Match.Name, class: e.Match.Class, level: level, school: e.Match.School,
		hash: hash, assets: map[string]string{},
	}
	for _, name := range claimArt {
		if a, ok := e.Art[name]; ok && a.Path != "" {
			c.assets["claim/"+strings.ToLower(path.Base(a.Path))] = a.Path
		}
	}
	return c, nil
}

// seedClaim stores the sample's open claim code; it returns the code.
func seedClaim(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string, now time.Time) (string, error) {
	var public struct {
		Claim json.RawMessage `json:"claimChild"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil || len(public.Claim) == 0 {
		return "", fmt.Errorf("the sample pages have no claim page (publicPages.claimChild): %v", err)
	}
	c, err := claimFromExport(public.Claim)
	if err != nil {
		return "", err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, c.assets); err != nil {
			return err
		}
		var school, issuer int64
		if err := tx.QueryRow(ctx, `SELECT i.id, m.user_id FROM institutions_institution i
			JOIN institutions_institutionmembership m ON m.institution_id = i.id AND m.status = 'active' AND m.role = ANY($2)
			WHERE i.name = $1 ORDER BY (m.role = 'registrar') DESC, i.id, m.id LIMIT 1`, c.school, roles.Admissions).Scan(&school, &issuer); err != nil {
			return fmt.Errorf("the claim's school %q and its registrar or head: %w", c.school, err)
		}
		learner, err := upsertPerson(ctx, tx, c.learner, "student")
		if err != nil {
			return err
		}
		if err := placeLearner(ctx, tx, learner, school, issuer, c); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO parent_claim_codes (code_hash, student_id, school_id, issued_by, expires_at)
			VALUES ($1, $2, $3, $4, $5)`, c.hash, learner, school, issuer, now.Add(claimSampleLifetime)); err != nil {
			return fmt.Errorf("claim code: %w", err)
		}
		return nil
	})
	if err != nil {
		return "", err
	}
	return c.code, nil
}

// placeLearner makes the learner an active student at the school, in the class the design names.
func placeLearner(ctx context.Context, tx pgx.Tx, learner, school, teacher int64, c claimSeed) error {
	if _, err := tx.Exec(ctx, `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		VALUES ('student', 'active', now(), $1, $2) ON CONFLICT DO NOTHING`, school, learner); err != nil {
		return fmt.Errorf("%s at the school: %w", c.learner, err)
	}
	var class int64
	err := tx.QueryRow(ctx, `SELECT id FROM classes_class WHERE institution_id = $1 AND title = $2 ORDER BY id LIMIT 1`, school, c.class).Scan(&class)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id)
			SELECT $1, 'institution', true, now(), cl.id, $2, $3 FROM curriculum_classlevel cl WHERE cl.name = $4 ORDER BY cl.id LIMIT 1
			RETURNING id`, c.class, school, teacher, c.level).Scan(&class)
	}
	if err != nil {
		return fmt.Errorf("class %s (level %s): %w", c.class, c.level, err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO classes_classenrollment (status, enrolled_at, enrolled_class_id, student_id)
		VALUES ('active', now(), $1, $2) ON CONFLICT DO NOTHING`, class, learner); err != nil {
		return fmt.Errorf("%s in %s: %w", c.learner, c.class, err)
	}
	return nil
}
